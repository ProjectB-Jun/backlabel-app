// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SITE_COPY } from "@/lib/copy";

const at = { path: "/" };
vi.mock("next/navigation", () => ({ usePathname: () => at.path }));
const { SiteSwitch } = await import("./SiteSwitch");
const { PickedLink } = await import("./pill/PickBar");

afterEach(cleanup);

const { back, pills } = SITE_COPY.sides;
const show = (path: string) => {
  at.path = path;
  const { container } = render(<SiteSwitch />);
  return [...container.querySelectorAll("a")].map((link) => [link.textContent, link.getAttribute("href"), link.getAttribute("aria-current")]);
};

describe("맨 위의 두 칸", () => {
  it("뒷면이 먼저이고, 이름과 무엇을 보는 곳인지를 함께 적어요", () => {
    expect(show("/")).toEqual([
      [`${back.name} ${back.about}`, "/", "page"],
      [`${pills.name} ${pills.about}`, "/pills", null],
    ]);
    // 서버가 첫 화면을 미리 그려 둘 때의 주소. 바로 열어도 뒷면 칸이 채워져 있어야 해요.
    const home = show("/");
    for (const path of ["/index", ""]) expect(show(path), path).toEqual(home);
  });

  it("안쪽 화면에서는 지금 있는 쪽에 돌아갈 곳을 적어요", () => {
    expect(show("/brand/neurupin").map(([text]) => text)).toEqual([`${back.name} ${back.up}`, `${pills.name} ${pills.about}`]);
    expect(show("/how").map(([text]) => text)).toEqual([`${back.name} ${back.about}`, `${pills.name} ${pills.up}`]);
  });

  it("지금 있는 쪽을 표시해요. 없는 주소에서는 어느 쪽도 아니에요", () => {
    const now = (path: string) => show(path).map(([, , current]) => current);
    expect(now("/pills")).toEqual([null, "page"]);
    expect(now("/brand/%EB%81%84%EB%8D%95%EB%8B%B4")).toEqual(["true", null]);
    expect(now("/how")).toEqual([null, "true"]);
    expect(now("/nowhere")).toEqual([null, null]);
  });

  it("부모님이 받는 화면과 약국 카드에는 없어요", () => {
    expect(show("/ask/abc")).toEqual([]);
    expect(show("/answer/abc")).toEqual([]);
    // 담은 알의 수도 보낸 사람의 것이라, 받는 분의 화면에는 없어요.
    const count = (path: string) => {
      at.path = path;
      return render(<PickedLink />).container.textContent;
    };
    expect([count("/ask/abc"), count("/answer/abc"), count("/brand/a"), count("/ask")]).toEqual(["", "", "", SITE_COPY.picked(0)]);
  });
});
