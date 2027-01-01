"use client";

import { useId, useState } from "react";
import { TRAY_COPY } from "@/lib/copy";
import { PILL_FORMS, sizeOf, type PillForm } from "@/lib/pill";
import { cells } from "./cells";
import { PillArt } from "./PixelArt";
import { useMyPill } from "./stored";
import { Over } from "./Tray";

const LEAST = 40;
const MOST = 3000;

/** 신고에서 찾지 못한 제품을 통에 적힌 무게로 그려 봐요. 적은 값은 어디에도 남기지 않아요. */
export function DrawByWeight() {
  const id = useId();
  const mine = useMyPill();
  const [form, setForm] = useState<PillForm>("oblong");
  const [text, setText] = useState("1000");
  const mg = Number(text);
  const copy = TRAY_COPY.draw;
  const size = mg >= LEAST && mg <= MOST ? sizeOf(form, mg) : null;
  const color = form.startsWith("tablet") ? "white" : "yellow";
  return (
    <div className="bl-draw">
      <div className="bl-draw__fields">
        <label htmlFor={`${id}f`}>{copy.form}</label>
        <select id={`${id}f`} value={form} onChange={(event) => setForm(event.target.value as PillForm)}>
          {PILL_FORMS.map((option) => (
            <option key={option} value={option}>
              {TRAY_COPY.forms[option]}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}m`}>{copy.mg}</label>
        <input id={`${id}m`} type="number" inputMode="numeric" min={LEAST} max={MOST} value={text} onChange={(event) => setText(event.target.value)} />
      </div>
      {size ? (
        <span className="bl-pill__band" style={cells({ w: Math.ceil(Math.max(size.width, mine?.width ?? 0)) })}>
          <span className="bl-pill__pills">
            <Over ghost={mine}>
              <PillArt pill={{ reportNo: "", mg, perDay: 1, form, color, tone: "plain", clear: true, cap: null }} />
            </Over>
          </span>
        </span>
      ) : null}
      <p role="status">{size ? copy.result(size.length, size.width) : copy.outside}</p>
      <p className="bl-fine">{copy.note}</p>
    </div>
  );
}
