import { PreconditionFailed, type JsonBlobStore, type ReadOptions, type WriteOptions } from "./blob-store";

/**
 * 메모리에 두는 저장소. 시험용이에요. 다른 묶음도 저장본을 읽는 코드를 시험할 때
 * `createSnapshotStore(memoryBlobStore())`로 가짜 저장본을 만들 수 있어요.
 */
export interface MemoryBlobStore extends JsonBlobStore {
  /** 저장된 파일 이름 목록(정렬). */
  pathnames(): string[];
  /** 쓰기 횟수. Blob의 쓰기 한도(한 달 2,000번)를 아끼는지 시험할 때 봐요. */
  writeCount(): number;
  /** 읽기 횟수. */
  readCount(): number;
}

export function memoryBlobStore(): MemoryBlobStore {
  const files = new Map<string, { text: string; etag: string }>();
  let version = 0;
  let writes = 0;
  let reads = 0;
  return {
    async read<T>(pathname: string, _options?: ReadOptions) {
      void _options;
      reads += 1;
      const file = files.get(pathname);
      if (!file) return null;
      return { value: JSON.parse(file.text) as T, etag: file.etag };
    },
    async write(pathname: string, value: unknown, options: WriteOptions = {}) {
      const current = files.get(pathname);
      if (options.ifMatch !== undefined && current?.etag !== options.ifMatch) {
        throw new PreconditionFailed(pathname);
      }
      if (options.createOnly && current) throw new PreconditionFailed(pathname);
      writes += 1;
      version += 1;
      const etag = `"m${version}"`;
      files.set(pathname, { text: JSON.stringify(value), etag });
      return etag;
    },
    async remove(pathnames: readonly string[]) {
      for (const pathname of pathnames) files.delete(pathname);
    },
    pathnames: () => [...files.keys()].sort(),
    writeCount: () => writes,
    readCount: () => reads,
  };
}
