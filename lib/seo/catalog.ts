import type { Shelf, Tray, WeekStart } from "@/lib/contracts";
import { TRAY_COPY, aboutSize, pillsText } from "@/lib/copy";
import { drawnFilings } from "@/lib/match/tray";
import { kindCounts } from "@/lib/pill";
import { homeShelf, homeTray } from "@/lib/snapshot";
import { HOME, SINGLE_PAGES, enabledUnits, pageId, type PageRef } from "./routes";
import { SITE_NAME } from "./site";
import { kindSummary, makerSummary, pillSummary } from "./text";

/**
 * 검색 노출에 올릴 페이지 목록.
 *
 * 사이트맵과 공유 그림이 같은 목록을 봐요. 목록에 없는 주소는 공유 그림이 404를 돌려줘요.
 * 아무 주소나 넣어 이 서비스 이름이 찍힌 그림을 만들지 못하게 하려는 거예요.
 *
 * 목록은 하나뿐인 화면들과, 저장해 둔 선반에 있는 이름마다 하나씩인 브랜드 화면, 쟁반에 놓은 알마다 하나씩인
 * 알 화면이에요. 선반이나 쟁반을 읽지 못하면 그 화면들이 빠져요.
 */

export interface SeoPage {
  ref: PageRef;
  /** 사람이 읽는 이름(카테고리 이름, 브랜드 이름, 질문 문장). 첫 화면은 사이트 이름. */
  name: string;
  /** 같은 이름이 둘 이상일 때 구분하는 말(예: 만든 곳). 없으면 null. */
  qualifier: string | null;
  /** 이 페이지 데이터의 측정 주. 아직 저장본이 없으면 null. */
  weekStart: WeekStart | null;
  /**
   * 이 페이지만의 핵심 사실 한 문장. 있으면 설명의 앞에 둬요. 화면이 보여 주는 사실과
   * 같은 근거에서 나와야 해요. 없으면 null.
   */
  summary: string | null;
  /** 내용이 마지막으로 바뀐 때, ISO 8601. 사이트맵의 lastModified. 모르면 null. */
  lastModified: string | null;
}

export interface PageCatalog {
  list(): Promise<readonly SeoPage[]>;
  get(ref: PageRef): Promise<SeoPage | null>;
}

/** 정해 둔 목록으로 만드는 목록. 꺼진 단위의 페이지는 빼요. */
export function createStaticCatalog(pages: readonly SeoPage[]): PageCatalog {
  const allowed = new Set<string>([...Object.keys(SINGLE_PAGES), ...enabledUnits()]);
  const visible = pages.filter((p) => allowed.has(p.ref.unit));
  const byId = new Map(visible.map((p) => [pageId(p.ref), p]));
  if (byId.size !== visible.length) {
    throw new Error("같은 페이지가 목록에 두 번 들어 있어요");
  }
  return {
    async list() {
      return visible;
    },
    async get(ref) {
      return byId.get(pageId(ref)) ?? null;
    },
  };
}

export const HOME_PAGE: SeoPage = {
  ref: HOME,
  name: SITE_NAME,
  qualifier: null,
  weekStart: null,
  summary: null,
  lastModified: null,
};

/** 꿀꺽의 하나뿐인 화면들. */
export const PILLS_PAGE: SeoPage = { ...HOME_PAGE, ref: { unit: "pills" } };
export const MINE_PAGE: SeoPage = { ...HOME_PAGE, ref: { unit: "mine" } };
export const SEND_PAGE: SeoPage = { ...HOME_PAGE, ref: { unit: "send" } };
export const DRAW_PAGE: SeoPage = { ...HOME_PAGE, ref: { unit: "draw" } };
export const HOW_PAGE: SeoPage = { ...HOME_PAGE, ref: { unit: "how" } };
const PILL_PAGES = [PILLS_PAGE, MINE_PAGE, SEND_PAGE, DRAW_PAGE, HOW_PAGE] as const;

/** 쟁반에 놓은 알의 화면들. 품목명이 같은 신고가 둘이면 신고번호로 구분해요. */
export function trayPages(tray: Pick<Tray, "names" | "weekStart" | "builtAt">): SeoPage[] {
  const common = { weekStart: tray.weekStart, lastModified: tray.builtAt, qualifier: null };
  const drawn = drawnFilings(tray);
  const seen = new Map<string, number>();
  for (const { filing } of drawn) seen.set(filing.name, (seen.get(filing.name) ?? 0) + 1);
  return [
    ...PILL_PAGES.map((page) => ({ ...page, ...common })),
    ...kindCounts(drawn).map(({ kind, count }) => ({ ...common, ref: { unit: "kind" as const, key: kind }, name: TRAY_COPY.kinds[kind], summary: kindSummary(TRAY_COPY.kinds[kind], count) })),
    ...drawn.map(({ filing, pill }) => ({
      ...common,
      ref: { unit: "pill" as const, key: filing.reportNo },
      name: filing.name,
      qualifier: (seen.get(filing.name) ?? 0) > 1 ? filing.reportNo : null,
      summary: pillSummary(aboutSize(pill.size.length, pill.size.width), pillsText(pill.perDay)),
    })),
  ];
}

/** 선반에 있는 이름의 페이지들. 이름이 같은 것이 둘이면 슬러그로 구분해요. */
export function shelfPages(shelf: Shelf): SeoPage[] {
  const common = { weekStart: shelf.weekStart, lastModified: shelf.builtAt };
  const entries = shelf.entries.filter((entry) => entry.kind === "name");
  const seen = new Map<string, number>();
  for (const { name } of entries) seen.set(name, (seen.get(name) ?? 0) + 1);
  return [
    { ...HOME_PAGE, ...common },
    ...entries.map((entry) => ({
      ...common,
      ref: { unit: "brand" as const, key: entry.slug },
      name: entry.name,
      qualifier: (seen.get(entry.name) ?? 0) > 1 ? entry.slug : null,
      summary: entry.makers[0] ? makerSummary(entry.makers.map((maker) => maker.name)) : null,
    })),
  ];
}

async function currentCatalog(): Promise<PageCatalog> {
  const [{ shelf }, { tray }] = await Promise.all([homeShelf(), homeTray()]);
  return createStaticCatalog([...(shelf ? shelfPages(shelf) : [HOME_PAGE]), ...(tray ? trayPages(tray) : PILL_PAGES)]);
}

/** 지금 쓰는 목록. 부를 때마다 저장해 둔 선반과 쟁반을 읽어요. */
export const pageCatalog: PageCatalog = {
  list: async () => (await currentCatalog()).list(),
  get: async (ref) => (await currentCatalog()).get(ref),
};
