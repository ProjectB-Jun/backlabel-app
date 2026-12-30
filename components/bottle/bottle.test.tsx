// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { asWeekStart, browserStorageKey, type SourceUrl } from "@/lib/contracts";
import { BOTTLE_COPY, bottleLabelName, companyLabelName } from "@/lib/copy";
import type { SourceProps } from "../SourceAttribution";
import { BottleIntro } from "./BottleIntro";
import { BottleShelf, defaultPick, turnedWith } from "./BottleShelf";
import { BottleStage } from "./BottleStage";
import { fitText, type Measure } from "./fit";
import { MIN_LABEL_PX, layoutBigLabel, layoutSmallLabel, shelfScale, stageScale, type BottleFace } from "./label";
import { BOTTLE_COLORWAYS, BOTTLE_PATTERNS, BOTTLE_SHAPES, lookFor, type BottleShapeName } from "./looks";
import { SoundToggle } from "./SoundToggle";
import { companyText, recordRows, recordSummary, smallCompanyText, type BottleItem, type BottleRecords, type CompanyCount } from "./text";

const some = (count: number, places = 1): CompanyCount => ({ count, places });
const NONE = some(0, 0);
const CLEAN: BottleRecords = { nameRecalls: 0, otherProducts: false, companyRecalls: NONE, penalties: NONE, confirmed: 1, recallsChecked: true, penaltiesChecked: true };
const UNCHECKED = { recallsChecked: false, penaltiesChecked: false };
const WAITING = { ...UNCHECKED, confirmed: 0 };

// 시험을 위해 지은 이름이에요. 실제 브랜드나 회사가 아니에요.
const alpha = { id: "alpha", name: "(주)서릿골바이오" };
const beta = { id: "beta", name: "봄눈재팜" };
const item = (id: string, name: string, company: BottleItem["company"], records: Partial<BottleRecords> = {}): BottleItem => ({
  id,
  name,
  href: `/b/${id}`,
  company,
  records: { ...CLEAN, ...records },
});
const items = [
  item("a", "끄덕담", beta, { companyRecalls: some(1) }),
  item("b", "느루핀", alpha, { penalties: some(1) }),
  item("c", "초롱쿠", alpha, { penalties: some(1) }),
  item("d", "살핀달", null, WAITING),
  item("e", "하늬붐", null, WAITING),
] as const satisfies readonly [BottleItem, ...BottleItem[]];
const source: SourceProps = {
  weekStart: asWeekStart("2026-12-20"),
  sourceUrl: "https://www.genrank.com/ko-kr/c/test-category" as SourceUrl,
  kind: "category",
};

/** 한글은 글자 크기의 0.92배, 라틴 대문자와 숫자는 0.62배, 빈칸은 0.26배로 넉넉하게 잡은 너비. */
const measure: Measure = (text) =>
  Array.from(text).reduce((sum, ch) => sum + (ch === " " ? 0.26 : /[ -~]/.test(ch) ? 0.62 : 0.92), 0);

describe("통의 모양과 색", () => {
  it("같은 ID와 이름이면 늘 같은 통이에요", () => {
    expect(lookFor("brand-1", "느루핀")).toEqual(lookFor("brand-1", "느루핀"));
  });

  it("모양, 색, 무늬가 한쪽으로 몰리지 않아요", () => {
    const total = 3000;
    const shapes = new Map<string, number>();
    const patterns = new Map<string, number>();
    const colors = new Map<string, number>();
    const count = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
    for (let i = 0; i < total; i += 1) {
      const look = lookFor(`entity_${i}`, "이름");
      count(shapes, look.shape);
      count(patterns, look.pattern);
      count(colors, [look.body, look.cap, look.label, look.accent].join());
    }
    for (const [map, kinds] of [
      [shapes, Object.keys(BOTTLE_SHAPES).length],
      [patterns, BOTTLE_PATTERNS.length],
      [colors, BOTTLE_COLORWAYS.length],
    ] as const) {
      expect(map.size).toBe(kinds);
      for (const [key, n] of map) {
        expect(n / (total / kinds), key).toBeGreaterThan(0.75);
        expect(n / (total / kinds), key).toBeLessThan(1.25);
      }
    }
  });

  it("긴 이름은 라벨이 좁은 스포이트 통에 넣지 않아요", () => {
    for (let i = 0; i < 300; i += 1) expect(lookFor(`e${i}`, "가람누리골드").shape).not.toBe("dropper");
  });
});

