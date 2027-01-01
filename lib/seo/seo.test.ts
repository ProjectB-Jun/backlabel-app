import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import type { Metadata } from "next";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asWeekStart, type Shelf, type ShelfMaker, type SourceUrl } from "@/lib/contracts";
import { findCopyProblems } from "@/lib/copy";
import { kindCounts } from "@/lib/pill";
import { sampleTray } from "@/tests/e2e/data/make-tray";
import { pillItems } from "@/app/tray-view";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { auditHeads, blocksIndexing, headFromHtml, headFromMetadata } from "./audit";
import type { ShelfView } from "@/lib/snapshot";
import { HOME_PAGE, createStaticCatalog, pageCatalog, shelfPages, trayPages, type SeoPage } from "./catalog";
import { INDEXABLE, notFoundMetadata, ogImagePath, pageMetadata, pageText, rootMetadata, sharedMetadata } from "./metadata";
import {
  PAGE_UNITS,
  enabledUnits,
  isSingle,
  isValidKey,
  pagePath,
  parsePagePath,
  parsePageSegments,
  type PageRef,
  type PageUnit,
  type PageUnitConfig,
} from "./routes";
import { SITE_NAME, SITE_TAGLINE, absoluteUrl, siteUrl } from "./site";
import { buildRobots, buildSitemap } from "./sitemap";
import { DESCRIPTION_MAX, TITLE_MAX, clampText, formatWeek } from "./text";

// 저장해 둔 선반을 읽는 곳을 바꿔 넣어요. 기본은 읽지 못한 상태예요.
const stored = vi.hoisted(() => ({ view: { status: "error", shelf: null } as unknown }));
const trays = vi.hoisted(() => ({ view: { status: "error", tray: null } as unknown }));
vi.mock("@/lib/snapshot", () => ({ homeShelf: async () => stored.view as ShelfView, homeTray: async () => trays.view, trayIfReadable: async () => null }));
afterEach(() => {
  stored.view = { status: "error", shelf: null };
  trays.view = { status: "error", tray: null };
});

const WEEK = asWeekStart("2026-12-20");

/** 시험용으로 지어낸 이름. 실제 GenRank 데이터가 아니에요. */
const SAMPLE_NAMES: Record<PageUnit, [string, string]> = {
  category: ["비타민 C", "유산균"],
  brand: ["가나다 영양", "Example Labs"],
  question: ["아침에 먹기 좋은 유산균 추천해 줘", "비타민 C 고르는 법 알려 줘"],
  company: ["가나다 주식회사", "다라홀딩스"],
  kind: ["오메가3", "비타민B"],
  pill: ["가나다 오메가3", "라마바 비타민C 1000"],
};

function samplePage(ref: PageRef, name: string, extra: Partial<SeoPage> = {}): SeoPage {
  return { ref, name, qualifier: null, weekStart: WEEK, summary: null, lastModified: null, ...extra };
}

/** 모든 단위(꺼진 단위 포함)에 이름 두 개씩, 그리고 첫 화면. */
function allSamplePages(): SeoPage[] {
  const pages: SeoPage[] = [{ ...HOME_PAGE, weekStart: WEEK }];
  for (const unit of Object.keys(PAGE_UNITS) as PageUnit[]) {
    for (const [i, name] of SAMPLE_NAMES[unit].entries()) {
      pages.push(samplePage({ unit, key: `${unit}-sample-${i}` }, name));
    }
  }
  return pages;
}

function isEnabled(page: SeoPage): boolean {
  return isSingle(page.ref) || PAGE_UNITS[page.ref.unit].enabled;
}

/** 모든 단위를 켠 설정. 꺼진 단위도 켜졌을 때 규칙을 지키는지 보려고 써요. */
const ALL_ON = Object.fromEntries(
  Object.entries(PAGE_UNITS).map(([unit, config]) => [unit, { ...config, enabled: true }]),
) as Record<PageUnit, PageUnitConfig>;

