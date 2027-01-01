import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asWeekStart } from "@/lib/contracts";
import { HOME_COPY, findCopyProblems } from "@/lib/copy";
import { GET } from "@/app/og/[[...path]]/route";
import { pillCode, type DrawnPill } from "@/lib/pill";
import { sampleTray } from "@/tests/e2e/data/make-tray";
import { HOME_PAGE, HOW_PAGE, PILLS_PAGE, type SeoPage } from "./catalog";
import { FONT_GLYPH_RANGES, hasGlyph, keepDrawable } from "./glyphs";
import { drawableText, ogContent, renderOgImage, trayPicture } from "./og";

vi.mock("@/lib/snapshot", () => ({ homeShelf: async () => ({ status: "error", shelf: null }), homeTray: async () => ({ status: "ok", tray: sampleTray() }), trayIfReadable: async () => sampleTray() }));

const WEEK = asWeekStart("2026-12-20");

function pngSize(bytes: Uint8Array): { width: number; height: number } {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  expect(Array.from(bytes.slice(0, 8))).toEqual(signature);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

const BROWN: DrawnPill = { reportNo: "20040020006729", mg: 800, perDay: 1, form: "oblong", color: "brown", tone: "plain", clear: true, cap: null };

const brand: SeoPage = {
  ref: { unit: "brand", key: "sample" },
  name: "가나다 영양 ✨",
  qualifier: "가나다 주식회사",
  weekStart: WEEK,
  summary: null,
  lastModified: null,
};

describe("공유 그림에 들어가는 글", () => {
  it("넣은 글꼴로 그릴 수 없는 글자(이모지, 한자 등)를 빼요", () => {
    expect(drawableText("가나다 ✨ 영양 👍🏽")).toBe("가나다 영양");
    expect(drawableText("韓國 홍삼 Пример")).toBe("홍삼");
    expect(ogContent(brand).headline).toBe("가나다 영양");
    expect(keepDrawable("A·“가”▲")).toBe("A·“가”▲");
    expect(hasGlyph(0x4e00)).toBe(false);
    expect(hasGlyph(0xac00)).toBe(true);
    expect(hasGlyph(0xd7a3)).toBe(true);
  });

  it("이름이 모두 걸러지면 단위 이름을 크게 적어요", () => {
    expect(ogContent({ ...brand, name: "漢字 😀", qualifier: "株式會社" })).toEqual({
      unitLabel: "브랜드",
      headline: "브랜드",
      rows: [
        ["측정 주", "2026년 12월 20일 주"],
        ["출처", "GenRank.com"],
      ],
    });
  });

  it("단위 이름, 측정 주, 출처를 적어요", () => {
    const c = ogContent(brand);
    expect(c.unitLabel).toBe("브랜드");
    expect(c.rows).toEqual([
      ["구분", "가나다 주식회사"],
      ["측정 주", "2026년 12월 20일 주"],
      ["출처", "GenRank.com"],
    ]);
  });

  it("그림에 들어가는 글도 화면 문구 규칙(lib/copy의 findCopyProblems)을 지켜요", () => {
    const pages: SeoPage[] = [
      { ...HOME_PAGE, weekStart: WEEK },
      HOME_PAGE,
      PILLS_PAGE,
      HOW_PAGE,
      brand,
      { ...brand, ref: { unit: "category", key: "c" }, name: "비타민 C", qualifier: null, weekStart: null },
      { ...brand, ref: { unit: "question", key: "q" }, name: "아침에 먹을 유산균", qualifier: null },
    ];
    for (const page of pages) {
      const c = ogContent(page);
      for (const text of [c.headline, c.unitLabel ?? "", ...c.rows.flat()].filter((t) => t !== "")) {
        expect(findCopyProblems(text), text).toEqual([]);
      }
    }
  });

  it("질문은 따옴표로 감싸요", () => {
    const q = ogContent({ ...brand, ref: { unit: "question", key: "q" }, name: "무엇을 먹을까", qualifier: null });
    expect(q.headline).toBe("“무엇을 먹을까”");
  });

  it("첫 화면은 화면 맨 위의 제목과 출처만 적어요", () => {
    expect(ogContent(HOME_PAGE)).toEqual({ unitLabel: null, headline: HOME_COPY.title, rows: [["출처", "GenRank.com"]] });
  });

  it("측정 주를 모르면 매주 갱신한다고 적어요", () => {
    expect(ogContent({ ...brand, weekStart: null }).rows).toContainEqual(["측정 주", "매주 갱신"]);
  });
});

describe("쟁반 그림", () => {
  it("한 칸을 18픽셀로 그리고, 알을 동전 가운데에 겹쳐요. 제품 이름은 넣지 않아요", () => {
    const svg = trayPicture(BROWN);
    expect(svg).toContain('translate(660 72) scale(18)');
    expect(svg).toMatch(/translate\(696 216\) scale\(18\)/);
    expect(svg).not.toMatch(/<text/);
    expect(trayPicture(null).match(/<g /g)).toHaveLength(1);
  });
});

describe("공유 그림 그리기", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * 그림을 그리는 동안 바깥 요청이 생기면 기록하고 실패 응답을 돌려줘요. next/og가 자기 안의
   * 그림 엔진을 읽는 data: 주소는 바깥 요청이 아니라서 그대로 통과시켜요.
   */
  function spyFetch() {
    const realFetch = globalThis.fetch;
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input instanceof Request ? input.url : input);
        if (url.startsWith("data:")) return realFetch(input, init);
        calls.push(url);
        return new Response("blocked in test", { status: 500 });
      }),
    );
    return calls;
  }

  it("그릴 수 없는 글자가 섞인 이름이어도 바깥에서 글꼴을 받지 않아요", async () => {
    const calls = spyFetch();
    const mixed = { ...brand, name: "韓國 가나다 😀 Пример ✨", qualifier: "株式會社 가나다" };
    const response = await renderOgImage(mixed);
    expect(response.status).toBe(200);
    await response.arrayBuffer();
    expect(calls).toEqual([]);
  }, 30_000);

  it("거르지 않은 글자를 넣으면 next/og가 바깥 요청을 해요(위 시험이 헛돌지 않는다는 확인)", async () => {
    const calls = spyFetch();
    const { ImageResponse } = await import("next/og");
    const raw = new ImageResponse(<div style={{ display: "flex", fontSize: 40 }}>韓國</div>, {
      width: 200,
      height: 100,
      fonts: [
        {
          name: "Noto Sans KR",
          data: new Uint8Array(readFileSync(join(process.cwd(), "lib/seo/fonts/NotoSansKR-Regular.otf"))).buffer,
          weight: 400,
          style: "normal",
        },
      ],
    });
    await raw.arrayBuffer().catch(() => undefined);
    expect(calls.length).toBeGreaterThan(0);
  }, 30_000);

  it("글꼴 표의 모든 글자를 바깥 요청 없이 그려요", async () => {
    const calls = spyFetch();
    const chars = FONT_GLYPH_RANGES.flatMap(([start, end]) =>
      Array.from({ length: end - start + 1 }, (_, i) => String.fromCodePoint(start + i)),
    ).filter((ch) => ch.trim() !== "");
    const chunk = 2000;
    for (let i = 0; i < chars.length; i += chunk) {
      const response = await renderOgImage({ ...brand, name: chars.slice(i, i + chunk).join(""), qualifier: null });
      await response.arrayBuffer();
    }
    expect(calls).toEqual([]);
  }, 120_000);

  it("그림 코드에 그라데이션, 그림자, 흐림, 유리 효과가 없어요", () => {
    const source = readFileSync(join(process.cwd(), "lib/seo/og.tsx"), "utf8");
    expect(source).not.toMatch(/gradient|box-?shadow|text-?shadow|backdrop|blur\(|filter\s*:|opacity\s*:/i);
    const colors = source.match(/#[0-9a-f]{3,8}\b/gi) ?? [];
    expect([...new Set(colors.map((c) => c.toUpperCase()))].sort()).toEqual(
      ["#30353B", "#535A62", "#D3D8DE", "#DFE4E8", "#FFFFFF"].sort(),
    );
  });

  it("약통 줄 그림은 공유 그림과 폭이 같아요", () => {
    expect(pngSize(new Uint8Array(readFileSync(join(process.cwd(), "lib/seo/og-shelf.png"))))).toEqual({ width: 1200, height: 293 });
  });

  it("1200×630 PNG를 그려요", async () => {
    const response = await renderOgImage(brand);
    expect(response.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(pngSize(bytes)).toEqual({ width: 1200, height: 630 });
    expect(bytes.byteLength).toBeGreaterThan(10_000);
  }, 30_000);

  it("/og는 첫 화면 그림을, 목록에 없는 주소는 404를 돌려줘요", async () => {
    const home = await GET(new Request("http://localhost/og"), { params: Promise.resolve({}) });
    expect(home.status).toBe(200);
    expect(home.headers.get("content-type")).toBe("image/png");
    expect(home.headers.get("cache-control")).toContain("s-maxage");
    pngSize(new Uint8Array(await home.arrayBuffer()));

    const code = pillCode(BROWN);
    const ask = await GET(new Request(`http://localhost/og/ask/${code}`), { params: Promise.resolve({ path: ["ask", code] }) });
    expect(ask.status).toBe(200);
    const picture = new Uint8Array(await ask.arrayBuffer());
    expect(pngSize(picture)).toEqual({ width: 1200, height: 630 });
    if (process.env.OG_OUT) writeFileSync(process.env.OG_OUT, picture);
    const broken = await GET(new Request("http://localhost/og/ask/x"), { params: Promise.resolve({ path: ["ask", "x"] }) });
    expect(broken.status).toBe(404);

    // 종류와 알의 화면도 그림이 있고, 쟁반에 없는 번호는 404예요.
    for (const path of [["pills", "omega3"], ["pill", "20990000002001"], ["my-pill"], ["draw"]]) {
      const response = await GET(new Request(`http://localhost/og/${path.join("/")}`), { params: Promise.resolve({ path }) });
      expect(response.status, path.join("/")).toBe(200);
      expect(pngSize(new Uint8Array(await response.arrayBuffer()))).toEqual({ width: 1200, height: 630 });
    }
    expect((await GET(new Request("http://localhost/og/pill/1"), { params: Promise.resolve({ path: ["pill", "1"] }) })).status).toBe(404);

    const unknown = await GET(new Request("http://localhost/og/brand/nope"), {
      params: Promise.resolve({ path: ["brand", "nope"] }),
    });
    expect(unknown.status).toBe(404);

    const off = await GET(new Request("http://localhost/og/company/x"), {
      params: Promise.resolve({ path: ["company", "x"] }),
    });
    expect(off.status).toBe(404);
  }, 30_000);
});
