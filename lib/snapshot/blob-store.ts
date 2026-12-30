import "server-only";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { BlobNotFoundError, BlobPreconditionFailedError, del, get, head, put } from "@vercel/blob";

/**
 * JSON 파일을 읽고 쓰는 저장소. 운영에서는 Vercel Blob의 비공개 저장소를 쓰고,
 * 시험에서는 memory-store.ts의 메모리 저장소를 써요.
 *
 * 비공개 저장소를 쓰는 까닭: GenRank 응답을 주소만 알면 누구나 받을 수 있는 곳에 두지
 * 않으려는 거예요(지수 재배포 금지). 공개 저장소에도 올리지 않아요.
 */
export interface StoredJson<T> {
  value: T;
  /** 고쳐 쓸 때 다른 실행이 먼저 고쳤는지 확인하는 표지. */
  etag: string;
}

export interface ReadOptions {
  /**
   * true면 캐시를 건너뛰고 원본에서 읽어요. 수집기처럼 방금 쓴 값을 다시 읽어야 할 때만
   * 써요. 기본(false)은 CDN 캐시를 거쳐 읽어 Blob 읽기 횟수를 아껴요. 덮어쓴 파일은
   * 최대 60초쯤 지난 값이 보일 수 있어요(Vercel Blob 문서). 표지로 고쳐 쓸 때도 fresh로 읽어요.
   */
  fresh?: boolean;
}

export interface WriteOptions {
  /** 이 표지와 지금 파일의 표지가 같을 때만 써요. 다르면 PreconditionFailed를 던져요. */
  ifMatch?: string;
  /** true면 같은 이름의 파일이 없을 때만 만들어요. 있으면 PreconditionFailed를 던져요. */
  createOnly?: boolean;
  /**
   * true면 압축해서 써요. 읽을 때는 압축한 파일인지 알아서 풀어요. 큰 자료를 되풀이해 읽어도 한 달 내려받기 한도
   * (Vercel 무료 요금제는 10GB, 넘으면 30일 동안 막혀요)에 닿지 않게 하려는 거예요.
   */
  gzip?: boolean;
}

export interface JsonBlobStore {
  read<T>(pathname: string, options?: ReadOptions): Promise<StoredJson<T> | null>;
  /** 쓰고 새 표지를 돌려줘요. */
  write(pathname: string, value: unknown, options?: WriteOptions): Promise<string>;
  /** 파일을 지워요. 없는 파일은 그냥 넘어가요. Vercel Blob에서 지우기는 쓰기 한도에 세지 않아요. */
  remove?(pathnames: readonly string[]): Promise<void>;
}

/** 표지가 맞지 않아 쓰지 못했어요. 다른 실행이 먼저 고친 거예요. */
export class PreconditionFailed extends Error {
  constructor(pathname: string) {
    super(`다른 실행이 먼저 고쳐서 쓰지 않았어요: ${pathname}`);
    this.name = "PreconditionFailed";
  }
}

async function exists(pathname: string): Promise<boolean> {
  try {
    await head(pathname);
    return true;
  } catch {
    return false;
  }
}

/**
 * 고쳐 쓸 때 쓸 표지. 파일을 받는 응답의 표지는 CDN이 압축하면서 꼴을 바꿀 수 있어서(`"a"`가 `W/"a"`로)
 * 그대로 `ifMatch`에 넘기면 아무도 고치지 않았는데도 거절될 수 있어요. 쓰기와 같은 API에서 받아요.
 */
async function writableEtag(pathname: string): Promise<string | null> {
  try {
    return (await head(pathname)).etag;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return null;
    throw error;
  }
}

const [pack, unpack] = [promisify(gzip), promisify(gunzip)];

/** 압축한 파일은 첫 두 바이트가 정해져 있어요(RFC 1952). JSON은 이 바이트로 시작하지 않아요. */
async function readStream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const bytes = Buffer.from(await new Response(stream).arrayBuffer());
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  return (packed ? await unpack(bytes) : bytes).toString("utf8");
}

/**
 * Vercel Blob 비공개 저장소. 인증은 SDK가 알아서 해요(Vercel에서 돌면 OIDC와
 * BLOB_STORE_ID, 아니면 BLOB_READ_WRITE_TOKEN). 이 코드는 그 값을 읽지 않아요.
 */
export function vercelBlobStore(): JsonBlobStore {
  return {
    async read<T>(pathname: string, options: ReadOptions = {}) {
      // 표지를 먼저 받아요. 그 사이에 다른 실행이 고치면 옛 표지로 쓰게 되어 안전하게 거절돼요.
      const etag = options.fresh ? await writableEtag(pathname) : undefined;
      if (etag === null) return null;
      const result = await get(pathname, { access: "private", useCache: !options.fresh });
      if (!result || result.statusCode !== 200) return null;
      const text = await readStream(result.stream);
      return { value: JSON.parse(text) as T, etag: etag ?? result.blob.etag };
    },
    async write(pathname: string, value: unknown, options: WriteOptions = {}) {
      if (options.createOnly && options.ifMatch) {
        throw new Error("createOnly와 ifMatch는 함께 쓸 수 없어요");
      }
      try {
        const text = JSON.stringify(value);
        const result = await put(pathname, options.gzip ? await pack(text) : text, {
          access: "private",
          addRandomSuffix: false,
          allowOverwrite: !options.createOnly,
          contentType: options.gzip ? "application/gzip" : "application/json",
          ...(options.ifMatch ? { ifMatch: options.ifMatch } : {}),
        });
        return result.etag;
      } catch (error) {
        if (error instanceof BlobPreconditionFailedError) throw new PreconditionFailed(pathname);
        // 이미 있는 파일을 덮지 않으려다 거절된 경우 SDK가 따로 정한 오류 종류가 없어요.
        // 파일이 지금 있는지 다시 보고, 있으면 다른 실행이 먼저 만든 것으로 봐요.
        if (options.createOnly && (await exists(pathname))) throw new PreconditionFailed(pathname);
        throw error;
      }
    },
    async remove(pathnames: readonly string[]) {
      if (pathnames.length > 0) await del([...pathnames]);
    },
  };
}
