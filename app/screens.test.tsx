// @vitest-environment jsdom
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Shelf, ShelfEntry, ShelfMaker, ShelfProduct } from "@/lib/contracts";
import { BRAND_COPY, HOME_COPY, STATUS_COPY, TRAY_COPY, TRAY_STATUS_COPY } from "@/lib/copy";
import { pillsCode } from "@/lib/pill";
import type { ShelfView, TrayView } from "@/lib/snapshot";
import { sampleShelf } from "@/tests/e2e/data/make-shelf";
import { sampleTray } from "@/tests/e2e/data/make-tray";
import { pillHrefs, pillItems } from "./tray-view";
import { checkedSources, confirmedFirst, movedEntries, recordCounts, siblings, toBottle, toRanked, toWatch } from "./shelf-view";

const stored = vi.hoisted(() => ({ view: null as unknown }));
const trays = vi.hoisted(() => ({ view: null as unknown }));
vi.mock("@/lib/snapshot", () => ({ homeShelf: async () => (stored.view ?? { status: "empty", shelf: null }) as ShelfView, shelfIfReadable: async () => (stored.view as ShelfView | null)?.shelf ?? null, homeTray: async () => trays.view as TrayView, trayIfReadable: async () => (trays.view as TrayView | null)?.tray ?? null }));

const { default: Home } = await import("./page");
const { default: Pills } = await import("./pills/page");
const { default: KindTray } = await import("./pills/[...at]/page");
const { default: PillPage } = await import("./pill/[key]/page");
const { default: Draw } = await import("./draw/page");
const { default: How } = await import("./how/page");
const { default: Brand } = await import("./brand/[key]/page");
const { default: Ask } = await import("./ask/[pills]/page");
const { splitMakers } = await import("./brand/[key]/MakerSteps");

const shelf = sampleShelf();
const find = (name: string) => shelf.entries.find((entry) => entry.name === name)!;
/** 서버가 보내는 첫 HTML로 그려요. 스크립트가 돌기 전의 화면이에요. */
const html = (element: ReactElement) => {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(element);
  return container;
};
const show = async (view: ShelfView) => {
  stored.view = view;
  return html(await Home());
};
const showTray = async (view: TrayView) => {
  trays.view = view;
  return html((await Pills())!);
};
const openBrand = async (name: string, from: Shelf = shelf) => {
  stored.view = { status: "ok", shelf: from };
  return html(await Brand({ params: Promise.resolve({ key: find(name).slug }) }));
};

