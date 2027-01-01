import { describe, expect, it } from "vitest";
import { mentionsIn } from "./mentions";

// 문장은 모두 지어낸 것이에요.
describe("답에서 알의 크기와 하루 알 수를 말한 자리 찾기", () => {
  it.each([
    "캡슐 크기가 작아서 먹기 편해요.",
    "길이가 약 12mm예요.",
    "미니 캡슐이라 부담이 적어요.",
    "알이 커서 힘들 수 있어요.",
    "목 넘김이 부드러운 제품이에요.",
    "큰 알약을 못 드시면 다른 제품을 보세요.",
    "삼키기 어려우신 분께는 액상이 나아요.",
    "정제가 비교적 큰 편이에요.",
  ])("크기를 말함: %s", (text) => {
    expect(mentionsIn(text).size).not.toBeNull();
  });

  it.each([
    "EPA와 DHA 합이 600mg이고 순도가 높아요.",
    "규모가 큰 회사가 만들어요.",
    "가격 부담이 작은 편이에요.",
    "식물성 캡슐을 써요.",
    "정말 큰 차이는 없어요.",
    "작은 실천이 중요해요.",
  ])("크기를 말하지 않음: %s", (text) => {
    expect(mentionsIn(text).size).toBeNull();
  });

  it.each(["하루 2캡슐을 드세요.", "1일 1회, 1회 2정", "하루 한 알이면 돼요.", "1일 1~2정", "하루 1회 1캡슐", "한 알로 하루 양을 채워요."])("하루 알 수를 말함: %s", (text) => {
    expect(mentionsIn(text).count).not.toBeNull();
  });

  it.each(["하루 600mg을 드세요.", "하루 한 번 드세요.", "60캡슐이 들었어요.", "하루 1정보다 많이 드시지 마세요."])("하루 알 수를 말하지 않음: %s", (text) => {
    expect(mentionsIn(text).count).toBeNull();
  });

  it("찾은 자리를 앞뒤 글과 함께 짧게 옮기고, 주소와 꾸미는 표시는 빼요", () => {
    const text = `${"가".repeat(80)} **캡슐 크기**가 작아요 https://example.com/x ${"나".repeat(80)}`;
    const { size } = mentionsIn(text);
    expect(size).toContain("캡슐 크기");
    expect(size).not.toMatch(/[*]|https/);
    expect(size!.length).toBeLessThan(70);
  });
});
