// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  SCREEN_STATUSES,
  asWeekStart,
  type Fact,
  type ScreenState,
  type ScreenStatus as ScreenStatusName,
  type SourceUrl,
} from "@/lib/contracts";
import { CHANGE_COPY, SITE_COPY, SOURCE_COPY, STATUS_COPY } from "@/lib/copy";
import {
  ActionLink,
  FactSource,
  SiteHeader,
  LoadingState,
  PageIntro,
  RankedList,
  ScreenNotice,
  ScreenStatus,
  Section,
  SiteFooter,
  SourceAttribution,
  SourcedFigure,
  WeekChange,
  assertSourcePageUrl,
  describeWeekChange,
  orderEvidence,
  type SourceProps,
} from "./index";

afterEach(cleanup);

// 시험용 값. 실제 GenRank 이름이나 주소가 아니라 시험을 위해 지은 것이에요.
const week = asWeekStart("2026-12-20");
const lastWeek = asWeekStart("2026-12-13");
const url = "https://www.genrank.com/ko-kr/c/test-category" as SourceUrl;
const source: SourceProps = { weekStart: week, sourceUrl: url, kind: "category" };
const pick = <a href="/c">다른 것 고르기</a>;

describe("출처 표시 부품", () => {
  it("출처: GenRank.com, 측정 주, 원본 링크를 함께 그려요", () => {
    const { container } = render(<SourceAttribution {...source} />);
    expect(container.textContent).toContain("출처: GenRank.com");
    const time = container.querySelector("time");
    expect(time?.getAttribute("dateTime")).toBe("2026-12-20");
    expect(time?.textContent).toBe("2026년 12월 20일 주");
    expect(container.textContent?.replace(/\s+/g, " ")).toContain(
      `출처: GenRank.com 2026년 12월 20일 주 ${SOURCE_COPY.originalLink.category}`.replace(/\s+/g, " "),
    );
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toBe(url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.textContent).toContain(SOURCE_COPY.originalLink.category);
  });

  it("사이트 첫 화면 주소나 https가 아닌 주소는 거절해요", () => {
    expect(() => assertSourcePageUrl("https://www.genrank.com/")).toThrow();
    expect(() => assertSourcePageUrl("https://www.genrank.com/ko-kr/")).toThrow();
    expect(() => assertSourcePageUrl("http://www.genrank.com/ko-kr/c/a")).toThrow();
    expect(() => assertSourcePageUrl("")).toThrow();
    expect(() => assertSourcePageUrl("https://example.com/ko-kr/c/a")).toThrow();
    expect(() => assertSourcePageUrl("https://genrank.com.example.com/ko-kr/c/a")).toThrow();
    expect(() => assertSourcePageUrl("https://www.genrank.com/ko-kr/c/")).toThrow();
    expect(() => assertSourcePageUrl("https://www.genrank.com/ko-kr/c/%20")).toThrow();
    expect(() => assertSourcePageUrl("https://www.genrank.com/ko-kr//a")).toThrow();
    expect(() => assertSourcePageUrl(url)).not.toThrow();
    expect(() => assertSourcePageUrl("https://genrank.com/ko-kr/e/brand-a")).not.toThrow();
    expect(() =>
      render(<SourceAttribution weekStart={week} sourceUrl={"https://www.genrank.com/" as SourceUrl} />),
    ).toThrow();
  });

  it("외부 기록 주소는 https만 받아요", () => {
    const record = { source: "시험 자료", recordId: "r1", asOf: "2026-12-01" };
    expect(() =>
      render(<SourceAttribution {...source} external={[{ ...record, url: "http://example.org/r1" }]} />),
    ).toThrow();
    expect(() =>
      render(<SourceAttribution {...source} external={[{ ...record, url: "javascript:alert(1)" }]} />),
    ).toThrow();
  });

  it("측정 주나 원본 주소가 빠지면 타입 검사에서 걸려요", () => {
    // @ts-expect-error 원본 주소 없이 그릴 수 없어요.
    const noUrl = <SourceAttribution weekStart={week} />;
    // @ts-expect-error 측정 주 없이 그릴 수 없어요.
    const noWeek = <SourceAttribution sourceUrl={url} />;
    // @ts-expect-error 출처 없이 값 부품을 그릴 수 없어요.
    const noSource = <SourcedFigure label="값" value={3} />;
    // @ts-expect-error 출처 없이 순위 목록을 그릴 수 없어요.
    const noListSource = <RankedList label="목록" items={[]} emptyAction={pick} />;
    // @ts-expect-error 빈 결과에 다른 것을 고르는 링크 없이 그릴 수 없어요.
    const noPick = <RankedList label="목록" items={[]} source={source} />;
    const anyState = { status: "empty", weekStart: week } as ScreenState;
    // @ts-expect-error 빈 결과가 될 수 있는 상태는 링크 없이 그릴 수 없어요.
    const noPickStatus = <ScreenStatus state={anyState} />;
    const okWithoutPick = <ScreenStatus state={{ status: "ok", weekStart: week }} />;
    // @ts-expect-error 빈 결과 안내도 링크가 있어야 해요.
    const noPickNotice = <ScreenNotice status="empty" weekStart={week} />;
    expect([noUrl, noWeek, noSource, noListSource, noPick, noPickNotice, noPickStatus, okWithoutPick]).toHaveLength(8);
  });
});

