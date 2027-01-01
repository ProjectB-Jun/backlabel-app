"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { TRAY_COPY } from "@/lib/copy";
import { cells } from "./cells";
import { BASE_SCALE, CARD_MM, SCALE_RANGE } from "./scale";
import { SCALE, store, useScale } from "./stored";

const never = () => () => {};
const deviceScale = () => Number(document.documentElement.dataset.scale) || BASE_SCALE;
const apply = (scale: number) => document.documentElement.style.setProperty("--mm", `${scale}px`);

/** 교통카드의 짧은 쪽에 맞춰 이 휴대폰의 실제 크기를 정해요. 카드를 아래로 내려 대도 가려지지 않게 막대를 위에 둬요. */
export function CardFit({ open = false }: { open?: boolean }) {
  const slider = useId();
  const scale = useScale();
  const device = useSyncExternalStore(never, deviceScale, () => BASE_SCALE);
  const [note, setNote] = useState<string | null>(null);
  const copy = TRAY_COPY.scale;
  const change = (next: number) => {
    apply(next);
    setNote(store(SCALE, next) ? copy.done : copy.failed);
  };
  const reset = () => {
    apply(device);
    store(SCALE, null);
    setNote(null);
  };
  return (
    <details className="bl-fold bl-card-fit" open={open}>
      <summary>{copy.open}</summary>
      <p>{copy.body}</p>
      <label htmlFor={slider}>{copy.slider}</label>
      <input id={slider} type="range" {...SCALE_RANGE} value={scale ?? device} onChange={(event) => change(event.target.valueAsNumber)} />
      <p role="status">{note}</p>
      {scale === null ? null : (
        <button type="button" className="bl-action" data-variant="plain" onClick={reset}>
          {copy.reset}
        </button>
      )}
      <div className="bl-card-fit__band" style={cells({ l: CARD_MM })}>
        {copy.band}
      </div>
    </details>
  );
}
