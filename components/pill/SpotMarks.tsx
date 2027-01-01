"use client";

import { TRAY_COPY } from "@/lib/copy";
import { compare, isNoBigger } from "./compare";
import { useMyPill, usePicked, type MyPill } from "./stored";

/** 쟁반의 칸에서 이 브라우저만 아는 것 두 가지: 담은 알인지, 지금 드시는 알과 견주면 어떤지. */
export function SpotMark({ reportNo }: { reportNo: string }) {
  return usePicked().includes(reportNo) ? <mark>{TRAY_COPY.board.picked}</mark> : null;
}

export function SpotNote(size: MyPill) {
  const mine = useMyPill();
  if (!mine) return null;
  return <small>{isNoBigger(compare(size, mine)) ? TRAY_COPY.board.noBigger : TRAY_COPY.board.bigger}</small>;
}
