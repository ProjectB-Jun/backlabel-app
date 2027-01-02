// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pillItems, sentPills } from "@/app/tray-view";
import { ASK_COPY, SITE_COPY, TRAY_COPY, TRAY_STATUS_COPY, aboutMm, aboutSize } from "@/lib/copy";
import { MAX_SENT, pillsCode, sizeOf } from "@/lib/pill";
import { sampleTray } from "@/tests/e2e/data/make-tray";
import { AnswerCard } from "./AnswerCard";
import { AskPills } from "./AskPills";
import { CardFit } from "./CardFit";
import { DragSpot } from "./DragSpot";
import { KindStrip } from "./KindStrip";
import { MyPill } from "./MyPill";
import { PickBar, PickedLink } from "./PickBar";
import { PillFit } from "./PillFit";
import { PillScene } from "./PillScene";
import { PillTray } from "./PillTray";
import { SendPills } from "./SendPills";
import { compare, isNoBigger } from "./compare";
import { SCALE_KEY, SCALE_SCRIPT } from "./scale";
import { MY_PILL, PICKED, SEEN, store } from "./stored";

const router = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/pills" }));

const tray = sampleTray();
const items = pillItems(tray);

beforeEach(() => {
  store(PICKED, null);
  store(MY_PILL, null);
  store(SEEN, null);
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  cleanup();
  window.location.hash = "";
  document.documentElement.removeAttribute("style");
});

describe("실제 크기", () => {
  /** 기기를 흉내 내어 문서 맨 앞의 글을 돌려요. */
  const run = (userAgent: string, width: number, ratio: number, saved: string | null = null) => {
    const root = { dataset: {} as Record<string, string>, style: { value: "", setProperty: (_: string, value: string) => (root.style.value = value) } };
    new Function("document", "navigator", "screen", "window", "localStorage", SCALE_SCRIPT)(
      { documentElement: root },
      { userAgent, maxTouchPoints: 5 },
      { width, height: width * 2 },
      { devicePixelRatio: ratio },
      { getItem: (key: string) => (key === SCALE_KEY ? saved : null) },
    );
    return root.style.value;
  };

  it("기기의 화면 폭과 배율로 1mm를 정하고, 카드로 맞춘 값이 있으면 그것을 써요", () => {
    expect(run("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)", 390, 3)).toBe("6.04px");
    expect(run("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0)", 375, 2)).toBe("6.42px");
    expect(run("Mozilla/5.0 (Linux; Android 16)", 360, 3)).toBe("5.5px");
    expect(run("Mozilla/5.0 (Linux; Android 16)", 400, 3)).toBe("5.9px");
    expect(run("Mozilla/5.0 (Windows NT 10.0)", 1920, 1)).toBe("6.04px");
    expect(run("Mozilla/5.0 (Linux; Android 16)", 360, 3, "5.62")).toBe("5.62px");
    // 읽을 수 없거나 터무니없는 값은 쓰지 않아요.
    expect(run("Mozilla/5.0 (Linux; Android 16)", 360, 3, "99")).toBe("5.5px");
  });

  it("막대를 움직이면 모든 그림의 배율이 바로 바뀌고 브라우저에 남아요", () => {
    const { container } = render(<CardFit />);
    fireEvent.change(container.querySelector("input")!, { target: { value: "5.6" } });
    expect(document.documentElement.style.getPropertyValue("--mm")).toBe("5.6px");
    expect(window.localStorage.getItem(SCALE_KEY)).toBe("5.6");
    expect(screen.getByRole("status").textContent).toBe(TRAY_COPY.scale.done);
    fireEvent.click(screen.getByText(TRAY_COPY.scale.reset));
    expect(window.localStorage.getItem(SCALE_KEY)).toBeNull();
  });
});

it("알을 끌면 옮겨지고, 화면을 내리는 손짓이면 제자리로 돌아와요", () => {
  vi.spyOn(Element.prototype, "setPointerCapture").mockImplementation(() => undefined);
  const { container } = render(<DragSpot>알</DragSpot>);
  const spot = container.querySelector<HTMLElement>(".bl-drag")!;
  fireEvent.pointerDown(spot, { clientX: 10, clientY: 10 });
  fireEvent.pointerMove(spot, { clientX: 30, clientY: 15 });
  fireEvent.pointerUp(spot);
  expect(spot.style.translate).toBe("20px 5px");
  fireEvent.pointerDown(spot, { clientX: 30, clientY: 15 });
  fireEvent.pointerMove(spot, { clientX: 31, clientY: 24 });
  fireEvent.pointerCancel(spot);
  expect(spot.style.translate).toBe("20px 5px");
  vi.restoreAllMocks();
});

