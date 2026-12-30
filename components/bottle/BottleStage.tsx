"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { BOTTLE_COPY, bottleLabelName, companyLabelName } from "@/lib/copy";
import { TurnIcon } from "./icons";
import type { BottleFace } from "./label";
import { lookFor } from "./looks";
import { companyText, recordRows, recordSummary, type BottleItem } from "./text";
import { fetchEngineEarly, prefersStill, useBottleView, useFlat } from "./useBottleView";

fetchEngineEarly();

/** 앞면 이름을 읽을 틈을 두고 뒷면으로 돌아요. */
const TURN_DELAY_MS = 450;
/** 손가락이 1px 움직일 때 도는 각도(라디안). */
const DRAG_RATIO = 0.0115;

/**
 * 브랜드 화면의 큰 통 하나. 열면 한 번 돌아 뒷면 라벨을 보여 주고, 옆으로 밀거나 단추로 돌려요.
 *
 * 라벨에 적은 회사와 기록은 같은 자리에 글자로도 들어 있어요. 3D가 없으면 그 글자가 보여요.
 * 라벨은 요약이라 근거 줄을 달지 않아요. 바로 아래에 기록마다 근거를 단 목록을 둬요.
 * 벽(`Wall`) 안에, 한 쪽에 하나만 둬요.
 */
export function BottleStage({ item, category }: { item: BottleItem; category: string }) {
  const host = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; speed: number } | null>(null);
  const touched = useRef(false);
  const [back, setBack] = useState(true);

  const rows = recordRows(item);
  const faces = useMemo<BottleFace[]>(
    () => [
      {
        id: item.id,
        look: lookFor(item.id, item.name),
        name: bottleLabelName(item.name),
        company: companyLabelName(companyText(item)),
        summary: recordSummary(item, true),
        detail: { category, makerLabel: BOTTLE_COPY.reporter, rows: recordRows(item) },
      },
    ],
    [item, category],
  );
  const view = useBottleView(host, faces, 1, true);
  const flat = useFlat();

  useEffect(() => {
    if (!view) return;
    if (prefersStill() || touched.current) {
      view.show(new Set(back ? [item.id] : []), !prefersStill());
      return;
    }
    const timer = setTimeout(() => {
      if (!touched.current) view.show(new Set([item.id]), true, true);
    }, TURN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [view, back, item.id]);

  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (!view) return;
    touched.current = true;
    drag.current = { x: event.clientX, speed: 0 };
    view.setAngle(item.id, view.angleOf(item.id));
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!view || !drag.current) return;
    const turn = (event.clientX - drag.current.x) * DRAG_RATIO;
    drag.current = { x: event.clientX, speed: drag.current.speed * 0.5 + turn * 0.5 };
    view.roll(item.id, turn);
  };
  const end = () => {
    if (!view || !drag.current) return;
    const { speed } = drag.current;
    drag.current = null;
    setBack(view.settle(item.id, speed, !prefersStill()));
  };

  return (
    <div className="bl-stage" data-ready={view ? "" : undefined} data-flat={flat ? "" : undefined}>
      <div className="bl-stage__tip">
        <p>{BOTTLE_COPY.dragHint}</p>
        <button
          type="button"
          className="bl-action"
          data-variant="plain"
          disabled={!view}
          onClick={() => {
            touched.current = true;
            setBack((now) => !now);
          }}
        >
          <TurnIcon />
          {BOTTLE_COPY.turn}
        </button>
      </div>
      <div className="bl-stage__hold">
        <div
          ref={host}
          className="bl-stage__view"
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
        />
        <dl className="bl-stage__text">
          <div className="bl-row">
            <dt>{BOTTLE_COPY.reporter}</dt>
            <dd className="bl-row__value">{companyText(item)}</dd>
          </div>
          {rows.map(([name, value]) => (
            <div key={name} className="bl-row">
              <dt>{name}</dt>
              <dd className="bl-row__value">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
