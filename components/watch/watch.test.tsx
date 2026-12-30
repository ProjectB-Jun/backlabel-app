// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WATCH_COPY } from "@/lib/copy";
import { WatchButton, WatchList, recordKey, type WatchItem, type WatchRecord } from "..";
import { describeNews } from "./news";
import { newRecords, parseSaved } from "./saved";

const KEY = "backlabel:v1:watch";
const saved = () => JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
const put = (value: unknown) => window.localStorage.setItem(KEY, JSON.stringify(value));
const { list } = WATCH_COPY;

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const make = (key: string, change: Partial<WatchRecord> = {}): WatchRecord => ({ key, kind: "recall", own: false, place: "1", placeName: "가온", ...change });
const recalls = [make(recordKey("recall", "1")), make(recordKey("recall", "2"))];
const penalty = make(recordKey("penalty", "1"), { kind: "penalty" });
const records = [...recalls, penalty];
const keys = records.map(({ key }) => key);
const item: WatchItem = {
  slug: "neurupin",
  name: "느루핀",
  href: "/brand/neurupin",
  rank: 3,
  previousRank: 5,
  records,
  companies: 1,
  lookup: "all",
};
const showList = (change: Partial<WatchItem> = {}) => render(<WatchList items={[{ ...item, ...change }]}><p>근거 줄</p></WatchList>).container;

describe("남긴 값", () => {
  it("읽을 수 없는 글과 모양이 다른 값은 버려요", () => {
    for (const raw of [null, "", "{", "[]", "3", "null", '"글"']) expect(parseSaved(raw)).toEqual({});
    expect(parseSaved(JSON.stringify({ good: ["recall:1"], empty: [], bad: 3, none: null, wrong: [1] }))).toEqual({ good: ["recall:1"], empty: [] });
  });

  it("아직 보지 않은 기록만 새 기록이고, 없어진 기록은 세지 않아요", () => {
    expect(newRecords(["recall:1", "penalty:9"], records)).toEqual([recalls[1], penalty]);
    expect(newRecords([...keys, "penalty:9"], records)).toEqual([]);
  });
});

describe("새로 찾은 기록의 글", () => {
  it("이 이름의 제품과 회사의 기록을 나누고, 회사가 여럿이면 몇 곳의 기록인지 적어요", () => {
    expect(describeNews([recalls[0], penalty], 1)).toBe("회사 회수 1건, 회사 처분 1건");
    expect(describeNews([make("a", { own: true }), ...records], 2)).toBe("이 이름 회수 1건, 가온에 회수 2건, 처분 1건");
    expect(describeNews([recalls[0], { ...penalty, place: "2" }], 3)).toBe("회사 2곳에 회수 1건, 처분 1건");
    expect(describeNews([make("a", { own: true })], 3)).toBe("이 이름 회수 1건");
    // 이름이 같은 곳이 또 있으면 이름만으로는 어느 곳인지 가릴 수 없어요.
    expect(describeNews([{ ...penalty, placeName: null }], 2)).toBe("회사 1곳에 처분 1건");
  });
});