describe("라벨 글자 맞추기", () => {
  it("넉넉하면 한 줄, 좁으면 낱말 사이에서 나눠요", () => {
    const options = { maxWidth: 6, maxSize: 2, minSize: 1, maxLines: 3 };
    expect(fitText("느루핀", measure, options).lines).toEqual(["느루핀"]);
    expect(fitText("Moonbrook Farms", measure, options).lines).toEqual(["Moonbrook", "Farms"]);
    const tight = { maxWidth: 6, maxSize: 2, minSize: 0.5, maxLines: 3, goodSize: 1.5 };
    expect(fitText("Moonbrook Farms", measure, tight).lines).toEqual(["Moonbrook", "Farms"]);
    expect(fitText("Moonbrook", measure, tight).lines).toEqual(["Moonbrook"]);
    expect(fitText("서릿골바이오", measure, tight).lines).toEqual(["서릿골", "바이오"]);
    expect(fitText("봄눈재팜", measure, { ...tight, maxWidth: 4 }).lines).toEqual(["봄눈재팜"]);
    // 고르기가 같으면 앞줄을 길게 해요.
    expect(fitText("너울목헬스", measure, { ...tight, maxWidth: 4.5 }).lines).toEqual(["너울목", "헬스"]);
  });

  it("끝까지 안 들어가면 가장 작은 크기로 두고 끝을 줄여요", () => {
    const fitted = fitText("가나다라마바사아자차카타파하", measure, { maxWidth: 3, maxSize: 2, minSize: 1, maxLines: 2 });
    expect(fitted.size).toBe(1);
    expect(fitted.lines).toHaveLength(2);
    for (const line of fitted.lines) expect(measure(line)).toBeLessThanOrEqual(3);
    expect(fitted.lines.join("")).toContain("…");
  });

  it("여러 낱말이면 줄마다 자르지 않고, 뒤쪽 낱말을 빼고 끝에만 말줄임표를 붙여요", () => {
    const fitted = fitText("가나다 라마바사 아자차카 타파하", measure, { maxWidth: 4.8, maxSize: 2, minSize: 1, maxLines: 2 });
    expect(fitted.lines).toEqual(["가나다", "라마바사…"]);
    const last = fitText("가나다 라마바사 아자차카 타파하", measure, { maxWidth: 4.8, maxSize: 2, minSize: 1, maxLines: 3, keepLast: true });
    expect(last.lines).toEqual(["가나다", "라마바사…", "타파하"]);
  });

  it("작은 라벨에서는 법인 표시를 빼요", () => {
    expect(companyLabelName("(주)서릿골바이오")).toBe("서릿골바이오");
    expect(companyLabelName("주식회사 너울목")).toBe("너울목");
    expect(companyLabelName("봄눈재팜㈜")).toBe("봄눈재팜");
    expect(companyLabelName("주식회사")).toBe("주식회사");
    expect(bottleLabelName("포슬담 (서릿골 브랜드)")).toBe("포슬담");
    expect(bottleLabelName("(포슬담)")).toBe("(포슬담)");
  });
});

// 줄 높이와 칸 수는 실제 스타일에서 읽어요. 스타일이 바뀌면 이 시험도 새 값으로 봐요.
const css = readFileSync(join(process.cwd(), "app/globals.css"), "utf8");
const shelfRules = [...css.matchAll(/repeat\((\d), minmax\(0, 1fr\)\);\s*grid-auto-rows: (\d+)px/g)].map((m) => ({
  columns: Number(m[1]),
  row: Number(m[2]),
}));
const stageHeight = Number(/\.bl-stage__hold \{[^}]*height: (\d+)px/.exec(css)?.[1]);

