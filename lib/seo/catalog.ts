import type { Shelf, WeekStart } from "@/lib/contracts";
import { homeShelf } from "@/lib/snapshot";
import { HOME, enabledUnits, pageId, type PageRef } from "./routes";
import { SITE_NAME } from "./site";
import { makerSummary } from "./text";

/**
 * 검색 노출에 올릴 페이지 목록.
 *
 * 사이트맵과 공유 그림이 같은 목록을 봐요. 목록에 없는 주소는 공유 그림이 404를 돌려줘요.
 * 아무 주소나 넣어 이 서비스 이름이 찍힌 그림을 만들지 못하게 하려는 거예요.
 *
 * 목록은 첫 화면과, 저장해 둔 선반에 있는 이름마다 하나씩인 브랜드 화면이에요. 선반을 읽지
 * 못하면 첫 화면만 있어요.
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
  const allowed = new Set<string>(["home", ...enabledUnits()]);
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
  const { shelf } = await homeShelf();
  return createStaticCatalog(shelf ? shelfPages(shelf) : [HOME_PAGE]);
}

/** 지금 쓰는 목록. 부를 때마다 저장해 둔 선반을 읽어요. */
export const pageCatalog: PageCatalog = {
  list: async () => (await currentCatalog()).list(),
  get: async (ref) => (await currentCatalog()).get(ref),
};
