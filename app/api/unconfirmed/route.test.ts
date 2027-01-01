import { describe, expect, it, vi } from "vitest";
import type { ShelfView } from "@/lib/snapshot";
import { sampleShelf } from "@/tests/e2e/data/make-shelf";

const stored = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("@/lib/snapshot", () => ({ homeShelf: async () => stored.view as ShelfView }));

const { GET } = await import("./route");
const get = async (view: ShelfView) => {
  stored.view = view;
  const response = await GET();
  return { status: response.status, body: await response.json() };
};

describe("확인하지 않은 짝", () => {
  it("아직 확인하지 않은 짝만 내보내고, 기록이 있는지는 알려 주지 않아요", async () => {
    const { status, body } = await get({ status: "ok", shelf: sampleShelf() });
    expect(status).toBe(200);
    expect(body).toEqual({
      status: "ok",
      weekStart: "2026-12-20",
      pairs: [
        { entityId: "sample-hanuibum", name: "하늬붐", makerId: "20990000003", company: "너울목헬스", by: "product", products: ["하늬붐 유산균"] },
      ],
    });
  });

  it("선반을 아직 만들지 않은 것과 읽지 못한 것을 나눠 알려요", async () => {
    expect(await get({ status: "empty", shelf: null })).toEqual({ status: 200, body: { status: "empty", weekStart: null, pairs: [] } });
    expect(await get({ status: "error", shelf: null })).toEqual({ status: 503, body: { error: "storage_unavailable" } });
  });
});
