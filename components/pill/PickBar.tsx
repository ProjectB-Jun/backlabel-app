"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_COPY, TRAY_COPY } from "@/lib/copy";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { ChevronIcon } from "../bottle/icons";
import { sideOf } from "../SiteSwitch";
import { usePicked } from "./stored";

/** 사이트 이름과 같은 줄의 오른쪽. 꿀꺽의 화면 어디서나 담은 알의 수를 보고, 누르면 부모님께 묻는 화면으로 가요. */
export function PickedLink() {
  const path = usePathname() ?? "";
  const count = usePicked().length;
  if (sideOf(path) !== "pills") return null;
  return (
    <Link className="bl-picked" href={SINGLE_PAGES.send} aria-current={path === SINGLE_PAGES.send ? "page" : undefined}>
      {SITE_COPY.picked(count)}
    </Link>
  );
}

/** 담은 알이 있을 때 화면 아래에 붙는 막대. 약통의 아래 막대와 같은 모양이에요. */
export function PickBar() {
  const count = usePicked().length;
  if (count === 0) return null;
  return (
    <div className="bl-bar">
      <div className="bl-bar__inner">
        <p className="bl-bar__text" role="status">
          <span className="bl-bar__name">{TRAY_COPY.bar.count(count)}</span>
        </p>
        <Link className="bl-bar__action" href={SINGLE_PAGES.send}>
          {TRAY_COPY.bar.ask}
          <ChevronIcon />
        </Link>
      </div>
    </div>
  );
}
