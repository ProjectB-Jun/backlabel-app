import { beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  put: vi.fn(),
  get: vi.fn(),
  head: vi.fn(),
}));

vi.mock("@vercel/blob", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vercel/blob")>()),
  put: sdk.put,
  get: sdk.get,
  head: sdk.head,
}));

const { BlobNotFoundError, BlobPreconditionFailedError } = await import("@vercel/blob");
const { PreconditionFailed, vercelBlobStore } = await import("./blob-store");

beforeEach(() => {
  sdk.put.mockReset().mockResolvedValue({ etag: '"e2"' });
  sdk.get.mockReset();
  sdk.head.mockReset();
});

describe("Vercel Blob 저장소", () => {
  it("읽고 쓸 때 늘 비공개(private)로 다뤄요", async () => {
    sdk.get.mockResolvedValue({
      statusCode: 200,
      stream: new Response(JSON.stringify({ a: 1 })).body,
      blob: { etag: '"e1"' },
    });
    const store = vercelBlobStore();
    expect(await store.read("x.json")).toEqual({ value: { a: 1 }, etag: '"e1"' });
    await store.write("x.json", { a: 2 });
    expect(sdk.get.mock.calls[0][1]).toMatchObject({ access: "private" });
    expect(sdk.put.mock.calls[0][2]).toMatchObject({ access: "private", addRandomSuffix: false });
  });

  it("압축해서 쓴 파일(gzip)을 그대로 읽어요. 압축하지 않은 옛 파일도 읽어요", async () => {
    const store = vercelBlobStore();
    const value = { records: Array.from({ length: 200 }, () => "비타민C: 표시량(100 mg/ 1560 mg)의 80 ~ 150%") };
    await store.write("big.json", value, { gzip: true });
    const [, body, options] = sdk.put.mock.calls[0] as [string, Buffer, { contentType: string }];
    expect(options.contentType).toBe("application/gzip");
    expect(body.length * 5).toBeLessThan(Buffer.byteLength(JSON.stringify(value)));
    for (const stored of [new Uint8Array(body), JSON.stringify(value)]) {
      sdk.get.mockResolvedValueOnce({ statusCode: 200, stream: new Response(stored).body, blob: { etag: '"e1"' } });
      expect((await store.read("big.json"))?.value).toEqual(value);
    }
  });

  it("fresh 읽기는 캐시를 건너뛰고, 기본 읽기는 캐시를 거쳐요", async () => {
    sdk.get.mockResolvedValue(null);
    sdk.head.mockResolvedValue({ etag: '"e1"' });
    const store = vercelBlobStore();
    await store.read("x.json", { fresh: true });
    await store.read("x.json");
    expect(sdk.get.mock.calls[0][1]).toMatchObject({ useCache: false });
    expect(sdk.get.mock.calls[1][1]).toMatchObject({ useCache: true });
  });

  it("표지 조건(ifMatch)을 그대로 넘기고, 어긋나면 PreconditionFailed로 알려요", async () => {
    const store = vercelBlobStore();
    await store.write("x.json", {}, { ifMatch: '"e1"' });
    expect(sdk.put.mock.calls[0][2]).toMatchObject({ ifMatch: '"e1"', allowOverwrite: true });

    sdk.put.mockRejectedValueOnce(new BlobPreconditionFailedError());
    await expect(store.write("x.json", {}, { ifMatch: '"old"' })).rejects.toBeInstanceOf(PreconditionFailed);
  });

  it("새로 만들기(createOnly)는 덮어쓰기를 끄고, 이미 있으면 PreconditionFailed예요", async () => {
    const store = vercelBlobStore();
    await store.write("x.json", {}, { createOnly: true });
    expect(sdk.put.mock.calls[0][2]).toMatchObject({ allowOverwrite: false });
    expect(sdk.put.mock.calls[0][2]).not.toHaveProperty("ifMatch");

    sdk.put.mockRejectedValueOnce(new Error("exists"));
    sdk.head.mockResolvedValueOnce({ pathname: "x.json" });
    await expect(store.write("x.json", {}, { createOnly: true })).rejects.toBeInstanceOf(PreconditionFailed);

    sdk.put.mockRejectedValueOnce(new Error("network"));
    sdk.head.mockRejectedValueOnce(new Error("not found"));
    await expect(store.write("x.json", {}, { createOnly: true })).rejects.toThrow("network");
  });

  it("fresh로 읽은 표지는 쓰기와 같은 API의 것이라, 받은 응답의 표지가 압축으로 바뀌어도 고쳐 쓸 수 있어요", async () => {
    const order: string[] = [];
    sdk.head.mockImplementation(async () => (order.push("head"), { etag: '"e1"' }));
    sdk.get.mockImplementation(async () => {
      order.push("get");
      return { statusCode: 200, stream: new Response("{}").body, blob: { etag: 'W/"e1"' } };
    });
    sdk.put.mockImplementation(async (_path: string, _body: string, options: { ifMatch?: string }) => {
      if (options.ifMatch !== '"e1"') throw new BlobPreconditionFailedError();
      return { etag: '"e2"' };
    });
    const store = vercelBlobStore();
    const stored = await store.read("x.json", { fresh: true });
    expect(order).toEqual(["head", "get"]);
    await expect(store.write("x.json", {}, { ifMatch: stored!.etag })).resolves.toBe('"e2"');
  });

  it("fresh로 읽을 때 없는 파일은 null이고, 다른 오류는 그대로 던져요", async () => {
    sdk.head.mockRejectedValueOnce(new BlobNotFoundError());
    expect(await vercelBlobStore().read("missing.json", { fresh: true })).toBeNull();
    expect(sdk.get).not.toHaveBeenCalled();
    sdk.head.mockRejectedValueOnce(new Error("network"));
    await expect(vercelBlobStore().read("x.json", { fresh: true })).rejects.toThrow("network");
  });

  it("없는 파일은 null로 읽어요", async () => {
    sdk.get.mockResolvedValue(null);
    expect(await vercelBlobStore().read("missing.json")).toBeNull();
  });
});