describe("지켜보기 단추", () => {
  const button = () => screen.getByRole("button");
  const status = () => screen.getByRole("status").textContent;
  const show = (now = records) => render(<WatchButton slug="neurupin" records={now} companies={1} />);

  it("누르면 기록의 ID만 남기고, 다시 누르면 빼요. 다른 이름은 그대로 둬요", () => {
    put({ other: [] });
    const { container } = show();
    expect(button().textContent).toBe(WATCH_COPY.start);
    expect(container.textContent).toContain(WATCH_COPY.body);
    fireEvent.click(button());
    expect(button().textContent).toBe(WATCH_COPY.stop);
    expect(status()).toBe(WATCH_COPY.saved);
    expect(container.textContent).not.toContain(WATCH_COPY.body);
    expect(saved()).toEqual({ other: [], neurupin: keys });
    fireEvent.click(button());
    expect(button().textContent).toBe(WATCH_COPY.start);
    expect(saved()).toEqual({ other: [] });
  });

  it("지켜보는 이름의 화면을 바로 열어도 새로 찾은 기록을 알리고, 지금 기록까지 본 것으로 바꿔요", () => {
    put({ neurupin: ["recall:1", "penalty:9"] });
    show();
    expect(status()).toBe(WATCH_COPY.found("회사 회수 1건, 회사 처분 1건"));
    expect(new Set(saved().neurupin)).toEqual(new Set([...keys, "penalty:9"]));
    cleanup();
    show();
    expect(status()).toBe(WATCH_COPY.saved);
  });

  it("지켜보지 않는 이름은 화면을 열어도 남기지 않아요", () => {
    show();
    expect(saved()).toEqual({});
  });

  it("다른 탭이 고치면 단추가 따라가지만, 되받아 고치지는 않아요", () => {
    show();
    const write = vi.spyOn(Storage.prototype, "setItem");
    const fromOther = (value: unknown) => {
      put(value);
      write.mockClear();
      act(() => void window.dispatchEvent(new StorageEvent("storage")));
    };
    fromOther({ neurupin: ["recall:1", "recall:7"] });
    expect(button().textContent).toBe(WATCH_COPY.stop);
    expect(write).not.toHaveBeenCalled();
    fromOther({});
    expect(button().textContent).toBe(WATCH_COPY.start);
    expect(write).not.toHaveBeenCalled();
  });

  it("저장을 막아 둔 브라우저에서는 그렇다고 알려요", () => {
    for (const method of ["getItem", "setItem"] as const) {
      vi.spyOn(Storage.prototype, method).mockImplementation(() => {
        throw new Error("blocked");
      });
    }
    show();
    fireEvent.click(button());
    expect(button().textContent).toBe(WATCH_COPY.start);
    expect(status()).toBe(WATCH_COPY.failed);
  });

  it("스크립트가 돌기 전에는 누를 수 없어요", () => {
    expect(renderToString(<WatchButton slug="neurupin" records={[]} companies={0} />)).toContain("disabled");
  });
});

describe("첫 화면의 지켜보는 이름", () => {
  it("없으면 어떻게 쓰는지 알리고, 근거 줄을 붙이지 않아요", () => {
    expect(showList().textContent).toBe(list.empty);
  });

  it("지난번 본 뒤로 새로 찾은 기록과 지난주 대비 순위를 적어요", () => {
    put({ neurupin: ["recall:1"] });
    const text = showList().textContent;
    expect(text).toContain(WATCH_COPY.found("회사 회수 1건, 회사 처분 1건"));
    expect(text).toContain("5위에서 3위");
    expect(text).toContain("근거 줄");
    expect(screen.getByRole("link").getAttribute("href")).toBe("/brand/neurupin");
    cleanup();
    expect(showList({ lookup: "part" }).textContent).toContain(list.partly);
  });

  it("새 기록이 없는 것, 다 찾아보지 못한 것, 찾아보지 못한 것을 다른 말로 적어요", () => {
    put({ neurupin: keys });
    const texts = (["all", "part", "waiting", "none", "unsure"] as const).map((lookup) => {
      const text = showList({ lookup }).textContent;
      expect(text).toContain(list.quiet[lookup]);
      cleanup();
      return text;
    });
    expect(new Set(texts).size).toBe(5);
    for (const text of texts.slice(2)) expect(text).not.toContain("새로 찾은 기록이 없어요");
  });

  it("순위에서 사라진 이름은 몇 개인지 적고, 그것만 뺄 수 있어요", () => {
    put({ neurupin: keys, 사라짐: [] });
    expect(showList().textContent).toContain(list.gone(1));
    fireEvent.click(screen.getByRole("button", { name: list.drop }));
    expect(saved()).toEqual({ neurupin: keys });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