describe("화면 상태 부품", () => {
  const states: Array<[ScreenStatusName, string]> = [
    ["empty", STATUS_COPY.empty.title],
    ["stale", STATUS_COPY.stale.title],
    ["error", STATUS_COPY.error.title],
    ["loading", STATUS_COPY.loading.title],
  ];

  it("약속의 다섯 상태를 모두 다뤄요", () => {
    expect([...SCREEN_STATUSES].sort()).toEqual(["empty", "error", "loading", "ok", "stale"]);
  });

  it("ok는 내용만 그려요", () => {
    const { container } = render(
      <ScreenStatus state={{ status: "ok", weekStart: week }}>
        <p>내용</p>
      </ScreenStatus>,
    );
    expect(container.textContent).toBe("내용");
    expect(container.querySelector("[role=status]")).toBeNull();
  });

  it.each(states)("%s는 알림을 그려요", (status, title) => {
    render(
      <ScreenStatus state={{ status, weekStart: week }} emptyAction={pick}>
        <p>내용</p>
      </ScreenStatus>,
    );
    const notice = screen.getByRole("status");
    expect(notice.getAttribute("data-status")).toBe(status);
    expect(notice.textContent).toContain(title);
  });

  it("stale은 측정 주를 적고 지난 내용도 함께 보여 줘요", () => {
    const { container } = render(
      <ScreenStatus state={{ status: "stale", weekStart: lastWeek }} emptyAction={pick}>
        <p>지난 내용</p>
      </ScreenStatus>,
    );
    expect(container.textContent).toContain("2026년 12월 13일 주");
    expect(container.textContent).toContain("지난 내용");
  });

  it("empty와 error는 내용을 그리지 않아요", () => {
    for (const status of ["empty", "error"] as const) {
      const { container } = render(
        <ScreenStatus state={{ status, weekStart: week }} emptyAction={pick}>
          <p>숨길 내용</p>
        </ScreenStatus>,
      );
      expect(container.textContent).not.toContain("숨길 내용");
      cleanup();
    }
  });

  it("측정 주가 없는 stale은 보여 줄 것이 없으니 오류로 알려요", () => {
    render(
      <ScreenStatus state={{ status: "stale", weekStart: null }} emptyAction={pick}>
        <p>내용</p>
      </ScreenStatus>,
    );
    expect(screen.getByRole("status").getAttribute("data-status")).toBe("error");
  });

  it("빈 결과 안내 아래에 이어 할 일을 둘 수 있어요", () => {
    render(<ScreenStatus state={{ status: "empty", weekStart: week }} emptyAction={<a href="/c">다른 것</a>} />);
    expect(within(screen.getByRole("status")).getByRole("link").getAttribute("href")).toBe("/c");
  });

  it("기다리는 칸은 aria-busy를 달아요", () => {
    render(<LoadingState />);
    expect(screen.getByRole("status").getAttribute("aria-busy")).toBe("true");
  });
});

describe("지난주 대비", () => {
  it("순위는 숫자가 작아지면 올라간 거예요", () => {
    expect(describeWeekChange({ kind: "rank", current: 2, previous: 5 })).toEqual({
      direction: "up",
      text: CHANGE_COPY.rankMove(5, 2),
    });
    expect(describeWeekChange({ kind: "rank", current: 7, previous: 5 }).direction).toBe("down");
    expect(describeWeekChange({ kind: "rank", current: 5, previous: 5 }).direction).toBe("same");
    expect(describeWeekChange({ kind: "rank", current: 5, previous: null }).text).toBe(CHANGE_COPY.noPreviousRank);
  });

  it("값은 차이와 단위를 적어요", () => {
    expect(describeWeekChange({ kind: "value", current: 12.5, previous: 10, unit: "%" }).text).toBe(
      CHANGE_COPY.valueUp("2.5%"),
    );
    expect(describeWeekChange({ kind: "value", current: 1000, previous: 3000 }).text).toBe(
      CHANGE_COPY.valueDown("2,000"),
    );
  });

  it("화살표 글자와 숫자로 알리고, 화살표는 화면 읽기 도구에 들리지 않아요", () => {
    const { container } = render(<WeekChange kind="rank" current={1} previous={4} />);
    expect(container.textContent).toBe(`${CHANGE_COPY.label}▲${CHANGE_COPY.rankMove(4, 1)}`);
    expect(container.querySelector(".bl-change__arrow")?.getAttribute("aria-hidden")).toBe("true");
    cleanup();
    const down = render(<WeekChange kind="rank" current={6} previous={4} />);
    expect(down.container.textContent).toContain("▼");
    cleanup();
    const none = render(<WeekChange kind="rank" current={6} previous={null} />);
    expect(none.container.querySelector(".bl-change__arrow")).toBeNull();
  });
});