describe("통에 적은 글자는 화면에서 13px 이상이고 라벨 밖으로 나가지 않아요", () => {
  const NAMES = ["달", "NB", "느루핀", "모도리온", "온새미로랩", "Moonbrook Farms", "가람누리골드뉴트리션", "봄여름가을겨울건강한생활연구"];
  const COMPANIES = ["봄눈재팜", "서릿골바이오", "너울목생명과학연구소", "Moonbrook Naturals Korea", BOTTLE_COPY.noCompany, BOTTLE_COPY.unsureCompany];
  const SUMMARIES = [
    BOTTLE_COPY.none,
    BOTTLE_COPY.unknown,
    BOTTLE_COPY.notSearched,
    BOTTLE_COPY.waitingShort,
    BOTTLE_COPY.summary.placesSearched(11),
    BOTTLE_COPY.summary.recalls(12),
    BOTTLE_COPY.summary.ofCompany(BOTTLE_COPY.summary.recalls(12)),
    BOTTLE_COPY.summary.ofPlaces(9, BOTTLE_COPY.summary.penalties(28)),
    BOTTLE_COPY.summary.manyPlaces.penalties,
  ];
  const shapes = Object.keys(BOTTLE_SHAPES) as BottleShapeName[];
  const faces = (shape: BottleShapeName): BottleFace[] =>
    NAMES.filter((name) => shape !== "dropper" || Array.from(name).length <= 4).flatMap((name) =>
      COMPANIES.flatMap((company) =>
        SUMMARIES.map((summary) => ({ id: name, look: { ...lookFor("x", name), shape }, name, company, summary })),
      ),
    );

  it("스타일에서 선반 두 가지와 큰 통 높이를 읽어요", () => {
    expect(shelfRules).toEqual([
      { columns: 3, row: 172 },
      { columns: 5, row: 220 },
    ]);
    expect(stageHeight).toBe(380);
    // 통을 그리지 못하면 같은 높이에서 시작해, 글자가 길 때만 칸이 늘어나요.
    const flatRows = [...css.matchAll(/\.bl-shelf\[data-flat\] \.bl-shelf__list \{\s*grid-auto-rows: minmax\((\d+)px, auto\)/g)];
    expect(flatRows.map((m) => Number(m[1]))).toEqual(shelfRules.map(({ row }) => row));
  });

  it.each([
    [320, 0],
    [360, 0],
    [390, 0],
    [599, 0],
    [600, 1],
    [900, 1],
  ])("선반, 폭 %ipx", (width, rule) => {
    const { columns, row } = shelfRules[rule];
    const scale = shelfScale(row, width / columns);
    for (const shape of shapes) {
      const label = BOTTLE_SHAPES[shape].label[1] - BOTTLE_SHAPES[shape].label[0];
      for (const face of faces(shape)) {
        const layout = layoutSmallLabel(face, scale, measure);
        const where = `${shape} ${face.name} ${face.company} ${face.summary}`;
        for (const text of [layout.name, layout.title, layout.company, layout.summary]) {
          expect(text.size * scale, where).toBeGreaterThanOrEqual(MIN_LABEL_PX - 1e-6);
          expect(text.baseline, where).toBeLessThan(label);
        }
        const top = (text: typeof layout.name) => text.baseline - text.size * (0.86 + (text.lines.length - 1) * 1.14);
        expect(top(layout.name), where).toBeGreaterThan(0);
        expect(top(layout.title), where).toBeGreaterThan(0.05 * label);
        expect(top(layout.company), where).toBeGreaterThan(layout.title.baseline);
        expect(top(layout.summary), where).toBeGreaterThan(layout.company.baseline);
        // 기록은 줄이면 뜻이 달라져서 끝을 자르지 않아요.
        expect(layout.summary.lines, where).toEqual([face.summary]);
      }
    }
  });

  it("브랜드 화면의 큰 통", () => {
    const scale = stageScale(stageHeight);
    for (const shape of shapes) {
      const label = BOTTLE_SHAPES[shape].label[1] - BOTTLE_SHAPES[shape].label[0];
      for (const face of faces(shape)) {
        const rows = recordRows(item("x", face.name, { id: "c", name: face.company, others: 11 }, { confirmed: 12, companyRecalls: some(12, 10), penalties: some(28, 12) }));
        const layout = layoutBigLabel({ ...face, detail: { category: "비타민D", makerLabel: BOTTLE_COPY.reporter, rows } }, scale, measure);
        const where = `${shape} ${face.name} ${face.company}`;
        const texts = [layout.name, layout.category, layout.maker, layout.company, ...layout.rows.flatMap((r) => [r.label, r.value])];
        for (const text of texts) {
          expect(text.size * scale, where).toBeGreaterThanOrEqual(MIN_LABEL_PX - 1e-6);
          expect(text.baseline, where).toBeLessThan(label);
        }
        // 건수는 줄이면 뜻이 달라져서 끝을 자르지 않아요.
        expect(layout.rows.map(({ value }) => value.lines.join("")), where).toEqual(rows.map(([, value]) => value));
        for (const { label, value } of layout.rows) {
          expect(measure(label.lines[0]) * label.size + measure(value.lines[0]) * value.size, where).toBeLessThan(layout.arc);
        }
        const companyTop = layout.company.baseline - layout.company.size * (0.86 + (layout.company.lines.length - 1) * 1.14);
        expect(companyTop, where).toBeGreaterThan(layout.maker.baseline);
        expect(layout.company.baseline, where).toBeLessThan(layout.divider);
      }
    }
  });
});

describe("기록 문구", () => {
  it("누구의 기록인지 나눠 적고, 없는 것과 확인하지 못한 것을 섞지 않아요", () => {
    const summary = (records: Partial<BottleRecords>) => recordSummary(item("x", "느루핀", alpha, records));
    expect(summary({ nameRecalls: 2, companyRecalls: some(5) })).toBe("이 이름 회수 2건");
    expect(recordSummary(item("x", "느루핀", alpha, { nameRecalls: 2 }), true)).toBe("회수 2건");
    expect(summary({ companyRecalls: some(1) })).toBe("회사 회수 1건");
    expect(summary({ penalties: some(1) })).toBe("회사 처분 1건");
    expect(summary({})).toBe("찾은 기록 없음");
    expect(summary({ penaltiesChecked: false })).toBe("기록 확인 못 함");
    expect(summary({ ...UNCHECKED, penalties: some(4) })).toBe("회사 처분 4건");
  });

  it("맞는 회사인지 확인하기 전이면 그렇게 적고, 없음이나 확인 못 함으로 적지 않아요", () => {
    const waiting = item("x", "느루핀", alpha, WAITING);
    expect(recordSummary(waiting)).toBe("맞는 회사인지 확인 전");
    expect(recordSummary(waiting, true)).toBe("맞는지 확인 전");
    expect(recordRows(waiting)).toEqual([
      ["회사 확인", "확인 전"],
      ["회수", "찾아보기 전"],
      ["처분", "찾아보기 전"],
    ]);
    const mixed = item("x", "느루핀", { ...alpha, others: 1 }, { penalties: some(1) });
    expect(recordSummary(mixed)).toBe("2곳 중 1곳만 확인, 1곳에 처분 1건");
  });

  it("몇 곳만 확인했으면 찾은 기록이 없다고만 하지 않고, 몇 곳을 확인했는지 함께 적어요", () => {
    const partly = item("x", "느루핀", { ...alpha, others: 2 });
    expect(recordSummary(partly)).toBe("3곳 중 1곳만 확인, 찾은 기록 없음");
    // 기록을 찾았어도, 모두 찾아본 것처럼 "3곳 중 1곳에 회수 1건"이라고 하지 않아요.
    const recalled = { ...partly, records: { ...partly.records, companyRecalls: { count: 1, places: 1 } } };
    expect(recordSummary(recalled)).toBe("3곳 중 1곳만 확인, 1곳에 회수 1건");
    // 기록이 있는 회사가 한 곳이면 이름을 적어서, 앞에 적힌 회사의 기록으로 읽히지 않게 해요. 작은 통에는 자리가 없어요.
    const named = { ...recalled.records, companyRecalls: { count: 1, places: 1, only: "두메찬식품" } };
    expect(recordSummary({ ...recalled, records: named })).toBe("3곳 중 1곳만 확인, 두메찬식품에 회수 1건");
    expect(recordSummary({ ...recalled, records: { ...named, confirmed: 3 } })).toBe("3곳 중 두메찬식품에 회수 1건");
    // 회수된 것이 모두 다른 제품이면 그렇게 적어요. 처분은 제품의 기록이 아니라서 그대로예요.
    const other = { ...named, confirmed: 3, otherProducts: true };
    expect(recordSummary({ ...recalled, records: other })).toBe("3곳 중 두메찬식품에 다른 제품 회수 1건");
    expect(recordSummary({ ...recalled, records: { ...other, companyRecalls: { count: 2, places: 2 } } })).toBe("3곳 중 2곳에 다른 제품 회수 2건");
    expect(recordSummary({ ...recalled, records: { ...other, companyRecalls: { count: 0, places: 0 }, penalties: { count: 1, places: 1 } } })).toBe("3곳 중 1곳에 처분 1건");
    expect(recordSummary({ ...recalled, records: named }, true)).toBe("1곳 회수 1건");
    expect(recordSummary(partly, true)).toBe("1곳만 찾아봄");
    expect(recordRows(partly)).toEqual([
      ["찾아본 곳", "3곳 중 1곳"],
      ["회수", "찾은 기록 없음"],
      ["처분", "찾은 기록 없음"],
    ]);
    expect(recordSummary({ ...partly, records: { ...partly.records, ...UNCHECKED } })).toBe("3곳 중 1곳만 확인, 기록 확인 못 함");
  });

  it("회사가 여럿이면 몇 곳의 기록인지 적어요", () => {
    const two = item("x", "느루핀", { ...alpha, others: 1 }, { confirmed: 2, penalties: some(1), recallsChecked: false });
    expect(recordSummary(two)).toBe("2곳 중 1곳에 처분 1건");
    expect(recordSummary(two, true)).toBe("1곳 처분 1건");
    const many = item("x", "느루핀", { ...alpha, others: 11 }, { confirmed: 12, penalties: some(28, 11) });
    expect(recordSummary(many)).toBe("12곳 중 11곳에 처분 28건");
    expect(recordSummary(many, true)).toBe("여러 곳 처분");
    expect(recordRows(two)).toEqual([
      ["찾아본 곳", "2곳 중 2곳"],
      ["회수", "확인 못 함"],
      ["처분", "1곳 1건"],
    ]);
  });

  it("회사가 여럿이면 작은 통에는 몇 곳인지, 통 밖에는 이름까지 적어요", () => {
    const several = item("x", "느루핀", { id: "c", name: "(주)서릿골바이오", others: 2 });
    expect(companyText(several)).toBe("(주)서릿골바이오 외 2곳");
    expect(smallCompanyText(several)).toBe("회사 3곳");
    expect(smallCompanyText(item("x", "느루핀", { id: "c", name: "(주)서릿골바이오", others: 0 }))).toBe("서릿골바이오");
    expect(smallCompanyText(item("x", "느루핀", null))).toBe("회사를 찾지 못함");
    expect(smallCompanyText({ ...item("x", "느루핀", null), unsure: true })).toBe("회사를 가릴 수 없음");
  });

  it("큰 통의 줄도 같은 규칙이에요", () => {
    expect(recordRows(item("x", "느루핀", alpha, { companyRecalls: some(2), penaltiesChecked: false }))).toEqual([
      ["회사 확인", "확인함"],
      ["회수", "회사 2건"],
      ["처분", "확인 못 함"],
    ]);
    expect(recordRows(item("x", "느루핀", null, WAITING))).toEqual([
      ["회수", "확인 못 함"],
      ["처분", "확인 못 함"],
    ]);
  });

  it("이 이름의 회수가 있으면 회사의 다른 회수보다 먼저 적어요", () => {
    const [, recall] = recordRows(item("x", "느루핀", alpha, { nameRecalls: 1, companyRecalls: some(2) }));
    expect(recall).toEqual(["회수", "이 이름 1건"]);
  });
});

/* ── 부품 ── */

const engine = vi.hoisted(() => ({
  fails: false,
  show: vi.fn(),
  settle: vi.fn(() => false),
  dispose: vi.fn(),
  columns: [] as number[],
  enters: [] as Array<boolean | undefined>,
  onLost: null as null | (() => void),
  /** 처음 그리는 준비가 끝나는 때. */
  ready: Promise.resolve(),
}));
vi.mock("./engine", () => ({
  loadDesk: () => Promise.resolve(),
  BottleView: class {
    constructor(_host: unknown, _faces: unknown, options: { columns: number; enter?: boolean; onLost: () => void }) {
      if (engine.fails) throw new Error("WebGL unavailable");
      engine.columns.push(options.columns);
      engine.enters.push(options.enter);
      engine.onLost = options.onLost;
    }
    start = () => engine.ready;
    show = engine.show;
    settle = engine.settle;
    dispose = engine.dispose;
    resize() {}
    draw() {}
    setAngle() {}
    angleOf() {
      return 0;
    }
  },
}));

let still = false;
beforeAll(() => {
  // jsdom에는 크기 관찰과 화면 조건 확인이 없어요.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly callback: () => void) {}
      observe() {
        this.callback();
      }
      disconnect() {}
    },
  );
  window.matchMedia = ((query: string) => ({ matches: still, media: query })) as typeof window.matchMedia;
});
beforeEach(() => {
  engine.fails = false;
  engine.ready = Promise.resolve();
  still = true;
  engine.show.mockClear();
  engine.dispose.mockClear();
  engine.columns.length = 0;
  engine.enters.length = 0;
});
afterEach(cleanup);