describe("대 보기와 담기", () => {
  const COPY = TRAY_COPY.pill;
  const heavy = items.find(({ reportNo }) => reportNo === "20990000002001")!;

  it("짧아도 폭이 더 넓은 알은 지금 알만 하다고 세지 않아요", () => {
    // 1,500mg 동그란 알약은 18mm보다 짧지만 폭은 8.5mm보다 훨씬 넓어요.
    const wide = { ...items[0], ...sizeOf("tablet-round", 1500), form: "tablet-round" as const };
    const mine = { length: 18, width: 8.5 };
    expect(wide.length).toBeLessThan(mine.length);
    expect(isNoBigger(compare(wide, mine))).toBe(false);
    const { length, width } = compare(wide, mine);
    expect(TRAY_COPY.list.diff(length, width)).toMatch(/짧고, 폭은 약 \d+mm 더 넓어요$/);
    expect(isNoBigger(compare({ length: 19, width: 9 }, mine))).toBe(true);
    expect(isNoBigger(compare({ length: 20, width: 8 }, mine))).toBe(false);
  });

  const COINS = TRAY_COPY.mine.coins;
  const setMine = ({ length, width }: { length: number; width: number }) => store(MY_PILL, { length, width });

  it("맞추기 전에는 견주지 않고, 맞추면 점선을 겹치고 차이를 적어요. 다시 열어도 기억해요", () => {
    const { container, rerender } = render(<PillFit pill={heavy} />);
    const [compareLink, pick] = [screen.getByRole("link", { name: COPY.compare }), screen.getByRole("button", { name: COPY.pick })];
    expect(compareLink.getAttribute("href")).toBe("/my-pill");
    expect([compareLink.dataset.variant, pick.dataset.variant]).toEqual(["solid", "plain"]);
    expect(container.textContent).toContain(COPY.estimate(heavy.perDay));
    expect(screen.getByRole("status").textContent).toBe("");

    act(() => setMine(COINS[1]));
    const { length, width } = compare(heavy, COINS[1]);
    expect(screen.getByRole("status").textContent).toBe(COPY.versus(TRAY_COPY.list.diff(length, width)));
    expect(screen.getByRole("link", { name: COPY.again }).dataset.variant).toBe("plain");
    act(() => setMine(heavy));
    expect(screen.getByRole("status").textContent).toBe(COPY.same);
    rerender(<PillScene pill={heavy} />);
    expect(container.querySelectorAll(".bl-ghost")).toHaveLength(1);
  });

  it("담으면 맨 위와 아래의 수가 함께 늘고, 다섯 개를 채우면 더 담지 않아요", () => {
    const picks = items.slice(0, 6);
    render(<PickedLink />);
    render(<PickBar />);
    const counts = () => [screen.getByRole("link", { name: /^담은 알/ }).textContent, screen.queryByRole("status")?.textContent ?? null];
    expect(counts()).toEqual([SITE_COPY.picked(0), null]);
    for (const pill of picks) {
      const view = render(<PillFit pill={pill} />);
      const button = within(view.container).getByRole<HTMLButtonElement>("button");
      if (pill === picks[5]) {
        expect(button.disabled).toBe(true);
        expect(view.container.textContent).toContain(COPY.full(5));
      }
      fireEvent.click(button);
      expect(button.getAttribute("aria-pressed")).toBe(String(pill !== picks[5]));
      view.unmount();
    }
    expect(counts()).toEqual([SITE_COPY.picked(5), TRAY_COPY.bar.count(5)]);
    expect(screen.getByRole("link", { name: TRAY_COPY.bar.ask }).getAttribute("href")).toBe("/ask");
  });

  it("쟁반의 칸은 그 알의 화면으로 이어지고, 담은 알과 지금 드시는 알과 견준 말을 적어요", () => {
    const { container } = render(<PillTray items={items} />);
    const cells = () => [...container.querySelectorAll("li")];
    expect(cells().map((cell) => cell.querySelector("a")!.getAttribute("href"))).toEqual(items.map(({ reportNo }) => `/pill/${reportNo}`));
    for (const [at, item] of items.entries()) {
      expect(cells()[at].textContent).toContain(aboutMm(item.length));
      // 이름이 똑같은 신고가 아니면 칸에서도 그렇다고 적어요.
      expect(cells()[at].querySelector("[data-link]")?.textContent ?? null).toBe(item.link === "same" ? null : TRAY_COPY.list.link[item.link]);
    }
    expect(container.textContent).not.toMatch(/지금 알/);
    act(() => {
      setMine(COINS[1]);
      store(PICKED, [heavy.reportNo]);
    });
    for (const [at, item] of items.entries()) {
      expect(cells()[at].textContent).toContain(isNoBigger(compare(item, COINS[1])) ? TRAY_COPY.board.noBigger : TRAY_COPY.board.bigger);
      expect(cells()[at].querySelector("mark") !== null).toBe(item === heavy);
    }
  });

  it("맞추는 화면에서 다 맞추면 보던 알로 돌아가요. 주소로 바로 열었으면 쟁반으로 가요", () => {
    const view = render(<MyPill />);
    fireEvent.change(screen.getByLabelText(TRAY_COPY.mine.length), { target: { value: "20" } });
    fireEvent.click(screen.getByText(TRAY_COPY.mine.done));
    expect(router.push).toHaveBeenCalledWith("/pills");
    expect(router.back).not.toHaveBeenCalled();
    expect(JSON.parse(window.localStorage.getItem(MY_PILL.key)!)).toEqual({ length: 20, width: 8 });
    view.unmount();

    render(<PillFit pill={heavy} />);
    fireEvent.click(screen.getByRole("link", { name: COPY.again }));
    render(<MyPill />);
    router.push.mockClear();
    vi.useFakeTimers();
    fireEvent.click(screen.getByText(TRAY_COPY.mine.done));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(router.push).not.toHaveBeenCalled();
    // 앞 화면이 없어서 그대로면 단추가 멈춘 것처럼 보이지 않게 쟁반으로 가요.
    vi.runAllTimers();
    vi.useRealTimers();
    expect(router.push).toHaveBeenCalledWith("/pills");
  });

  it("알을 보다가 온 맞추는 화면에는 그 알이 점선 뒤에 깔리고, 점선을 움직일 때마다 차이를 적어요", () => {
    const MINE = TRAY_COPY.mine;
    // 주소로 바로 열었으면 견줄 알이 없어서, 점선만 있고 아무 알도 권하지 않아요.
    const direct = render(<MyPill />);
    expect(direct.container.querySelectorAll(".bl-tray .bl-px")).toHaveLength(0);
    expect(direct.container.querySelectorAll(".bl-tray .bl-ghost")).toHaveLength(1);
    expect(direct.container.querySelector(".bl-mine__seen")).toBeNull();
    expect(direct.container.textContent).toContain(MINE.body);
    direct.unmount();

    render(<PillFit pill={heavy} />);
    fireEvent.click(screen.getByRole("link", { name: COPY.compare }));
    cleanup();
    const { container } = render(<MyPill />);
    const status = () => container.querySelector(".bl-mine__seen [role=status]")!.textContent;
    expect(container.querySelectorAll(".bl-tray .bl-px")).toHaveLength(1);
    expect(container.querySelectorAll(".bl-tray .bl-ghost:not([data-filled])")).toHaveLength(1);
    expect(container.textContent).toContain(MINE.bodySeen);
    expect(container.querySelector(".bl-mine__seen")!.textContent).toContain(`${MINE.seen} ${heavy.name}, ${aboutSize(heavy.length, heavy.width)}`);
    // 처음 점선은 이 분의 알이 아니라서, 맞추기 전에는 차이를 적지 않아요.
    expect(status()).toBe(MINE.before);
    for (const value of [12, 20]) {
      fireEvent.change(screen.getByLabelText(MINE.length), { target: { value: String(value) } });
      const { length, width } = compare(heavy, { length: value, width: 8 });
      expect(status()).toBe(MINE.versus(TRAY_COPY.list.diff(length, width)));
      expect(screen.getByRole("img").getAttribute("aria-label")).toBe(MINE.sceneSeen(heavy.name, value, 8));
    }
    act(() => setMine(heavy));
    expect(status()).toBe(MINE.same);
    // 보던 알은 이 탭에만 적어 둬요. 읽을 수 없는 글이면 없는 것으로 봐요.
    expect(window.localStorage.getItem(SEEN.key)).toBeNull();
    expect(SEEN.parse(window.sessionStorage.getItem(SEEN.key)!)).toEqual({ code: pillsCode([heavy]), name: heavy.name });
    expect(SEEN.parse(JSON.stringify({ code: "x", name: "가" }))).toBeNull();
  });

  it("담은 알이 없으면 쟁반으로 가는 길을, 있으면 보낼 링크와 빼기를 보여 줘요. 링크에는 신고번호와 그림 값만 있어요", () => {
    render(<SendPills items={items} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(TRAY_STATUS_COPY.unpicked.title);
    expect(screen.getByRole("link", { name: TRAY_STATUS_COPY.tray }).getAttribute("href")).toBe("/pills");
    expect(TRAY_STATUS_COPY.unpicked.body).toContain(`${MAX_SENT}개까지`);

    // 이번 주 쟁반에서 빠진 알은 담은 것에서도 빼서, 맨 위의 수와 같아져요.
    act(() => void store(PICKED, [heavy.reportNo, "20990990000001", items[3].reportNo]));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(ASK_COPY.send.title(2));
    expect(JSON.parse(window.localStorage.getItem(PICKED.key)!)).toEqual([heavy.reportNo, items[3].reportNo]);
    const link = screen.getByText(ASK_COPY.send.preview).getAttribute("href")!;
    expect(link).toMatch(/^\/ask\/(2099\d{10}_\d+_\d+_[a-z]_[a-z]+-[lpd]c?\.?){2}$/);
    fireEvent.click(screen.getByRole("button", { name: ASK_COPY.send.removeLabel(heavy.name) }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(ASK_COPY.send.title(1));
  });
});

describe("종류를 고르는 줄", () => {
  const options = ["모두 50", "오메가3 12", "유산균 9", "그 밖 4"].map((text, at) => ({ href: `/pills/${at}`, text, chosen: at === 2 }));
  const sizes = { clientWidth: 300, scrollWidth: 900 };
  const scrollTo = vi.fn();
  const arrows = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>(".bl-kinds__go")].map((button) => button.dataset.way);

  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    Object.assign(Element.prototype, { scrollTo });
    for (const key of ["clientWidth", "scrollWidth"] as const) vi.spyOn(Element.prototype, key, "get").mockImplementation(() => sizes[key]);
    // 한 칸의 폭은 200px, 사이는 8px이에요.
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(function (this: HTMLElement) {
      return [...this.parentElement!.children].indexOf(this) * 208;
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("더 있는 쪽에만 화살표가 있고, 누르면 잘려 있던 종류가 통째로 보이게 밀어요. 모든 종류는 늘 링크로 있어요", () => {
    const { container } = render(<KindStrip label="종류" options={options} />);
    const row = container.querySelector(".bl-kinds__row")!;
    const at = (left: number) => {
      row.scrollLeft = left;
      fireEvent.scroll(row);
      return arrows(container);
    };
    expect(screen.getAllByRole("link").map((link) => [link.textContent, link.getAttribute("aria-current")])).toEqual(options.map(({ text, chosen }) => [text, chosen ? "page" : null]));
    // 열 때 고른 종류가 보이는 자리로 밀어요.
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 2 * 208 - 50, behavior: "instant" });
    expect(at(0)).toEqual(["after"]);
    fireEvent.click(container.querySelector('[data-way="after"]')!);
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 208 - 48 });
    expect(at(200)).toEqual(["before", "after"]);
    fireEvent.click(container.querySelector('[data-way="before"]')!);
    // 둘째 칸이 왼쪽 화살표에 잘려 있어서, 그 칸의 오른쪽 끝을 오른쪽 화살표 옆에 맞춰요.
    expect(scrollTo).toHaveBeenLastCalledWith({ left: 208 + 200 - 300 + 48 });
    expect(at(600)).toEqual(["before"]);
  });

  it("다 들어가면 화살표가 없어요", () => {
    sizes.scrollWidth = 300;
    expect(arrows(render(<KindStrip label="종류" options={options} />).container)).toEqual([]);
    sizes.scrollWidth = 900;
  });
});

