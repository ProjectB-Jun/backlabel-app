// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BRAND_COPY } from "@/lib/copy";
import { BrandHeading, Confirmed, NameForks, OfficialLookups, RecordDigest, RecordFacts, RecordSource, type NameLink } from "./index";
import { nameSize } from "./Record";

afterEach(cleanup);

// 시험용으로 지어낸 이름이에요.
const url = "https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=I0490";
const link = (name: string): NameLink => ({ id: name, name, href: `/brand/${name}` });

describe("브랜드 화면의 기록 부품", () => {
  it("이름이 길수록 글자를 한 단계씩 줄이고, 끝까지 안 들어가면 가장 작은 크기예요", () => {
    const size = (name: string) => nameSize(name, 328, ["brand", "lead", "figure"]);
    expect(size("끄덕담")).toBe("brand");
    expect(size("가나다라마바사아자")).toBe("lead");
    expect(size("꼬물꼬물 해바라기 창가 하루 한 알")).toBe("figure");
    render(<BrandHeading name="끄덕담" />);
    expect(screen.getByRole("heading", { level: 1 }).dataset.size).toBe("brand");
  });

  it("요약은 찾은 기록마다 아래의 그 자리로 가는 링크를 두고, 없으면 링크 목록을 두지 않아요", () => {
    const links = [{ target: "recall-1", title: "봄눈재팜", lines: ["2026년 11월 3일"] }];
    const { container, rerender } = render(<RecordDigest who="봄눈재팜" title="회수 1건을 찾았어요" links={links}>안내</RecordDigest>);
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("봄눈재팜 회수 1건을 찾았어요");
    expect(container.querySelector("a")?.getAttribute("href")).toBe("#recall-1");
    expect(container.querySelector("li")?.dataset.kind).toBe("record");
    rerender(<RecordDigest title="찾은 기록이 없어요" links={[]}>안내</RecordDigest>);
    expect(container.querySelector("a, ul")).toBeNull();
    expect(container.querySelector("li")?.dataset.kind).toBe("none");
  });

  it("이미 내려간 자리의 줄을 다시 눌러도 그 자리로 내려가요. 다른 창으로 여는 누르기는 브라우저에 맡겨요", () => {
    // 시험용 브라우저에는 이 기능이 없어요.
    const went = vi.fn();
    Element.prototype.scrollIntoView = went;
    // 신고번호에 한글이 섞여도 주소에서는 바뀐 글자로 적혀요.
    const target = "recall-가1";
    const { container } = render(
      <>
        <RecordDigest title="회수 1건을 찾았어요" links={[{ target, title: "봄눈재팜", lines: [] }]}>안내</RecordDigest>
        <p id={target}>기록</p>
      </>,
    );
    const line = container.querySelector("a")!;
    window.location.hash = target;
    expect([fireEvent.click(line), fireEvent.click(line)]).toEqual([false, false]);
    expect(went.mock.contexts).toEqual([document.getElementById(target), document.getElementById(target)]);
    fireEvent.click(line, { ctrlKey: true });
    expect(went).toHaveBeenCalledTimes(2);
    window.location.hash = "";
  });

  it("기록의 날짜는 다른 값처럼 이름과 함께 온전하게 적어요", () => {
    const { container } = render(<RecordFacts facts={[{ label: "등록한 날", text: "2026년 11월 3일" }]} />);
    expect(container.querySelector("dt")?.textContent).toBe("등록한 날");
    expect(container.querySelector("dd")?.textContent).toBe("2026년 11월 3일");
  });

  it("어느 신고를 보고 확인했는지 적고, 제품을 적지 않은 옛 자료면 확인한 날만 적어요", () => {
    const base = { by: "ai", checkedOn: "2026-12-22" } as const;
    const { container, rerender } = render(<Confirmed {...base} product="끄덕담 비타민D 1000" />);
    expect(container.textContent).toContain("신고 자료에 이 회사가 신고한 “끄덕담 비타민D 1000” 제품이 있어요. AI가 2026년 12월 22일에 확인했어요.");
    rerender(<Confirmed {...base} product={null} />);
    expect(container.textContent).toContain(BRAND_COPY.makers.confirmed.ai("2026년 12월 22일"));
  });

  it("외부 기록의 출처 줄은 GenRank.com 자료로 보이지 않고, 기록과 찾아본 자료의 날짜를 나눠 적어요", () => {
    const source = "식품안전나라 회수·판매중지 정보";
    const { container, rerender } = render(<RecordSource from={{ source, url, asOf: "2026-11-21", recordId: "1" }} />);
    expect(container.textContent).toContain(`출처: ${source}`);
    expect(container.textContent).toContain("2026년 11월 21일 기록");
    expect(container.textContent).not.toContain("GenRank");
    expect(container.querySelector('[data-source="genrank"]')).toBeNull();
    rerender(<RecordSource from={{ source, url, asOf: "2026-12-21" }} />);
    expect(container.textContent).toContain("2026년 12월 21일까지의 자료");
    expect(() => render(<RecordSource from={{ source, url: "http://example.com", asOf: "2026-12-21" }} />)).toThrow();
  });

  it("식약처 조회 화면은 새 탭으로 열고, 검색 결과가 아니라 조회 화면으로 가요", () => {
    render(<OfficialLookups />);
    const links = screen.getAllByRole("link") as HTMLAnchorElement[];
    expect(links.map((item) => new URL(item.href).hostname)).toEqual(["www.foodsafetykorea.go.kr", "www.foodsafetykorea.go.kr", "impfood.mfds.go.kr"]);
    for (const item of links) {
      expect(item.target).toBe("_blank");
      expect(item.href).not.toMatch(/search|getList/i);
    }
    cleanup();
    render(<OfficialLookups importedFirst />);
    expect(new URL((screen.getAllByRole("link")[0] as HTMLAnchorElement).href).hostname).toBe("impfood.mfds.go.kr");
  });

  it("같은 회사의 다른 이름은 셋까지 갈래로, 나머지는 접어서 모두 링크로 둬요", () => {
    const { container } = render(<NameForks names={[link("가"), link("나"), link("다"), link("라"), link("마")]} />);
    expect(container.querySelectorAll(".bl-forks__lines > g")).toHaveLength(3);
    expect(container.querySelectorAll(".bl-forks__names a")).toHaveLength(3);
    expect(container.querySelectorAll("a")).toHaveLength(5);
    expect(screen.getByText(BRAND_COPY.siblings.more(2)).tagName).toBe("SUMMARY");
  });
});