const lastShown = () => [...(engine.show.mock.lastCall?.[0] as Set<string>)].sort();
/** 버튼은 `show`를 부르기 바로 앞에 나타나서, 처음 돌린 것까지 기다려요. */
const firstShown = () => vi.waitFor(() => expect(engine.show).toHaveBeenCalled());

describe("약통 선반", () => {
  it("같은 회사의 통끼리 묶고, 회사를 찾지 못한 통은 혼자 돌아요", () => {
    expect([...turnedWith(items, "b")]).toEqual(["b", "c"]);
    expect([...turnedWith(items, "d")]).toEqual(["d"]);
    expect(turnedWith(items, null).size).toBe(0);
    expect(defaultPick(items)).toBe("b");
  });

  it("3D를 받기 전에도 이름, 회사, 기록이 링크 글자로 있고 근거 줄과 안내가 있어요", () => {
    const { container } = render(<BottleShelf label="이번 주 이름" items={items} source={source} />);
    const list = screen.getByRole("list", { name: "이번 주 이름" });
    const links = within(list).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/b/a", "/b/b", "/b/c", "/b/d", "/b/e"]);
    expect(links[1].textContent).toBe("느루핀(주)서릿골바이오회사 처분 1건");
    expect(links[3].textContent).toBe("살핀달회사를 찾지 못함기록 못 찾아봄");
    // 고른 이름의 기록은 아래 막대에도 적어요.
    expect(container.querySelector(".bl-bar__record")?.textContent).toBe("회사 처분 1건");
    // 첫 화면의 근거는 한 줄로 접어 두고, 원본 링크는 그 안에 있어요.
    const evidence = container.querySelector<HTMLDetailsElement>('details[data-source="genrank"]')!;
    expect(evidence.open).toBe(false);
    expect(evidence.querySelector("summary")!.textContent).toMatch(/^출처: GenRank\.com 2026년 \d+월 \d+일 주/);
    expect(evidence.querySelectorAll("a[data-source-link]")).toHaveLength(1);
    expect(screen.getByRole("link", { name: BOTTLE_COPY.openRecord }).getAttribute("href")).toBe("/b/b");
  });

  it("3D를 다 그려도 글자는 그대로예요", async () => {
    const { container } = render(<BottleShelf label="이번 주 이름" items={items} source={source} />);
    const before = container.textContent;
    await screen.findByRole("button", { name: /느루핀/ });
    expect(container.textContent).toBe(before);
  });

  it("누르면 같은 회사가 함께 돌고, 같은 회사의 다른 통을 누르면 고른 이름만 바뀌고, 다시 누르면 앞면이에요", async () => {
    render(<BottleShelf label="이번 주 이름" items={items} source={source} />);
    const nuru = await screen.findByRole("button", { name: /느루핀/ });
    await firstShown();
    expect(lastShown()).toEqual(["b", "c"]);
    expect(nuru.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: /초롱쿠/ }));
    expect(lastShown()).toEqual(["b", "c"]);
    expect(screen.getByRole("link", { name: BOTTLE_COPY.openRecord }).getAttribute("href")).toBe("/b/c");

    fireEvent.click(screen.getByRole("button", { name: /초롱쿠/ }));
    expect(lastShown()).toEqual([]);
    expect(screen.getByText(BOTTLE_COPY.pickHint)).toBeTruthy();

    fireEvent.keyDown(screen.getByRole("button", { name: /끄덕담/ }), { key: " " });
    expect(lastShown()).toEqual(["a"]);
  });

  it("3D를 그리지 못하면 링크 그대로 두고, 통을 돌리라는 안내를 바꿔요. 다시 그리면 되돌려요", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const page = (
      <>
        <BottleIntro title="통을 돌려요" hint="통을 눌러요" lead="소개" flat={{ title: "이름을 눌러요", hint: "기록이 나와요" }} />
        <BottleShelf label="이번 주 이름" items={items} source={source} />
      </>
    );
    engine.fails = true;
    const { container, unmount } = render(page);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("통을 돌려요");
    expect(await screen.findByRole("heading", { name: "이름을 눌러요" })).toBeTruthy();
    expect(container.textContent).not.toContain("통을 눌러요");
    expect(container.querySelector("[data-ready]")).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    // 어디에서 멈췄는지 콘솔에 남겨요.
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("Bottle view failed"), expect.anything());
    warn.mockRestore();
    unmount();

    engine.fails = false;
    render(page);
    expect(await screen.findByRole("heading", { name: "통을 돌려요" })).toBeTruthy();
  });

  it("그리는 도구를 잃으면 글자로 돌아가고, 화면이 다시 보이면 두 번까지 다시 그려요", async () => {
    const { container } = render(<BottleShelf label="이번 주 이름" items={items} source={source} />);
    const flat = () => container.querySelector(".bl-shelf")!.hasAttribute("data-flat");
    const bar = () => container.querySelector(".bl-bar")!.textContent;
    for (const drawn of [1, 2, 3]) {
      const nuru = await screen.findByRole("button", { name: /느루핀/ });
      // 고른 것이 없게 해 둬요.
      if (drawn === 1) fireEvent.click(nuru);
      expect(bar()).toBe(BOTTLE_COPY.pickHint);
      expect([engine.columns.length, flat()]).toEqual([drawn, false]);
      engine.onLost?.();
      // 돌릴 통이 없는 동안에는 안내도 통을 돌리라고 하지 않아요.
      expect(await screen.findByRole("link", { name: /느루핀/ })).toBeTruthy();
      expect([flat(), bar()]).toEqual([true, BOTTLE_COPY.pickHintFlat]);
      fireEvent(document, new Event("visibilitychange"));
    }
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(engine.columns).toHaveLength(3);
  });

  it("처음 그리는 준비가 끝날 때까지 글자를 보여 주고, 그 사이에 떠나면 그리지 않아요", async () => {
    let finish = () => {};
    engine.ready = new Promise((resolve) => (finish = resolve));
    const { container, unmount } = render(<BottleShelf label="이번 주 이름" items={items} source={source} />);
    await vi.waitFor(() => expect(engine.columns).toHaveLength(1));
    expect(container.querySelector("[data-ready]")).toBeNull();
    expect(screen.getByRole("link", { name: /느루핀/ })).toBeTruthy();
    unmount();
    finish();
    await engine.ready;
    expect(engine.dispose).toHaveBeenCalledTimes(1);
    expect(engine.show).not.toHaveBeenCalled();
  });

  it("처음 열 때만 통이 들어와요. 다시 열거나 움직임 줄이기를 켰으면 제자리에 있어요", async () => {
    const open = async () => {
      vi.resetModules();
      return (await import("./BottleShelf")).BottleShelf;
    };
    const Still = await open();
    render(<Still label="이번 주 이름" items={items} source={source} />);
    await firstShown();
    expect(engine.enters).toEqual([false]);
    cleanup();

    still = false;
    engine.show.mockClear();
    const Moving = await open();
    const { unmount } = render(<Moving label="이번 주 이름" items={items} source={source} />);
    const nuru = await screen.findByRole("button", { name: /느루핀/ });
    expect(engine.show).not.toHaveBeenCalled();
    // 저절로 돌기 전에 고른 통을 눌러도 풀리지 않고 바로 돌아요.
    fireEvent.click(nuru);
    expect(engine.show).toHaveBeenLastCalledWith(new Set(["b", "c"]), true);
    expect(nuru.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(nuru);
    expect(engine.show).toHaveBeenLastCalledWith(new Set(), true);
    unmount();
    render(<Moving label="이번 주 이름" items={items} source={source} />);
    await vi.waitFor(() => expect(engine.enters).toEqual([false, true, false]));
    cleanup();

    // 누르지 않으면 통이 다 선 다음 저절로 돌아요.
    engine.show.mockClear();
    const Again = await open();
    render(<Again label="이번 주 이름" items={items} source={source} />);
    await vi.waitFor(() => expect(engine.show).toHaveBeenCalledWith(new Set(["b", "c"]), true, true), { timeout: 3000 });
  });

  it("화면을 떠나면 그리던 것을 정리해요", async () => {
    const { unmount } = render(<BottleShelf label="이번 주 이름" items={items} source={source} />);
    await screen.findByRole("button", { name: /느루핀/ });
    unmount();
    expect(engine.dispose).toHaveBeenCalled();
  });
});