describe("주소 규칙", () => {
  it("단위마다 주소 이름이 다르고 영문 소문자예요", () => {
    const segments = Object.values(PAGE_UNITS).map((u) => u.segment);
    expect(new Set(segments).size).toBe(segments.length);
    for (const s of segments) expect(s).toMatch(/^[a-z]+(?:-[a-z]+)*$/);
  });

  it("주소 이름이 다른 경로(api, og, Next.js 내부, 사이트맵)와 겹치지 않아요", () => {
    const reserved = ["api", "og", "_next", "sitemap.xml", "robots.txt", "favicon.ico"];
    for (const u of Object.values(PAGE_UNITS)) expect(reserved).not.toContain(u.segment);
  });

  it("브랜드, 카테고리, 질문은 켜져 있어요", () => {
    expect(enabledUnits()).toEqual(expect.arrayContaining(["category", "brand", "question"]));
  });

  it("주소를 만들고 다시 읽으면 같은 페이지예요. 한글 키도 돼요", () => {
    const refs: PageRef[] = [
      { unit: "home" },
      { unit: "category", key: "vitamin-c" },
      { unit: "brand", key: "가나다-영양" },
      { unit: "question", key: "q_123" },
    ];
    for (const ref of refs) expect(parsePagePath(pagePath(ref))).toEqual(ref);
    expect(pagePath({ unit: "brand", key: "가나다-영양" })).toBe("/brand/%EA%B0%80%EB%82%98%EB%8B%A4-%EC%98%81%EC%96%91");
    // Next.js가 넘겨주는 마디는 디코딩된 값일 수도 있어요.
    expect(parsePageSegments(["brand", "가나다-영양"])).toEqual({ unit: "brand", key: "가나다-영양" });
  });

  it("단위마다 다른 주소가 열려요", () => {
    const paths = enabledUnits().flatMap((unit) =>
      SAMPLE_NAMES[unit].map((_, i) => pagePath({ unit, key: `k${i}` })),
    );
    expect(new Set([...paths, "/"]).size).toBe(paths.length + 1);
  });

  it("쓸 수 없는 키와 모르는 주소는 받지 않아요", () => {
    for (const bad of ["", ".", "..", "a/b", "a b", "a?b", "a#b", "a%b", "x".repeat(121), "a\u0000b"]) {
      expect(isValidKey(bad)).toBe(false);
      expect(() => pagePath({ unit: "brand", key: bad })).toThrow();
    }
    expect(parsePagePath("/unknown/x")).toBeNull();
    expect(parsePagePath("/brand")).toBeNull();
    expect(parsePagePath("/brand/a/b")).toBeNull();
    expect(parsePagePath("/brand/%E0%A4%A")).toBeNull();
    expect(parsePagePath("brand/x")).toBeNull();
  });

  it("꺼진 단위는 주소를 만들지도 읽지도 않아요", () => {
    expect(PAGE_UNITS.company.enabled).toBe(false);
    expect(() => pagePath({ unit: "company", key: "x" })).toThrow();
    expect(parsePagePath("/company/x")).toBeNull();
    expect(parsePagePath("/company/x", ALL_ON)).toEqual({ unit: "company", key: "x" });
  });
});