describe("쟁반 화면", () => {
  const tray = sampleTray();

  const openPill = async (key: string) => html(await PillPage({ params: Promise.resolve({ key }) }));
  const openKind = async (...at: string[]) => html((await KindTray({ params: Promise.resolve({ at }) }))!);

  it("하루 양이 같은 두 알과 무게의 배수를 맨 앞에 적고, 한 화면에 여섯 알까지 놓아요", async () => {
    const container = await showTray({ status: "ok", tray });
    expect(container.querySelector("h1")!.textContent).toBe("같은 양인데 알 무게는 2배예요");
    expect(container.querySelector("[data-lead]")!.textContent).toContain("하루 오메가3 600mg으로 같아요. 하나는 400mg짜리 두 알, 하나는 800mg짜리 한 알이에요.");
    const cells = [...container.querySelectorAll(".bl-spread li")];
    expect(cells).toHaveLength(6);
    expect(cells[0].textContent).toMatch(/하루 두 알, 알 무게 400mg/);
    expect(cells[1].textContent).toMatch(/하루 한 알, 알 무게 800mg/);
    for (const cell of cells) expect(cell.textContent).toMatch(/약 \d+mm/);
    // 다음 쪽과 종류는 주소가 따로 있는 화면이에요.
    expect(container.querySelector('.bl-pager a[href="/pills/all/2"]')).not.toBeNull();
    // 제목이 말하는 두 알은 첫 쪽에만 있어서, 다음 쪽에는 배수도 그 두 알의 양도 적지 않아요.
    const rest = await openKind("all", "2");
    expect(rest.querySelectorAll(".bl-spread li")).toHaveLength(pillItems(tray).length - 6);
    expect(rest.querySelector("h1")!.textContent).toBe(TRAY_COPY.board.restTitle(pillItems(tray).length));
    expect(rest.querySelector(".bl-intro")!.textContent).not.toMatch(/배예요|mg|맨 앞/);
    const omega = await openKind("omega3");
    expect(omega.querySelector("h1")!.textContent).toBe(TRAY_COPY.board.kindTitle("오메가3", 6));
    // 종류의 차례는 어느 종류를 골라도 같아서, 눌러도 칸이 자리를 옮기지 않아요.
    const order = (screen: Element) => [...screen.querySelectorAll(".bl-kinds a")].map((link) => link.getAttribute("href"));
    expect(order(await openKind("multi"))).toEqual(order(omega));
    expect([...omega.querySelectorAll(".bl-kinds a")].slice(0, 2).map((link) => [link.textContent, link.getAttribute("aria-current")])).toEqual([[`모두 ${pillItems(tray).length}`, null], ["오메가3 6", "page"]]);
    for (const gone of [["omega3", "2"], ["ginseng"]]) await expect(openKind(...gone)).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });

  it("알 하나의 화면에 신고한 회사와 기록, 신고번호, 원본 링크가 있어요. 부모님 화면에는 기록이 없어요", async () => {
    stored.view = { status: "ok", shelf };
    trays.view = { status: "ok", tray };
    const facts = async (name: string) => {
      const item = pillItems(tray, shelf).find((pill) => pill.name === name)!;
      const container = await openPill(item.reportNo);
      expect(container.querySelector("h1")!.textContent).toBe(name);
      expect(container.querySelector('a[href^="https://www.genrank.com/"]')).not.toBeNull();
      expect(container.querySelector(".bl-fit")!.textContent).toContain(TRAY_COPY.pill.estimate(item.perDay));
      const rows = new Map([...container.querySelectorAll(".bl-pill > .bl-facts > div")].map((row) => [row.querySelector("dt")!.textContent, row.querySelector("dd")!.textContent]));
      expect(rows.get(TRAY_COPY.pill.facts.filing)).toBe(item.reportNo);
      return { container, item, rows };
    };
    // 두메찬식품은 다른 제품 세 가지가 회수됐어요. 이 알의 회수로 읽히면 안 돼요.
    const recalled = await facts("모도리온 오메가3");
    expect(recalled.rows.get(TRAY_COPY.pill.facts.filer)).toBe("두메찬식품");
    expect(recalled.rows.get(TRAY_COPY.pill.facts.records)).toBe("다른 제품 회수 3건");
    // 신고한 회사가 정말 나오는 화면에만 길을 걸어요.
    expect(recalled.item.companyHref).toMatch(/^\/brand\//);
    expect(recalled.container.querySelector(`a[href="${recalled.item.companyHref}"]`)!.textContent).toBe(TRAY_COPY.pill.company);
    const mini = await facts("두루밍 식물성 오메가3 미니");
    expect(mini.rows.get(TRAY_COPY.pill.facts.records)).toBe("찾은 기록 없음");
    expect(mini.container.querySelector('.bl-foot a[href="/pills/omega3"]')!.textContent).toBe("오메가3 알 모두 보기");
    // 같은 종류가 하나뿐이면 종류의 쟁반이 없어서, 쟁반으로 가요.
    const alone = await facts("두루밍 데일리 비타민C");
    expect(alone.container.querySelector('.bl-foot a[href="/pills"]')!.textContent).toBe(TRAY_COPY.pill.moreAll);
    // AI가 브랜드만 말한 제품은 그렇다고 적어요.
    expect(mini.container.querySelector("[data-link]")!.textContent).toBe(TRAY_COPY.list.link.brand);
    const ask = html(await Ask({ params: Promise.resolve({ pills: pillsCode([recalled.item]) }) }));
    expect(ask.textContent).toContain("모도리온 오메가3");
    expect(ask.textContent).not.toMatch(/회수|처분/);
    // 없는 번호는 404이고, 저장 공간을 읽지 못한 것을 없는 알이라고 하지 않아요.
    await expect(openPill("20990990000001")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    trays.view = { status: "error", tray: null };
    await expect(openPill(recalled.item.reportNo)).rejects.toThrow("tray unreadable");
    await expect(openKind("omega3")).rejects.toThrow("tray unreadable");
    trays.view = { status: "empty", tray: null };
    expect((await openPill(recalled.item.reportNo)).querySelector('[data-status="collecting"]')).not.toBeNull();
    stored.view = null;
  });

  it("알을 찾은 이름의 약통에만 이 알 대 보기로 가는 주소를 넘겨요. 쟁반을 읽지 못해도 첫 화면은 그대로예요", async () => {
    trays.view = { status: "ok", tray };
    const withPills = await show({ status: "ok", shelf });
    trays.view = null;
    const without = await show({ status: "ok", shelf });
    const names = (container: HTMLElement) => [...container.querySelectorAll(".bl-shelf__name")].map(({ textContent }) => textContent);
    expect(names(withPills)).toEqual(names(without));
    expect(without.querySelector('.bl-bar a[href^="/pill/"]')).toBeNull();
    const hrefs = pillHrefs(tray);
    const picked = withPills.querySelector(".bl-bar__name")!.textContent!;
    expect(withPills.querySelector('.bl-bar a[href^="/pill/"]')?.getAttribute("href")).toBe(hrefs.get(picked));
  });

  it("AI의 답을 센 결과와 센 자리를 원본 질문과 함께 적어요", async () => {
    const container = await showTray({ status: "ok", tray });
    expect(container.textContent).toContain("AI 답 5개 가운데 알 크기나 삼키기를 말한 답은 1개예요");
    expect(container.querySelector('a[href="/how#counted"]')).not.toBeNull();
    const how = html(await How());
    // 여러 휴대폰 폭으로 보는 화면은 만드는 사람과 심사하는 사람의 것이라, 쓰는 분이 가는 길에는 없어요.
    expect(how.querySelector('a[href="/phones"]')).toBeNull();
    expect(how.querySelector("#counted .bl-counted a")!.getAttribute("href")).toContain("/q/health-vitamins-best-omega3");
    expect(how.querySelector("#counted")!.textContent).toContain(TRAY_COPY.counted.more(0, 0));
    expect(how.querySelector("#fit .bl-card-fit")).not.toBeNull();
    expect(html(await Draw()).textContent).toContain(TRAY_COPY.missing.title(2));
    expect(how.querySelectorAll(".bl-table tbody tr")).toHaveLength(10);
    expect(how.textContent).toContain("20990000002001");
  });

  it("첫 화면에 답을 센 사실과 세는 법으로 가는 길이 있어요. 세지 않은 수는 적지 않아요", async () => {
    const open = async (view: TrayView) => {
      trays.view = view;
      return (await show({ status: "ok", shelf })).querySelector("#answers");
    };
    const copy = TRAY_COPY.answers;
    const facts = (await open({ status: "ok", tray }))!;
    // 지어낸 답 다섯 가운데 몇 mm인지 적은 답은 없어요.
    expect(facts.querySelector("h2")!.textContent).toBe("AI 답 5개 가운데 알이 몇 mm인지 적은 답은 0개예요");
    expect([...facts.querySelectorAll("dl > div")].map((row) => row.textContent)).toEqual([`${copy.rows.count}1개`, `${copy.rows.size}1개`, `${copy.rows.length}0개`, `${copy.rows.record}0개`]);
    // 하루에 몇 알인지는 저장된 신고에서 읽어요. 가벼운 쪽이 먼저예요.
    expect(facts.textContent).toContain("하루 오메가3 양이 같은 두 제품도 알 하나의 무게는 2배예요. 하나는 하루 두 알, 하나는 한 알이에요.");
    expect([...facts.querySelectorAll("a")].map((link) => link.getAttribute("href")).slice(0, 2)).toEqual(["/pills", "/how#counted"]);
    expect(facts.querySelector("time")!.getAttribute("datetime")).toBe(tray.weekStart);
    // 예전에 만든 파일에는 길이와 회수를 센 칸이 없어요.
    const questions = tray.questions.map((question) => ({ ...question, answers: question.answers.map(({ model, modelName, names, size, count }) => ({ model, modelName, names, size, count })) }));
    const old = (await open({ status: "ok", tray: { ...tray, questions } }))!;
    expect(old.querySelector("h2")!.textContent).toBe(TRAY_COPY.counted.title(1, 5));
    expect(old.querySelectorAll("dl > div")).toHaveLength(2);
    expect(await open({ status: "ok", tray: { ...tray, questions: [] } })).toBeNull();
    expect(await open({ status: "error", tray: null })).toBeNull();
    trays.view = null;
    stored.view = null;
  });

  it("종류마다 알이 하나뿐이거나 알이 하나뿐이어도 목록을 모두 보여 줘요", async () => {
    const kinds = ["초롱쿠 식물성 알티지 오메가3", "두루밍 데일리 비타민C", "느루핀 멀티비타민"];
    for (const count of [1, 2, 3]) {
      const filings = tray.names.flatMap((name) => name.filings).filter(({ name }) => kinds.slice(0, count).includes(name));
      const names = [...new Map(filings.map((filing) => [filing.reportNo, { ...tray.names[0], id: filing.reportNo, filings: [filing] }])).values()];
      const container = await showTray({ status: "ok", tray: { ...tray, names } });
      expect(container.querySelector("[data-status]"), `${count}개`).toBeNull();
      expect(container.querySelectorAll(".bl-spread li"), `${count}개`).toHaveLength(count);
      expect(container.querySelector("h1")!.textContent).toContain(TRAY_COPY.board.anyKind);
    }
  });

  it("자료가 없을 때, 읽지 못했을 때, 그릴 알이 없을 때를 나눠 적고 할 일을 하나 둬요", async () => {
    const states = [
      [{ status: "empty", tray: null }, "collecting"],
      [{ status: "error", tray: null }, "error"],
      [{ status: "ok", tray: { ...tray, names: [] } }, "empty"],
    ] as const;
    for (const [view, status] of states) {
      const container = await showTray(view as TrayView);
      expect(container.querySelector(`[data-status="${status}"] h1`)!.textContent).toBe(TRAY_STATUS_COPY[status].title);
      expect(container.querySelectorAll("main a")).toHaveLength(1);
    }
    expect((await showTray({ status: "stale", tray })).textContent).toContain(STATUS_COPY.stale.title);
  });
});

it("브랜드 화면에도 그 이름의 알을 실제 크기로 두고, 알이 없으면 칸을 두지 않아요", async () => {
  const name = "느루핀";
  trays.view = { status: "ok", tray: sampleTray() };
  const pills = (await openBrand(name)).querySelectorAll(".bl-name-pills > li");
  expect(pills.length).toBeGreaterThan(0);
  expect(pills[0].textContent).toMatch(/약 \d+mm.*신고번호 20990000/);
  trays.view = null;
  expect((await openBrand(name)).querySelector(".bl-name-pills")).toBeNull();
});

describe("약통 화면", () => {
  it("자료를 아직 만들지 않은 것과 읽지 못한 것을 다른 문장으로 알려요", async () => {
    expect((await show({ status: "empty", shelf: null })).textContent).toContain(STATUS_COPY.collecting.title);
    const container = await show({ status: "error", shelf: null });
    expect(container.textContent).toContain(STATUS_COPY.error.title);
    expect(container.textContent).not.toContain(STATUS_COPY.collecting.title);
    expect(container.querySelector('[data-source="genrank"]')).toBeNull();
  });

  it("지난 주의 자료면 그렇다고 알리고 자료는 그대로 보여 줘요", async () => {
    const container = await show({ status: "stale", shelf });
    expect(container.textContent).toContain(STATUS_COPY.stale.title);
    expect(container.textContent).toContain(HOME_COPY.moved.title);
  });

  it("통 그림이 실제 제품과 다르다는 말은 맨 아래에 한 번만 적어요", async () => {
    const container = await show({ status: "ok", shelf });
    expect(container.querySelector("main")!.lastElementChild!.textContent).toBe(HOME_COPY.bottleNote);
    expect(container.textContent!.split(HOME_COPY.bottleNote)).toHaveLength(2);
  });

  it("순위가 달라진 이름은 많이 달라진 것부터예요. 지난주 순위가 없으면 넣지 않아요", () => {
    const moved = movedEntries(shelf.entries, 3);
    expect(moved.map(({ name, previousRank, rank }) => [name, previousRank, rank])).toEqual([
      ["폴짝룬", 13, 18],
      ["초롱쿠 식물성 퓨어 알티지 오메가3", 9, 6],
      ["뭉게솔", 10, 13],
    ]);
    expect(movedEntries(shelf.entries, 99).some(({ name }) => name.startsWith("포슬담") || name === "오보록")).toBe(false);
  });
});

describe("선반을 화면 값으로", () => {
  type Found = { recalls?: Array<"name" | "other" | "unsure">; penalties?: number; complete?: boolean; waiting?: boolean };
  let made = 0;
  const nextId = () => String((made += 1));
  const maker = ({ recalls = [], penalties = 0, waiting = false, complete = !waiting }: Found) =>
    ({
      id: nextId(),
      name: `회사${made}`,
      confirmed: waiting ? null : {},
      recalls: { found: recalls.map((about) => ({ about, evidence: { recordId: nextId() } })), complete },
      penalties: { found: Array.from({ length: penalties }), complete },
    }) as unknown as ShelfMaker;

  it("한 회사라도 확인하지 못했으면 없음(0)이라고 하지 않아요", () => {
    expect(recordCounts([])).toMatchObject({ recallsChecked: false, penaltiesChecked: false });
    expect(recordCounts([maker({}), maker({})])).toMatchObject({ recallsChecked: true, penaltiesChecked: true });
    expect(recordCounts([maker({}), maker({ complete: false })])).toMatchObject({ recallsChecked: false, penaltiesChecked: false });
  });

  it("맞는 회사인지 확인하기 전인 곳은 따로 세고, 확인한 곳을 찾아본 결과를 가리지 않아요", () => {
    expect(recordCounts([maker({ waiting: true }), maker({})])).toMatchObject({ confirmed: 1, recallsChecked: true, penaltiesChecked: true });
    expect(recordCounts([maker({ waiting: true })])).toMatchObject({ confirmed: 0, recallsChecked: false, penaltiesChecked: false });
    const [waiting, done] = [maker({ waiting: true }), maker({})];
    expect(confirmedFirst([waiting, done])).toEqual([done, waiting]);
  });

  it("여러 회사의 기록은 몇 곳의 것인지 함께 세고, 이 이름의 회수와 섞지 않아요", () => {
    const counts = recordCounts([maker({ recalls: ["name", "unsure"] }), maker({ recalls: ["other", "other"], penalties: 3 }), maker({})]);
    // 이 이름의 제품인지 가릴 수 없는 회수가 섞였으면 다른 제품이라고 하지 않아요.
    expect(counts.otherProducts).toBe(false);
    expect(recordCounts([maker({ recalls: ["name"] }), maker({ recalls: ["other"] })]).otherProducts).toBe(true);
    expect(recordCounts([maker({ recalls: ["name"] })]).otherProducts).toBe(false);
    // 회사 이름이 그대로 순위에 오른 곳이면 어느 제품인지 알 수 없어요. 브랜드 화면도 그렇게 적어요.
    const sameName = { ...find("두메찬식품"), makers: [...find("두메찬식품").makers, maker({})] };
    expect(sameName.makers[0]).toMatchObject({ by: "company", recalls: { found: [{ about: "other" }, { about: "other" }, { about: "other" }] } });
    expect(toRanked(sameName).record).toBe("2곳 중 두메찬식품에 회수 3건");
    // 두 회사에 함께 이어진 회수는 순서와 상관없이, 한쪽에서 가릴 수 없으면 다른 제품이라고 하지 않아요.
    const [sure, unsure] = [maker({ recalls: ["other"] }), maker({ recalls: ["unsure"] })];
    const shared = { ...unsure, recalls: { ...unsure.recalls, found: [{ ...unsure.recalls.found[0], evidence: sure.recalls.found[0].evidence }] } };
    for (const makers of [[sure, shared], [shared, sure]]) expect(recordCounts(makers)).toMatchObject({ otherProducts: false, companyRecalls: { count: 1 } });
    expect(counts).toMatchObject({ nameRecalls: 1, companyRecalls: { count: 3, places: 2 }, penalties: { count: 3, places: 1 } });
    // 한 곳뿐이면 그 회사의 이름도 함께 넘겨요.
    const [first, second] = [{ ...maker({}), name: "앞회사" }, { ...maker({ recalls: ["other"], penalties: 2 }), name: "뒷회사" }];
    const named = recordCounts([first, second]);
    expect([named.companyRecalls, named.penalties]).toEqual([
      { count: 1, places: 1, only: "뒷회사" },
      { count: 2, places: 1, only: "뒷회사" },
    ]);
    // 두 곳이 받았으면 한 곳의 이름만 적지 않고, 이름이 같은 곳이 또 있으면 가릴 수 없어서 적지 않아요.
    const both = recordCounts([{ ...first, ...maker({ recalls: ["other"], penalties: 1 }), name: "앞회사" }, second]);
    expect([both.companyRecalls, both.penalties]).toEqual([
      { count: 2, places: 2 },
      { count: 3, places: 2 },
    ]);
    for (const name of ["뒷회사", "㈜뒷회사"]) {
      expect(recordCounts([{ ...first, name }, second]).companyRecalls, name).toEqual({ count: 1, places: 1 });
    }
  });

  it("다른 회사의 처분을 첫 회사 것처럼 적지 않아요", () => {
    // 느루핀은 두 회사가 신고했고, 회수는 뒤에 적힌 두메찬식품만 받았어요.
    expect(toRanked(find("느루핀"))).toMatchObject({ meta: "서릿골바이오 외 1곳", record: "2곳 중 두메찬식품에 다른 제품 회수 3건" });
    expect(toRanked(find("초롱쿠 식물성 퓨어 알티지 오메가3"))).toMatchObject({ meta: "서릿골바이오", record: "회사 처분 1건" });
    expect(toRanked(find("하늬붐")).meta).toBe("너울목헬스, 맞는 회사인지 확인 전");
    expect(toRanked(find("흐늘봄")).meta).toBe("회사를 가릴 수 없음");
  });

  it("같은 회사의 이름끼리 이어요", () => {
    expect(siblings(shelf, find("하늬붐")).map(({ name }) => name)).toEqual(["두루밍", "옴폭담", "꼬물꼬물 해바라기 창가 하루 한 알"]);
    expect(siblings(shelf, find("살핀달"))).toEqual([]);
    expect(toBottle(find("느루핀")).company).toEqual({ id: "20990000002", name: "서릿골바이오", others: 1 });
    expect(checkedSources({ ...shelf, checked: { ...shelf.checked, recalls: null } })).toHaveLength(2);
  });
});

describe("지켜보는 이름에 넘기는 값", () => {
  it("찾아보지 못한 이름과 끝까지 찾아보지 못한 이름을 다 찾아본 것과 나눠요", () => {
    const lookups = ["느루핀", "살핀달", "흐늘봄", "하늬붐", "찰방쿠"].map((name) => toWatch(find(name)).lookup);
    expect(lookups).toEqual(["all", "none", "unsure", "waiting", "part"]);
    const [first, ...others] = find("느루핀").makers;
    const change = (part: Partial<ShelfMaker>) => toWatch({ ...find("느루핀"), makers: [{ ...first, ...part }, ...others] }).lookup;
    expect(change({ confirmed: null })).toBe("part");
    expect(change({ recalls: { ...first.recalls, complete: false } })).toBe("part");
    expect(change({ penalties: { ...first.penalties, complete: false } })).toBe("part");
  });

  it("두 회사에 함께 이어진 회수는 한 번만 넣고, 이 이름의 제품인 쪽을 남겨요. 처분도 넣어요", () => {
    const entry = find("오보록");
    const [maker] = entry.makers;
    const other: ShelfMaker = { ...maker, id: "other", recalls: { ...maker.recalls, found: maker.recalls.found.map((recall) => ({ ...recall, about: "other" as const })) } };
    const records = toWatch({ ...entry, makers: [other, maker] }).records.filter(({ kind }) => kind === "recall");
    expect(records).toEqual(maker.recalls.found.map(({ evidence }) => ({ key: `recall:${evidence.recordId}`, kind: "recall", own: true, place: maker.id, placeName: null })));
    expect(toWatch(find("느루핀")).records.map(({ kind, own }) => [kind, own])).toContainEqual(["penalty", false]);
  });
});

describe("브랜드 화면", () => {
  it("이 제품의 회수와 같은 회사 다른 제품의 회수를 나눠 적어요", async () => {
    const own = await openBrand("오보록");
    expect(own.textContent).toContain(BRAND_COPY.recall.product);
    expect(own.textContent).not.toContain(BRAND_COPY.recall.company);
    const other = await openBrand("끄덕담");
    expect(other.textContent).toContain(BRAND_COPY.recall.company);
    expect(other.textContent).toContain(BRAND_COPY.recall.companyScope);
    expect(other.textContent).not.toContain(BRAND_COPY.recall.product);
  });

  it("찾아보고 없는 것과 확인하지 못한 것을 나눠 적어요", async () => {
    const none = await openBrand("두루밍");
    expect(none.textContent).toContain(BRAND_COPY.digest.none);
    expect(none.textContent).toContain(BRAND_COPY.clear.title);
    const unknown = await openBrand("찰방쿠");
    expect(unknown.textContent).toContain(BRAND_COPY.recall.unknown);
    expect(unknown.textContent).toContain(BRAND_COPY.penalty.unknown);
    expect(unknown.textContent).toContain(BRAND_COPY.digest.unknown);
    expect(unknown.textContent).not.toContain(BRAND_COPY.clear.title);
    const noMaker = await openBrand("살핀달");
    expect(noMaker.textContent).toContain(BRAND_COPY.makers.none);
    expect(noMaker.textContent).toContain(BRAND_COPY.makers.next.title);
    for (const container of [none, noMaker]) expect(container.textContent).toContain(BRAND_COPY.lookup.title);
    expect(noMaker.textContent).not.toContain(BRAND_COPY.digest.none);
  });

  it("통에 센 기록은 회사가 많아 접어 둔 것까지 모두 화면에 있어요", async () => {
    const entry: ShelfEntry = find("옴폭담");
    const container = await openBrand("옴폭담");
    for (const { name, recalls, penalties } of entry.makers) {
      expect(container.textContent).toContain(name);
      for (const recall of recalls.found) expect(container.textContent).toContain(recall.productName);
      for (const penalty of penalties.found) expect(container.textContent).toContain(penalty.violation);
    }
  });

  it("회사 이름으로 이은 것이면, 그 회사의 회수를 이 이름의 것이라고 하지 않아요", async () => {
    const container = await openBrand("두메찬식품");
    expect(container.textContent).toContain(BRAND_COPY.recall.maker);
    expect(container.textContent).toContain(BRAND_COPY.recall.makerScope);
    expect(container.textContent).not.toContain(BRAND_COPY.recall.product);
    expect(container.textContent).not.toContain(BRAND_COPY.recall.companyScope);
    expect(container.textContent).toContain(BRAND_COPY.makers.howSameName("두메찬식품"));
  });

  it("회사를 가릴 수 없으면 까닭을 적고, 찾지 못했다고 하지 않아요", async () => {
    const container = await openBrand("흐늘봄");
    expect(container.textContent).toContain(BRAND_COPY.makers.unsureBody.similar);
    expect(container.textContent).not.toContain(BRAND_COPY.makers.none);
  });

  it("맞는 회사인지 확인했으면 누가 언제 했는지와 근거를, 확인하기 전이면 기록을 붙이지 않았다고 적어요", async () => {
    const { ai } = BRAND_COPY.makers.checkedBy;
    const done = await openBrand("끄덕담");
    expect(done.textContent).toContain(ai("2026년 12월 21일"));
    expect(done.textContent).toContain(BRAND_COPY.makers.filed(find("끄덕담").makers[0].confirmed!.product!));
    expect(done.textContent).not.toContain(BRAND_COPY.digest.waiting);

    const waiting = await openBrand("하늬붐");
    expect(waiting.textContent).toContain(BRAND_COPY.digest.waiting);
    for (const text of [ai("2026년 12월 21일"), BRAND_COPY.clear.title, BRAND_COPY.digest.none, BRAND_COPY.recall.unknown]) {
      expect(waiting.textContent).not.toContain(text);
    }
    const entry = find("옴폭담");
    const makers = entry.makers.map((maker) => ({ ...maker, confirmed: null }));
    const folded = await openBrand("옴폭담", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? { ...entry, makers } : item)) });
    expect(folded.textContent).toContain(BRAND_COPY.makers.moreWaiting);
    expect(folded.textContent).not.toContain(BRAND_COPY.makers.morePartial);
  });

  it("확인하기 전이어도, 회사 이름으로 이은 곳의 제품 수를 이 이름의 제품 수라고 하지 않아요", async () => {
    const entry = find("두메찬식품");
    const [maker] = entry.makers;
    const { waiting } = BRAND_COPY.makers;
    expect(maker.by).toBe("company");
    const changed = { ...entry, makers: [{ ...maker, confirmed: null }] };
    const container = await openBrand("두메찬식품", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? changed : item)) });
    expect(container.textContent).toContain(waiting.company(shelf.topicName, maker.productCount));
    expect(container.textContent).not.toContain(waiting.product(shelf.topicName, maker.productCount));
    expect((await openBrand("하늬붐")).textContent).toContain(waiting.product(shelf.topicName, 1));
  });

  it("접어 둔 회사도 기록이 없는지, 끝까지 확인하지 못했는지 적어요", async () => {
    const [, folded] = splitMakers(find("옴폭담").makers);
    const container = await openBrand("옴폭담");
    expect(folded.some(({ recalls, penalties }) => !recalls.complete || !penalties.complete)).toBe(true);
    expect(container.textContent).toContain(BRAND_COPY.makers.morePartial);
    // 기록이 없어 접어 둔 곳도 어느 신고를 보고 확인했는지 적어요.
    for (const { confirmed } of folded) expect(container.textContent).toContain(BRAND_COPY.makers.filed(confirmed!.product!));
  });

  it("찾은 기록이 있는 회사는 접지 않고, 확인한 곳이 있으면 확인하기 전인 곳은 접어요", () => {
    const [first] = find("옴폭담").makers;
    const blank: ShelfMaker = { ...first, confirmed: null, recalls: { found: [], complete: true }, penalties: { found: [], complete: true } };
    const done = { ...blank, confirmed: first.confirmed };
    const recalled = { ...done, recalls: find("오보록").makers[0].recalls };
    expect(splitMakers([done, done, done, done, recalled])).toEqual([[done, done, done, recalled], [done]]);
    expect(splitMakers([done, blank, blank])).toEqual([[done], [blank, blank]]);
    expect(splitMakers([blank, blank, blank, blank])).toEqual([[blank, blank, blank], [blank]]);
  });

  it("통 바로 아래에 찾은 기록을 먼저 적고, 누르면 그 기록이 있는 칸으로 내려가요", async () => {
    for (const { name } of shelf.entries.filter((entry) => entry.kind === "name")) {
      const container = await openBrand(name);
      const steps = [...container.querySelectorAll(".bl-route__step")];
      expect(steps[0].querySelector(".bl-digest__title"), name).not.toBeNull();
      for (const link of container.querySelectorAll(".bl-digest a")) {
        const target = container.querySelector(`[id="${link.getAttribute("href")!.slice(1)}"]`);
        expect(steps.includes(target!), name).toBe(true);
        expect(target?.closest("details"), name).toBeNull();
      }
    }
    const digest = (await openBrand("오보록")).querySelector(".bl-route__step")!;
    expect(digest.querySelector("h2")?.textContent).toBe(`${BRAND_COPY.digest.ownProduct} ${BRAND_COPY.digest.found(BRAND_COPY.digest.recalls(1))}`);
    // 어느 회사의 무엇이 왜 회수됐는지까지 요약에 있어요.
    const [maker] = find("오보록").makers;
    const [recall] = maker.recalls.found;
    for (const text of [maker.name, recall.productName, recall.reason, recall.grade]) expect(digest.textContent).toContain(text);
    expect(digest.textContent).toContain(BRAND_COPY.digest.scope.name);
  });

  it("이름이 같은 다른 업소가 있으면 요약에서 한 회사로 세지 않아요", async () => {
    const entry = find("느루핀");
    const recalled = entry.makers.find(({ recalls }) => recalls.found.length > 0)!;
    // 띄어쓰기와 "(주)"만 다른 이름이에요.
    const twin: ShelfMaker = { ...recalled, id: "twin", name: `(주)${recalled.name.replace("식품", " 식품")}`, recalls: { found: [], complete: true } };
    const open = (makers: ShelfMaker[]) =>
      openBrand("느루핀", { ...shelf, entries: shelf.entries.map((item) => (item.id === entry.id ? { ...item, makers } : item)) });
    const who = async (makers: ShelfMaker[]) => (await open(makers)).querySelector(".bl-digest__who")!.textContent.trim();
    expect(await who([recalled])).toBe(recalled.name);
    expect(await who([recalled, twin])).toBe(BRAND_COPY.digest.oneOfSame(recalled.name, 2));
    expect(toRanked({ ...entry, makers: [recalled, twin] }).record).not.toContain(recalled.name);
    expect(toWatch({ ...entry, makers: [recalled, twin] }).records.map(({ placeName }) => placeName)).toEqual([null, null, null]);
    const found = recalled.recalls.found.map((recall) => ({ ...recall, evidence: { ...recall.evidence, recordId: `twin-${recall.evidence.recordId}` } }));
    expect(await who([recalled, { ...twin, name: recalled.name, recalls: { found, complete: true } }])).toBe(BRAND_COPY.digest.places(2));
  });

  it("몇 곳만 확인했으면 요약에 몇 곳에서 찾아봤는지 적어요", async () => {
    const entry = find("느루핀");
    const makers = [entry.makers[0], { ...entry.makers[1], confirmed: null, recalls: { found: [], complete: false }, penalties: { found: [], complete: false } }];
    const container = await openBrand("느루핀", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? { ...entry, makers } : item)) });
    expect(container.querySelector(".bl-route__step")?.textContent).toContain(BRAND_COPY.digest.partly(2, 1));
    const blank = { found: [], complete: true };
    const none = [{ ...makers[0], recalls: blank, penalties: blank }, { ...makers[1], confirmed: null }];
    const clean = await openBrand("느루핀", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? { ...entry, makers: none } : item)) });
    expect(clean.querySelector(".bl-digest__title")?.textContent).toBe(BRAND_COPY.digest.noneAt(1));
  });

  it("끝까지 확인하지 못한 곳이 있으면 요약에 모두 찾아봤다고 하지 않아요", async () => {
    const { digest } = BRAND_COPY;
    const text = async (name: string, makers?: readonly ShelfMaker[]) => {
      const entry = find(name);
      const from = makers ? { ...shelf, entries: shelf.entries.map((item) => (item === entry ? ({ ...entry, makers } as ShelfEntry) : item)) } : shelf;
      return (await openBrand(name, from)).querySelector(".bl-route__step")!.textContent!;
    };
    // 찾은 기록이 있고, 다섯 곳 중 한 곳만 끝까지 확인하지 못했어요.
    const some = await text("옴폭담");
    expect(some).toContain(`${digest.tried(5)} ${digest.someUnfinished(1)}`);
    expect(some).not.toContain(digest.all(5));
    // 찾은 기록이 없고, 한 곳뿐인 회사를 끝까지 확인하지 못했어요.
    const [blank] = find("찰방쿠").makers;
    const none = await text("찰방쿠");
    expect(none).toContain(`${digest.unknown}${digest.notNone} ${BRAND_COPY.unknownBody}`);
    expect(none).not.toContain(digest.one(blank.name));
    // 찾은 기록이 있지만, 한 곳뿐인 회사를 끝까지 확인하지 못했어요.
    const [maker] = find("오보록").makers;
    const partial = { ...maker, recalls: { ...maker.recalls, complete: false } };
    const found = await text("오보록", [partial]);
    expect(found).toContain(digest.unfinished);
    expect(found).not.toContain(digest.one(maker.name));
    // 몇 곳만 찾아봤고, 그곳도 끝까지 확인하지 못했어요.
    const waiting = { ...blank, confirmed: null };
    expect(await text("오보록", [partial, waiting])).toContain(`${digest.partly(2, 1)} ${digest.unfinished} ${digest.left(1)}`);
    // 모두 끝까지 확인했으면 빠진 기록 이야기를 하지 않아요.
    expect(await text("오보록")).not.toContain(digest.unfinished);
  });

  it("이 이름의 제품이 회수된 기록은 회사 차례와 상관없이 요약의 맨 앞에 있어요", async () => {
    const entry = find("옴폭담");
    const [recalled] = find("두메찬식품").makers;
    const [own] = find("오보록").makers;
    const [first, second, third] = recalled.recalls.found;
    const others = { ...recalled, by: "product" as const };
    const makers = [
      { ...others, id: "1", name: "앞회사", recalls: { found: [first, second], complete: true } },
      { ...others, id: "2", name: "가운데회사", recalls: { found: [third], complete: true } },
      { ...own, id: "3", name: "끝회사" },
    ];
    const container = await openBrand("옴폭담", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? { ...entry, makers } : item)) });
    const links = [...container.querySelectorAll(".bl-digest a")];
    expect(links).toHaveLength(3);
    expect(links[0].textContent).toContain("끝회사");
    expect(links[0].textContent).toContain(BRAND_COPY.digest.scope.name);
    expect(container.querySelector(".bl-route__step")?.textContent).toContain(BRAND_COPY.digest.rest(1));
  });

  it("두 회사에 함께 이어진 회수는 요약에서 한 번만 세고, 칸의 id가 겹치지 않아요", async () => {
    const entry = find("오보록");
    const [maker] = entry.makers;
    const [recall] = maker.recalls.found;
    const other = { ...maker, id: "1", name: "앞회사", recalls: { found: [{ ...recall, about: "other" as const }], complete: true } };
    const changed = { ...entry, makers: [other, maker] };
    const container = await openBrand("오보록", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? changed : item)) });
    expect(container.querySelector(".bl-digest__title")?.textContent).toBe(`${BRAND_COPY.digest.ownProduct} ${BRAND_COPY.digest.found(BRAND_COPY.digest.recalls(1))}`);
    const ids = [...container.querySelectorAll(".bl-route__step[id]")].map(({ id }) => id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(recordCounts(changed.makers)).toMatchObject({ nameRecalls: 1, companyRecalls: { count: 0, places: 0 } });
  });

  it("같은 회사의 회수여도 이 이름의 제품인지 모르면 그렇게 적고, 자료가 모자라면 더 있을 수 있다고 적어요", async () => {
    const entry = find("오보록");
    const [maker] = entry.makers;
    const [record] = maker.recalls.found;
    const changed = { ...entry, makers: [{ ...maker, recalls: { found: [{ ...record, about: "unsure" as const }], complete: false } }] };
    const container = await openBrand("오보록", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? changed : item)) });
    expect(container.textContent).toContain(BRAND_COPY.recall.unsureScope);
    expect(container.textContent).not.toContain(BRAND_COPY.recall.product);
    expect(container.textContent).toContain(BRAND_COPY.partial);
  });

  it("신고된 기능, 원료, 주의할 점은 그 제품의 이름을 눌러 펼쳐요. 신고된 내용이 없으면 이름만 적어요", async () => {
    const entry = find("오보록");
    const [maker] = entry.makers;
    const [product] = maker.products;
    const container = await openBrand("오보록");
    const facts = container.querySelector(".bl-product")!;
    expect(facts.querySelector("summary")?.textContent).toContain(product.name);
    expect([...facts.querySelectorAll("dt")].map((item) => item.textContent)).toEqual([
      BRAND_COPY.makers.intake,
      BRAND_COPY.makers.amountsPer(product.amounts![0].per!),
      BRAND_COPY.makers.functions,
      BRAND_COPY.makers.ingredients,
      BRAND_COPY.makers.caution,
    ]);
    expect([...facts.querySelectorAll("dd")].map((item) => item.textContent)).toEqual([
      product.intake,
      product.amounts!.map(({ name, amount }) => `${name} ${amount}`).join("") + BRAND_COPY.makers.standards + product.standards,
      product.functions,
      product.ingredients,
      product.caution,
    ]);

    const bare = { ...product, functions: null, ingredients: null, caution: null, intake: null, amounts: null };
    const changed = { ...entry, makers: [{ ...maker, products: [bare] as const }] };
    const plain = await openBrand("오보록", { ...shelf, entries: shelf.entries.map((item) => (item === entry ? changed : item)) });
    expect(plain.querySelector(".bl-product")).toBeNull();
    expect(plain.querySelector(".bl-products")?.textContent).toContain(product.name);
    expect(plain.textContent).not.toContain(BRAND_COPY.makers.factsHint);
  });

  it("함량이 있으면 가장 최근 제품만 펼쳐 두고, 무게가 다르거나 함량을 찾지 못한 것도 그대로 적어요", async () => {
    const entry = find("오보록");
    const [maker] = entry.makers;
    const [product] = maker.products;
    const { makers: copy } = BRAND_COPY;
    const withProducts = (products: ShelfProduct[]) => ({
      ...shelf,
      entries: shelf.entries.map((item) =>
        item === entry ? { ...entry, makers: [{ ...maker, productCount: products.length, products: products as [ShelfProduct] }] } : item,
      ),
    });
    const mixed = { ...product, amounts: [{ name: "비타민C", amount: "100 mg", per: "1200 mg" }, { name: "아연", amount: "표시량의 80 ~ 150%", per: null }] };
    const none = { ...product, amounts: [], standards: "1) 성상: 정제\n2) 대장균군: 음성", evidence: { ...product.evidence, recordId: "none" } };
    // 기준규격 칸만 비어 있는 신고. 목록 제목이 함량을 약속하니, 없으면 없다고 적어요.
    const blank = { ...none, amounts: null, standards: null, evidence: { ...product.evidence, recordId: "blank" } };
    const container = await openBrand("오보록", withProducts([mixed, none, blank]));
    const items = [...container.querySelectorAll<HTMLDetailsElement>(".bl-product")];
    expect(items.map((item) => item.open)).toEqual([true, false, false]);
    expect(items[0].closest("ul")!.closest("details")!.querySelector("summary")!.textContent).toBe(copy.productsWithAmounts(3));
    expect([...items[0].querySelectorAll(".bl-amounts b")].map((item) => item.textContent)).toEqual(["100 mg / 1200 mg", "표시량의 80 ~ 150%"]);
    for (const item of items.slice(1)) expect(item.textContent).toContain(copy.noAmounts);
    expect(container.textContent).not.toContain(copy.repeatedAmounts);
    // 같은 성분이 다른 양으로 두 번 나오면 왜 그럴 수 있는지 적어요.
    const twice = { ...mixed, amounts: ["1.4 mg", "4 mg"].map((amount) => ({ name: "비타민B6", amount, per: "1 g" })) };
    expect((await openBrand("오보록", withProducts([twice]))).textContent).toContain(copy.repeatedAmounts);
    // 옮기기 전의 신고한 글을 그대로 펼쳐 볼 수 있어요.
    expect(items[1].querySelector("details p")!.textContent).toBe(none.standards);
    expect(items[2].querySelector("details")).toBeNull();

    // 다시 받은 제품과 아직인 제품이 섞여 있어요. 아직인 제품에는 함량이 없다고 적지 않아요.
    const waiting = { ...product, intake: null, amounts: null, evidence: { ...product.evidence, recordId: "waiting" } };
    const half = await openBrand("오보록", withProducts([mixed, waiting]));
    const [ready, notYet] = half.querySelectorAll(".bl-product");
    expect(ready.textContent).toContain("100 mg / 1200 mg");
    for (const text of [copy.noAmounts, copy.amounts, copy.intake]) expect(notYet.textContent).not.toContain(text);

    // 두 칸을 받기 전의 자료면 접어 두고, 함량이 있다고 적지 않아요.
    const before = await openBrand("오보록", withProducts([{ ...product, intake: null, amounts: null }]));
    expect(before.querySelector<HTMLDetailsElement>(".bl-product")!.open).toBe(false);
    expect(before.textContent).toContain(copy.products(1));
    expect(before.textContent).not.toContain(copy.amountsHint);
  });

  it("인증 표시는 순위 목록에만 있고, 통과 브랜드 화면은 없어요", async () => {
    const container = await show({ status: "ok", shelf });
    const mark = shelf.entries.find((entry) => entry.kind === "mark")!;
    expect(container.querySelectorAll(".bl-shelf__cell")).toHaveLength(9);
    expect(container.querySelector(".bl-shelf")?.textContent).not.toContain(mark.name);
    const row = [...container.querySelectorAll(".bl-rank-list__item")].find((item) => item.textContent?.includes(mark.name));
    expect(row?.textContent).toContain(HOME_COPY.list.mark);
    expect(row?.querySelector("a")).toBeNull();
    await expect(Brand({ params: Promise.resolve({ key: mark.slug }) })).rejects.toThrow("404");
  });

  it("없는 이름은 404예요", async () => {
    stored.view = { status: "ok", shelf };
    await expect(Brand({ params: Promise.resolve({ key: "none" }) })).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
