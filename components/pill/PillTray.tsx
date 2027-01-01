import Link from "next/link";
import { TRAY_COPY, aboutMm } from "@/lib/copy";
import { pagePath } from "@/lib/seo/routes";
import { cells } from "./cells";
import { PillArt } from "./PixelArt";
import { SpotMark, SpotNote } from "./SpotMarks";
import type { TrayPill } from "./types";

/**
 * 알을 두 줄로 놓은 쟁반. 칸마다 어림한 실제 크기의 알과 길이, 이름을 두고, 누르면 그 알의 화면으로 가요.
 * 벽(`Wall`) 안에 둬요.
 */
export function PillTray({ items }: { items: readonly TrayPill[] }) {
  const copy = TRAY_COPY.board;
  return (
    <div className="bl-spread">
      <ul aria-label={copy.label(items.length)}>
        {items.map((item, at) => (
          <li key={item.reportNo}>
            <Link href={pagePath({ unit: "pill", key: item.reportNo })}>
              <span className="bl-spread__pill">
                <span className="bl-drop" style={cells({ at })}>
                  <PillArt pill={item} />
                </span>
              </span>
              <span>
                <b>{aboutMm(item.length)}</b>
                <SpotMark reportNo={item.reportNo} />
              </span>
              <span className="bl-spread__name">{item.name}</span>
              <small>{copy.dose(item.perDay, item.mg)}</small>
              {item.link === "same" ? null : <small data-link={item.link}>{TRAY_COPY.list.link[item.link]}</small>}
              <SpotNote length={item.length} width={item.width} />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
