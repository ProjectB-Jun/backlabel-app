"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { TRAY_COPY, aboutSize } from "@/lib/copy";
import { MAX_SENT, isReportNo } from "@/lib/pill";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { compare } from "./compare";
import { rememberWay } from "./back";
import { PICKED, store, useMyPill, usePicked } from "./stored";
import { Over } from "./Tray";
import type { TrayPill } from "./types";

/** 알에 지금 드시는 알의 점선을 겹쳐요. 맞추기 전이면 알만 보여요. */
export function MineOver({ children }: { children: ReactNode }) {
  return <Over ghost={useMyPill()}>{children}</Over>;
}

/** 알 하나의 화면에서 하는 일: 크기를 읽고, 지금 드시는 알과 대 보고, 담아요. */
export function PillFit({ pill }: { pill: TrayPill }) {
  const copy = TRAY_COPY.pill;
  const mine = useMyPill();
  const ids = usePicked();
  const picked = ids.includes(pill.reportNo);
  const full = !picked && ids.length >= MAX_SENT;
  const toggle = () => store(PICKED, picked ? ids.filter((id) => id !== pill.reportNo) : [...ids, pill.reportNo]);
  const versus = () => {
    if (!mine) return null;
    const { length, width } = compare(pill, mine);
    return length === 0 && width === 0 ? copy.same : copy.versus(TRAY_COPY.list.diff(length, width));
  };
  return (
    <div className="bl-fit">
      <p>
        <b>{aboutSize(pill.length, pill.width)}</b> <span>{copy.estimate(pill.perDay)}</span>
      </p>
      <p role="status">{versus()}</p>
      <div className="bl-fit__do">
        <Link className="bl-action" data-variant={mine ? "plain" : "solid"} href={SINGLE_PAGES.mine} onClick={() => rememberWay(pill)}>
          {mine ? copy.again : copy.compare}
        </Link>
        <button type="button" className="bl-action" data-variant={mine && !picked ? "solid" : "plain"} aria-pressed={picked} disabled={full || !isReportNo(pill.reportNo)} onClick={toggle}>
          {picked ? copy.picked : copy.pick}
        </button>
      </div>
      {full ? <p className="bl-fine">{copy.full(MAX_SENT)}</p> : null}
    </div>
  );
}
