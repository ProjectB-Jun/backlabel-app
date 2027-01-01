import type { ReactNode } from "react";
import { TRAY_STATUS_COPY } from "@/lib/copy";
import { BOTTLE_COLORS, BOTTLE_SPRITE } from "@/lib/pill";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { ActionLink } from "../Layout";
import { PixelArt } from "./PixelArt";
import { Ghost, Spot, Tray } from "./Tray";

export type TrayStatusName = "loading" | "empty" | "collecting" | "error" | "gone" | "unpicked";

/** 놓을 알이 없어서 빈 점선을 보여 주는 상태. */
const VACANT: readonly TrayStatusName[] = ["empty", "gone", "unpicked"];

/** 쟁반에 놓을 알이 없을 때. 기다리는 중이면 통이 흔들리고, 읽지 못했으면 통이 쓰러져 있어요. 무슨 일인지는 늘 글로 적어요. */
export function TrayStatus({ status, level = 1, children }: { status: TrayStatusName; level?: 1 | 3; children?: ReactNode }) {
  const { title, body } = TRAY_STATUS_COPY[status];
  const Heading = `h${level}` as const;
  return (
    <div className="bl-tray-status" role="status" data-status={status} aria-busy={status === "loading" || undefined}>
      <Tray height={24}>
        <Spot x={3} y={status === "error" ? 6 : 0}>
          <span className="bl-tray-status__bottle">
            <PixelArt sprite={BOTTLE_SPRITE} colors={BOTTLE_COLORS} />
          </span>
        </Spot>
        {VACANT.includes(status) ? (
          <Spot x={26} y={8}>
            <Ghost length={22} width={8} />
          </Spot>
        ) : null}
      </Tray>
      <Heading>{title}</Heading>
      <p>{body}</p>
      {children}
    </div>
  );
}

/** 이번 쟁반에 없는 알이나 종류의 주소를 열었을 때. */
export function GoneTray() {
  return (
    <main>
      <TrayStatus status="gone">
        <p>
          <ActionLink href={SINGLE_PAGES.pills}>{TRAY_STATUS_COPY.tray}</ActionLink>
        </p>
      </TrayStatus>
    </main>
  );
}
