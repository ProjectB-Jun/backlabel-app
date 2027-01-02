"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_COPY } from "@/lib/copy";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { BackIcon } from "./bottle/icons";

/** 부모님이 받는 화면과 약국 카드. 고를 것이 그 화면의 단추뿐이어야 해서 두 칸도, 담은 알의 수도 두지 않아요. */
const PLAIN = /^\/(ask|answer)\//;
/** 화면마다 어느 쪽인지. 주소의 첫 마디로 봐요. */
const SIDES = { back: ["", "brand"], pills: ["pills", "pill", "my-pill", "ask", "draw", "how", "phones"] } as const;
type Side = keyof typeof SIDES;

export function sideOf(path: string): Side | null {
  if (PLAIN.test(path)) return null;
  const [, first] = path.split("/");
  return (Object.keys(SIDES) as Side[]).find((side) => (SIDES[side] as readonly string[]).includes(first)) ?? null;
}

/**
 * 지금 화면의 주소. 서버가 첫 화면을 미리 그려 둘 때는 "/"가 아니라 "/index"나 빈 글이 올 수 있어서, 첫 화면의 주소로 맞춰요.
 * 맞추지 않으면 첫 화면을 바로 열었을 때 어느 칸도 채워지지 않아요.
 */
export function useScreenPath(): string {
  const path = usePathname();
  return !path || path === "/index" ? SINGLE_PAGES.home : path;
}

/**
 * 맨 위에서 고르는 두 가지: 뒷면(회사와 기록)과 꿀꺽(알 크기). 사이트 이름 바로 아래에 반씩 나눠 둬요.
 * 안쪽 화면에서는 지금 있는 쪽을 누르면 그 쪽의 첫 화면으로 돌아가요. 돌아가는 줄을 따로 두지 않아서 그만큼 내용이 위로 올라와요.
 */
export function SiteSwitch() {
  const path = useScreenPath();
  if (PLAIN.test(path)) return null;
  const copy = SITE_COPY.sides;
  const now = sideOf(path);
  const ways = [
    ["back", SINGLE_PAGES.home],
    ["pills", SINGLE_PAGES.pills],
  ] as const;
  return (
    <nav className="bl-switch" aria-label={copy.label}>
      {ways.map(([side, href]) => {
        const inside = side === now && path !== href;
        return (
          <Link key={side} href={href} aria-current={path === href ? "page" : inside || undefined}>
            <b>{copy[side].name}</b>{" "}
            <small>
              {inside ? <BackIcon /> : null}
              {inside ? copy[side].up : copy[side].about}
            </small>
          </Link>
        );
      })}
    </nav>
  );
}
