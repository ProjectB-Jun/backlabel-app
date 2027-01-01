import { BOTTLE_COPY, TRAY_COPY, aboutMm } from "@/lib/copy";
import { pagePath } from "@/lib/seo/routes";
import { ActionLink } from "../Layout";
import { cells } from "./cells";
import { PillArt } from "./PixelArt";
import type { TrayPill } from "./types";

/** 브랜드 화면에서 이 이름의 알을 어림한 실제 크기로 보여 주는 칸. 대 보고 담는 일은 알 하나의 화면에서 해요. */
export function NamePills({ items }: { items: readonly TrayPill[] }) {
  return (
    <ul className="bl-name-pills">
      {items.map((item) => (
        <li key={item.reportNo}>
          <span className="bl-pill__band" style={cells({ w: Math.ceil(item.width) })}>
            <span className="bl-pill__pills">
              <PillArt pill={item} />
            </span>
          </span>
          <p>
            <b>{aboutMm(item.length)}</b> {item.name}
            <small>
              {TRAY_COPY.list.dose(item.perDay, item.unit, item.mg)} {TRAY_COPY.list.filing(item.reportNo)}
            </small>
            {item.link === "same" ? null : <small>{TRAY_COPY.list.link[item.link]}</small>}
          </p>
          <ActionLink href={pagePath({ unit: "pill", key: item.reportNo })}>{BOTTLE_COPY.openPill}</ActionLink>
        </li>
      ))}
    </ul>
  );
}