describe("데이터 부품", () => {
  it("값 부품은 값, 지난주 대비, 자체 집계, 출처를 그려요", () => {
    const { container } = render(
      <SourcedFigure label="언급 횟수" value={1234} unit="회" change={{ kind: "value", previous: 1000 }} derived source={source} />,
    );
    expect(container.textContent).toContain("1,234");
    expect(container.textContent).toContain(CHANGE_COPY.valueUp("234회"));
    expect(container.textContent).toContain(SOURCE_COPY.derived);
    expect(container.querySelector("[data-source-link]")?.getAttribute("href")).toBe(url);
  });

  it("순위 목록은 줄마다 순위와 이름, 끝에 출처를 그려요", () => {
    render(
      <RankedList
        label="시험 목록"
        source={source}
        emptyAction={pick}
        items={[
          { id: "a", rank: 1, name: "가 브랜드", previousRank: 2, href: "/b/a", value: "41%" },
          { id: "b", rank: 2, name: "나 브랜드", previousRank: null },
        ]}
      />,
    );
    const list = screen.getByRole("list", { name: "시험 목록" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("1위");
    expect(rows[0].textContent).toContain(CHANGE_COPY.rankMove(2, 1));
    expect(rows[1].textContent).toContain(CHANGE_COPY.noPreviousRank);
    expect(screen.getByText("가 브랜드").getAttribute("href")).toBe("/b/a");
    expect(rows[0].querySelector(".bl-row__value")?.textContent).toBe("41%");
    expect(document.querySelectorAll("[data-source-link]")).toHaveLength(1);
  });

  it("빈 순위 목록은 빈 칸 대신 빈 결과 알림을 그려요", () => {
    render(<RankedList label="빈 목록" source={source} items={[]} emptyAction={pick} />);
    expect(screen.queryByRole("list")).toBeNull();
    const notice = screen.getByRole("status");
    expect(notice.getAttribute("data-status")).toBe("empty");
    expect(within(notice).getByRole("link").getAttribute("href")).toBe("/c");
  });

  it("사실의 근거는 최근 측정 주를 앞에 두고 겹친 것을 빼요", () => {
    const evidence = (weekStart: typeof week, path: string) => ({
      weekStart,
      path,
      params: {},
      fetchedAt: "2026-12-21T00:05:00.000Z",
      sourceUrl: url,
    });
    const fact: Fact<number> = {
      value: 3,
      evidence: {
        genrank: [evidence(lastWeek, "/old"), evidence(week, "/new"), evidence(week, "/new-again")],
        external: [{ source: "시험 자료", recordId: "r1", asOf: "2026-12-01", url: "https://example.org/r1" }],
      },
      asOf: "2026-12-20",
      derived: true,
    };
    expect(orderEvidence(fact.evidence.genrank).map((e) => e.path)).toEqual(["/new", "/old"]);

    const { container } = render(<FactSource fact={fact} />);
    const visible = container.querySelector(".bl-list > .bl-source time");
    expect(visible?.getAttribute("dateTime")).toBe("2026-12-20");
    expect(container.querySelector("details summary")?.textContent).toBe(SOURCE_COPY.moreEvidence);
    expect(container.textContent).toContain("12월 21일 09:05");
    const external = container.querySelector(".bl-list > .bl-source [data-external-link]");
    expect(external?.textContent).toContain(SOURCE_COPY.external("시험 자료", "2026-12-01"));
    expect(external?.getAttribute("href")).toBe("https://example.org/r1");
    expect(container.textContent).toContain(SOURCE_COPY.derived);
  });
});

describe("틀 부품", () => {
  it("바닥글은 모든 화면에 출처 표기를 둬요", () => {
    const { container } = render(<SiteFooter />);
    expect(container.textContent).toContain("출처: GenRank.com");
    expect(container.textContent).toContain(SITE_COPY.footer.rankMeaning);
  });

  it("첫 화면 머리는 제목과 한 줄 소개를 그려요", () => {
    render(<PageIntro title="제목" lead="한 줄 소개" />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("제목");
    expect(document.querySelector("[data-lead]")?.textContent).toBe("한 줄 소개");
  });

  it("머리는 사이트 이름으로 첫 화면에 가요", () => {
    render(<SiteHeader />);
    const home = screen.getByRole("link", { name: SITE_COPY.homeLinkLabel });
    expect(home.getAttribute("href")).toBe("/");
    expect(home.textContent).toBe(SITE_COPY.name);
  });

  it("다음 할 일 링크", () => {
    render(<ActionLink href="/next">이어 하기</ActionLink>);
    expect(screen.getByRole("link", { name: "이어 하기" }).getAttribute("href")).toBe("/next");
  });

  it("구역 제목이 구역의 이름이 돼요", () => {
    render(
      <Section title="구역 제목">
        <p>본문</p>
      </Section>,
    );
    expect(screen.getByRole("region", { name: "구역 제목" })).toBeTruthy();
  });
});