describe("소리 단추", () => {
  it("3D 통이 화면에 있을 때만 보이고, 누르면 꺼지고 켜져요", async () => {
    vi.stubGlobal("AudioContext", class {});
    render(
      <>
        <SoundToggle />
        <BottleShelf label="이번 주 이름" items={items} source={source} />
      </>,
    );
    expect(screen.queryByRole("button", { name: BOTTLE_COPY.muteSound })).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: BOTTLE_COPY.muteSound }));
    expect(localStorage.getItem(browserStorageKey("sound"))).toBe("off");
    expect(screen.getByRole("button", { name: BOTTLE_COPY.playSound })).toBeTruthy();
    localStorage.clear();
  });
});

describe("브랜드 화면의 큰 통", () => {
  it("라벨에 적은 회사와 기록이 글자로도 있어요", () => {
    const { container } = render(<BottleStage item={items[1]} category="비타민D" />);
    const text = container.querySelector("dl")?.textContent;
    expect(text).toBe("신고한 회사(주)서릿골바이오회사 확인확인함회수찾은 기록 없음처분회사 1건");
    expect((screen.getByRole("button", { name: BOTTLE_COPY.turn }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("열면 뒷면을 보여 주고, 단추를 누르면 앞면과 뒷면을 오가요", async () => {
    render(<BottleStage item={items[1]} category="비타민D" />);
    const turn = screen.getByRole("button", { name: BOTTLE_COPY.turn }) as HTMLButtonElement;
    await vi.waitFor(() => expect(turn.disabled).toBe(false));
    await firstShown();
    expect(lastShown()).toEqual(["b"]);
    fireEvent.click(turn);
    expect(lastShown()).toEqual([]);
    fireEvent.click(turn);
    expect(lastShown()).toEqual(["b"]);
  });
});