describe("문장 도구", () => {
  it("측정 주를 한국어 날짜로 적어요", () => {
    expect(formatWeek(WEEK)).toBe("2026년 12월 20일 주");
    expect(formatWeek(asWeekStart("2027-01-03"))).toBe("2027년 1월 3일 주");
  });

  it("길면 줄이고 끝에 …를 붙여요", () => {
    expect(clampText("짧은 글", 10)).toBe("짧은 글");
    const long = clampText("가나다라 마바사아 자차카타 파하가나 다라마바", 12);
    expect(Array.from(long).length).toBeLessThanOrEqual(12);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("페이지별 제목, 설명, 공유 그림", () => {
  const pages = allSamplePages().filter(isEnabled);
  const metas = pages.map((page) => ({ page, meta: pageMetadata(page) }));

  it("모든 페이지에 세 가지가 있고 서로 다르며 색인을 막지 않아요", () => {
    const heads = metas.map(({ page, meta }) => headFromMetadata(ogImagePath(page), meta));
    expect(auditHeads(heads)).toEqual([]);
    for (const head of heads) expect(head.robots).toBe("index, follow");
  });

  it("측정 주가 없을 때도, 핵심 사실 한 문장이 있을 때도 그래요", () => {
    const enabled = allSamplePages().filter(isEnabled);
    const sets = [
      enabled.map((page) => ({ ...page, weekStart: null })),
      enabled.map((page) => ({ ...page, summary: `${page.name} 관련 사실 한 문장이에요` })),
    ];
    for (const set of sets) {
      const heads = set.map((page) => headFromMetadata(pagePath(page.ref), pageMetadata(page)));
      expect(auditHeads(heads)).toEqual([]);
    }
  });

  it("정식 주소와 공유 그림 주소는 절대 주소이고, 공유 그림은 /og 아래예요", () => {
    for (const { page, meta } of metas) {
      expect(meta.alternates?.canonical).toBe(absoluteUrl(pagePath(page.ref)));
      const head = headFromMetadata("x", meta);
      expect(head.ogImage).toMatch(/^https?:\/\/[^/]+\/og(\/|\?|$)/);
      expect(meta.twitter && "card" in meta.twitter ? meta.twitter.card : null).toBe("summary_large_image");
    }
  });

  it("공유 그림 주소에는 측정 주가 붙어요", () => {
    expect(ogImagePath({ ref: { unit: "home" }, weekStart: null })).toBe("/og");
    expect(ogImagePath({ ref: { unit: "category", key: "vitamin-c" }, weekStart: WEEK })).toBe(
      "/og/category/vitamin-c?w=2026-12-20",
    );
  });

  it("제목과 설명은 길이를 넘지 않고 이름과 측정 주를 담아요", () => {
    for (const { page } of metas) {
      const text = pageText(page);
      expect(Array.from(text.title).length).toBeLessThanOrEqual(page.ref.unit === "home" ? 80 : TITLE_MAX);
      expect(Array.from(text.description).length).toBeLessThanOrEqual(DESCRIPTION_MAX);
      expect(text.title.endsWith("추천의 뒷면") || text.title.startsWith("추천의 뒷면")).toBe(true);
      expect(text.description).toContain("2026년 12월 20일 주");
      if (page.ref.unit !== "home") expect(text.description).toContain(page.name);
    }
  });

  it("화면 문구 규칙(lib/copy의 findCopyProblems)을 지켜요", () => {
    // 꺼진 단위(회사)의 문장 틀도, 측정 주가 없을 때와 핵심 사실 한 문장이 있을 때의 문장도 봐요.
    const variants = allSamplePages().flatMap((page) => [
      page,
      { ...page, weekStart: null },
      { ...page, summary: `${page.name} 관련 사실 한 문장이에요` },
    ]);
    expect(variants.some((p) => p.weekStart === null)).toBe(true);
    for (const page of variants) {
      const t = pageText(page);
      for (const text of [t.title, t.description, t.ogAlt]) {
        expect(findCopyProblems(text), text).toEqual([]);
      }
    }
    const notFound = headFromMetadata("없는 페이지", notFoundMetadata());
    expect(notFound.title).toBeTruthy();
    expect(findCopyProblems(notFound.title ?? ""), notFound.title ?? "").toEqual([]);
    for (const text of [SITE_NAME, SITE_TAGLINE, ...Object.values(PAGE_UNITS).map((u) => u.label)]) {
      expect(findCopyProblems(text), text).toEqual([]);
    }
  });

  it("꺼진 단위를 켜도 제목과 설명이 다른 페이지와 겹치지 않아요", () => {
    const texts = allSamplePages().map((page) => pageText(page));
    expect(new Set(texts.map((t) => t.title)).size).toBe(texts.length);
    expect(new Set(texts.map((t) => t.description)).size).toBe(texts.length);
  });

  it("이름이 같은 두 브랜드는 점검에 걸리고, 구분하는 말을 붙이면 통과해요", () => {
    const twin = (key: string, qualifier: string | null) =>
      samplePage({ unit: "brand", key }, "같은 이름", { qualifier });
    const same = [twin("a", null), twin("b", null)].map((p) => headFromMetadata(p.ref.unit + p.name, pageMetadata(p)));
    expect(auditHeads(same).some((p) => p.includes("제목이"))).toBe(true);
    const distinct = [twin("a", "가 회사"), twin("b", "나 회사")].map((p, i) =>
      headFromMetadata(`#${i}`, pageMetadata(p)),
    );
    expect(auditHeads(distinct)).toEqual([]);
  });

  it("제목은 절대 제목이라 레이아웃 제목 틀이 작품 이름을 한 번 더 붙이지 않아요", () => {
    // 레이아웃 제목 틀은 "%s · 추천의 뒷면"이에요. 페이지 제목이 틀을 거치면 작품 이름이 두 번 붙어요.
    const applyTemplate = (title: Metadata["title"]) => {
      if (typeof title === "string") return `${title} · 추천의 뒷면`;
      if (title && "absolute" in title && title.absolute) return title.absolute;
      return null;
    };
    const all = [...metas.map(({ meta }) => meta), notFoundMetadata()];
    for (const meta of all) {
      expect(typeof meta.title === "object" && meta.title !== null && "absolute" in meta.title).toBe(true);
      const shown = applyTemplate(meta.title) ?? "";
      expect(shown.split("추천의 뒷면").length - 1, shown).toBe(1);
    }
    // 틀을 거치는 문자열 제목이면 이 시험이 잡아요.
    expect(applyTemplate("가나다 · 추천의 뒷면")?.split("추천의 뒷면").length).toBe(3);
  });

  it("제목 끝의 작품 이름은 레이아웃 제목 틀과 같은 모양으로 한 번만 붙어요", () => {
    for (const { page } of metas) {
      const title = pageText(page).title;
      expect(title.split("추천의 뒷면").length - 1, title).toBe(1);
      if (page.ref.unit !== "home") expect(title.endsWith(" · 추천의 뒷면")).toBe(true);
    }
  });

  it("루트 레이아웃 기본값은 기준 주소와 공유 그림을 담고, 제목과 정식 주소는 넣지 않아요", () => {
    const meta = rootMetadata();
    expect(meta.metadataBase?.toString()).toBe(`${siteUrl()}/`);
    expect(meta.title).toBeUndefined();
    expect(meta.alternates).toBeUndefined();
    expect(meta.openGraph && "url" in meta.openGraph ? meta.openGraph.url : undefined).toBeUndefined();
    const head = headFromMetadata("/", meta);
    expect(head.description).toBeTruthy();
    expect(head.ogImage).toBe(absoluteUrl("/og"));
    expect(blocksIndexing(head.robots)).toBe(false);
  });

  it("없는 페이지의 메타데이터도 색인 차단 값을 넣지 않아요", () => {
    expect(notFoundMetadata().robots).toBeUndefined();
  });
});

describe("HTML 머리 읽기", () => {
  it("스크립트 없이 받은 HTML에서 세 가지와 robots 값을 읽어요", () => {
    const html = `<!DOCTYPE html><html><head><meta charSet="utf-8"/><title>가 &amp; 나 | 추천의 뒷면</title>
      <meta name="description" content="설명 &quot;하나&quot;"/><meta property="og:image" content="https://x.test/og"/>
      <meta name="robots" content="index, follow"/></head><body><meta name="description" content="본문"/></body></html>`;
    expect(headFromHtml("/", html)).toEqual({
      path: "/",
      title: "가 & 나 | 추천의 뒷면",
      description: '설명 "하나"',
      ogImage: "https://x.test/og",
      robots: "index, follow",
    });
  });

  it("빠진 것과 색인 차단을 찾아내요", () => {
    const problems = auditHeads([
      headFromHtml("/a", `<head><title>A</title><meta name="robots" content="noindex"></head>`),
    ]);
    expect(problems).toEqual(
      expect.arrayContaining([expect.stringContaining("설명이 없어요"), expect.stringContaining("색인을 막아요")]),
    );
  });
});

describe("사이트맵과 robots.txt", () => {
  it("robots.txt는 모두에게 전부 허용하고 사이트맵을 알려요", () => {
    const r = buildRobots();
    const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
    for (const rule of rules) {
      expect(rule.allow).toBe("/");
      expect(rule.disallow).toBeUndefined();
    }
    expect(r.sitemap).toBe(absoluteUrl("/sitemap.xml"));
    expect(robots()).toEqual(r);
  });

  it("사이트맵은 목록의 페이지를 모두 절대 주소로 한 번씩 담아요", async () => {
    const enabled = allSamplePages().filter(isEnabled);
    const catalog = createStaticCatalog(allSamplePages());
    const listed = await catalog.list();
    expect(listed).toHaveLength(enabled.length);
    const entries = buildSitemap(listed);
    const urls = entries.map((e) => e.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const e of entries) {
      expect(e.url.startsWith(siteUrl())).toBe(true);
      expect(e.images?.[0]).toMatch(/\/og/);
    }
    expect(urls).not.toContain(absoluteUrl("/company/company-sample-0"));
  });

  it("지금 쓰는 목록으로 만든 사이트맵에 첫 화면이 있어요", async () => {
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain(absoluteUrl("/"));
    expect(urls).toHaveLength((await pageCatalog.list()).length);
  });

  it("선반에 있는 이름마다 브랜드 화면이 목록에 올라가고, 머리 정보가 서로 달라요", async () => {
    const maker = (name: string) => ({ id: name, name }) as ShelfMaker;
    const entry = (rank: number, name: string, slug: string, makers: ShelfMaker[]) => ({
      id: slug,
      slug,
      name,
      rank,
      previousRank: null,
      sourceUrl: "https://www.genrank.com/ko-kr/e/x" as SourceUrl,
      kind: "name" as const,
      makers,
    });
    const shelf = {
      weekStart: WEEK,
      builtAt: "2026-12-22T14:00:00.000Z",
      entries: [
        entry(1, "끄덕담", "끄덕담", [maker("봄눈재팜")]),
        entry(2, "느루핀", "neurupin", ["가", "나", "다", "라"].map(maker)),
        entry(3, "느루핀", "neurupin-2", []),
        // 인증 표시는 브랜드 화면이 없어요.
        { ...entry(4, "Moonmark Verified", "moonmark", []), kind: "mark" },
      ],
    } as unknown as Shelf;
    stored.view = { status: "ok", shelf };

    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toEqual(["/", "/brand/%EB%81%84%EB%8D%95%EB%8B%B4", "/brand/neurupin", "/brand/neurupin-2", "/pills", "/my-pill", "/ask", "/draw", "/how"].map((path) => absoluteUrl(path)));

    const pages = shelfPages(shelf);
    expect(auditHeads(pages.map((page) => headFromMetadata(pagePath(page.ref), pageMetadata(page))))).toEqual([]);
    expect(pageText(pages[1]).description).toContain("찾은 회사: 봄눈재팜.");
    expect(pageText(pages[2]).description).toContain("가, 나, 다 외 1곳.");
    expect(pages.map((page) => page.qualifier)).toEqual([null, null, "neurupin", "neurupin-2"]);
    expect(await pageCatalog.get({ unit: "brand", key: "neurupin" })).toMatchObject({ name: "느루핀", weekStart: WEEK });
    expect(await pageCatalog.get({ unit: "brand", key: "없는-이름" })).toBeNull();
  });

  it("쟁반에 놓은 알과 종류마다 화면이 목록에 올라가고, 머리 정보가 서로 달라요", async () => {
    const tray = sampleTray();
    trays.view = { status: "ok", tray };
    const urls = (await sitemap()).map((e) => e.url);
    for (const { reportNo } of pillItems(tray)) expect(urls).toContain(absoluteUrl(`/pill/${reportNo}`));
    for (const { kind, count } of kindCounts(pillItems(tray))) {
      expect(urls.includes(absoluteUrl(`/pills/${kind}`))).toBe(count > 1);
    }
    expect(new Set(urls).size).toBe(urls.length);
    // 보낸 링크는 그 사람들만의 것이라 목록에 넣지 않아요.
    expect(urls.some((url) => /\/(ask|answer)\/./.test(url))).toBe(false);
    const pages = trayPages(tray);
    expect(auditHeads(pages.map((page) => headFromMetadata(pagePath(page.ref), pageMetadata(page))))).toEqual([]);
    // 품목명이 같은 신고가 둘이면 신고번호로 갈라요.
    const twins = trayPages({ ...tray, names: tray.names.map((name) => ({ ...name, filings: name.filings.map((filing) => ({ ...filing, name: "같은 이름" })) })) });
    const heads = twins.filter(({ ref }) => ref.unit === "pill").map((page) => pageText(page).title);
    expect(new Set(heads).size).toBe(heads.length);
  });

  it("같은 페이지를 두 번 넣으면 목록을 만들지 않아요", () => {
    expect(() => createStaticCatalog([HOME_PAGE, HOME_PAGE])).toThrow();
  });
});

describe("사이트 주소", () => {
  it("직접 넣은 값, 운영, 미리보기, 내 컴퓨터 순서로 정해요", () => {
    expect(siteUrl({ SITE_URL: "https://example.test/" })).toBe("https://example.test");
    expect(siteUrl({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "prod.example.test" })).toBe(
      "https://prod.example.test",
    );
    expect(siteUrl({ VERCEL_ENV: "preview", VERCEL_BRANCH_URL: "branch.example.test", VERCEL_URL: "x.test" })).toBe(
      "https://branch.example.test",
    );
    expect(siteUrl({ VERCEL_ENV: "preview", VERCEL_URL: "x.test" })).toBe("https://x.test");
    expect(siteUrl({})).toBe("http://localhost:3000");
    expect(() => absoluteUrl("no-slash")).toThrow();
  });
});

describe("저장소 전체에 색인 차단이 없어요", () => {
  const root = process.cwd();
  const dirs = ["app", "components", "lib"];
  const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|json)$/;
  // lib/seo/는 점검 도구라서 "noindex"라는 낱말을 담고 있어요. 이 폴더의 출력은 위 시험이 봐요.
  const skip = (path: string) =>
    path.startsWith("lib/seo/") || path.includes("node_modules/") || path === "package-lock.json";

  function walk(dir: string): string[] {
    if (!existsSync(dir)) return [];
    return readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory() ? walk(full) : [full];
    });
  }

  /** 뿌리의 파일(next.config.ts, proxy.ts, middleware.ts, vercel.json 등)과 app/, components/, lib/의 코드. */
  function codeFiles(): string[] {
    const rootFiles = readdirSync(root)
      .map((name) => join(root, name))
      .filter((full) => statSync(full).isFile());
    return [...rootFiles, ...dirs.flatMap((d) => walk(join(root, d)))]
      .map((f) => relative(root, f).split("\\").join("/"))
      .filter((f) => CODE.test(f) && !skip(f));
  }

  const BLOCKING = /\bnoindex\b|\bnofollow\b|x-robots-tag|index:\s*false/i;

  it("noindex, nofollow, X-Robots-Tag를 쓰는 파일이 없어요", () => {
    const files = codeFiles();
    expect(files).toEqual(expect.arrayContaining(["next.config.ts", "app/robots.ts"]));
    const offenders = files.filter((f) => BLOCKING.test(readFileSync(join(root, f), "utf8")));
    expect(offenders).toEqual([]);
  });

  it("보낸 링크의 화면도 색인을 막지 않아요. 위의 낱말 찾기는 이 폴더를 건너뛰어서 값으로 봐요", () => {
    expect(sharedMetadata({ title: "가", description: "나", path: "/ask/x", image: "/og" }).robots).toEqual(INDEXABLE);
    const source = readFileSync(join(root, "lib/seo/metadata.ts"), "utf8");
    expect(BLOCKING.test(source)).toBe(false);
  });

  it("뿌리의 proxy.ts나 next.config의 머리말로 다는 X-Robots-Tag도 잡아요", () => {
    const samples = [
      `response.headers.set("X-Robots-Tag", "noindex");`,
      `headers: [{ key: "x-robots-tag", value: "none" }]`,
      `robots: { index: false }`,
    ];
    for (const sample of samples) expect(BLOCKING.test(sample), sample).toBe(true);
  });
});