describe("묻고 답하기", () => {
  const picked = items.filter(({ link }) => link === "same").slice(0, 2);
  const code = pillsCode(picked);
  const pills = sentPills(picked, tray);

  it("알마다 하나씩 묻고, 답은 링크의 # 뒤에만 담아 보내요", async () => {
    const share = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", Object.assign(Object.create(window.navigator), { share }));
    const { container } = render(<AskPills pills={pills} code={code} />);
    expect(container.textContent).toContain(ASK_COPY.ask.place(1, 2));
    fireEvent.click(screen.getByText(ASK_COPY.ask.yes));
    expect(container.textContent).toContain(picked[1].name);
    fireEvent.click(screen.getByText(ASK_COPY.ask.no));
    expect(screen.getByRole("heading").textContent).toBe(ASK_COPY.ask.done);
    expect(document.activeElement).toBe(screen.getByRole("heading"));
    await act(async () => fireEvent.click(screen.getByText(ASK_COPY.ask.sendAnswer)));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ url: `${window.location.origin}/answer/${code}#yn` }));
    vi.unstubAllGlobals();
    // 잘못 눌렀으면 앞의 알로 돌아가요.
    fireEvent.click(screen.getByText(ASK_COPY.ask.back));
    expect(container.textContent).toContain(ASK_COPY.ask.place(2, 2));
  });

  it("답이 담긴 링크를 열면 넘기겠다고 한 알만 약국 카드에 나와요", () => {
    window.location.hash = "#yn";
    const { container } = render(<AnswerCard pills={pills} code={code} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(ASK_COPY.answer.title(1));
    const cards = container.querySelectorAll(".bl-pharmacy article");
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain(picked[0].reportNo);
    expect(container.textContent).toContain(TRAY_COPY.care);
  });

  it("약국 카드에는 신고한 회사와 이 제품의 회수만 적어요", () => {
    window.location.hash = "#yn";
    const all = { own: 0, company: 2, otherProducts: true, penalties: 3, recallsChecked: true, penaltiesChecked: true };
    /** 회수 줄의 글과, 회수를 어디서 찾았는지 적었는지. */
    const recallsOf = (more: Partial<typeof all> | "unsearched" | "waiting" | "unknown") => {
      const records = typeof more === "string" ? more : { ...all, ...more };
      const { container, unmount } = render(<AnswerCard pills={pills.map((pill) => ({ ...pill, records }))} code={code} />);
      const facts = [...container.querySelectorAll(".bl-pharmacy dl > div")].map((row) => row.textContent!);
      const sourced = container.textContent!.includes(ASK_COPY.pharmacy.recallSource);
      unmount();
      expect(facts.join()).toContain(`${ASK_COPY.pharmacy.company}서릿골바이오`);
      expect(facts.join()).not.toMatch(/다른 제품|처분/);
      return [facts.find((fact) => fact.startsWith(ASK_COPY.pharmacy.recalls))?.slice(ASK_COPY.pharmacy.recalls.length), sourced];
    };
    expect(recallsOf({})).toEqual(["찾은 기록 없음", true]);
    expect(recallsOf({ own: 1, otherProducts: false })).toEqual(["회수 1건", true]);
    // 이 제품의 것인지 가릴 수 없는 회수가 있으면 줄을 빼요. 찾아본 결과가 없는 카드에는 어디서 찾았다고도 적지 않아요.
    expect(recallsOf({ otherProducts: false })).toEqual([undefined, false]);
    expect(recallsOf({ recallsChecked: false })).toEqual(["기록 확인 못 함", false]);
    expect(recallsOf("unsearched")).toEqual(["기록은 아직 찾아보기 전", false]);
    expect(recallsOf("waiting")).toEqual(["맞는 회사인지 확인 전", false]);
  });

  it("쟁반에 없는 알은 링크에 담긴 값이라고 적고, 신고에서 읽었다고 하지 않아요", () => {
    window.location.hash = "#yn";
    const { container } = render(<AnswerCard pills={sentPills(picked, null)} code={code} />);
    expect(container.textContent).toContain(ASK_COPY.pharmacy.fromLink);
    expect(container.textContent).not.toContain(ASK_COPY.pharmacy.source);
  });

  it("모두 크다고 하셨으면 그 알을 보여 주고 더 작은 알을 물어보라고 해요. 답이 없는 링크는 그렇다고 알려요", () => {
    window.location.hash = "#nn";
    const { container, unmount } = render(<AnswerCard pills={pills} code={code} />);
    expect(container.textContent).toContain(ASK_COPY.pharmacy.none);
    expect(container.querySelectorAll(".bl-pharmacy article")).toHaveLength(2);
    unmount();
    window.location.hash = "";
    render(<AnswerCard pills={pills} code={code} />);
    expect(screen.getByRole("heading").textContent).toBe(ASK_COPY.answer.waiting);
  });
});
