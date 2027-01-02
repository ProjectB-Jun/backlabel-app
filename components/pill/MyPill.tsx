"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { TRAY_COPY, aboutSize } from "@/lib/copy";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { PageIntro, Wall } from "../Layout";
import { goBack } from "./back";
import { cells } from "./cells";
import { compare } from "./compare";
import { PillArt } from "./PixelArt";
import { MY_LENGTH, MY_PILL, MY_WIDTH, store, useMyPill, useSeenPill, type MyPill as Size } from "./stored";
import { Ghost, Over, Tray } from "./Tray";

/** 아직 맞추지 않았을 때 보여 주는 점선. 이 크기로는 견주지 않아요. */
const START: Size = { length: 17, width: 8 };
const HEIGHT = 20;

/**
 * 진짜 알을 화면에 올리고 점선을 맞추는 화면. 맞춘 크기는 이 브라우저에만 남고, 다 맞추면 보던 알로 돌아가요.
 *
 * 알을 보다가 왔으면 그 알을 어림한 크기로 옅게 깔고, 점선과 왼쪽 끝을 맞춰 길이와 폭의 차이를 바로 적어요. 주소로 바로 열었으면 깔
 * 알이 없어요. 아무 알이나 깔면 그 알을 권하는 것처럼 보여서, 점선만 두고 맞춘 뒤에 쟁반에서 고르게 해요.
 */
export function MyPill() {
  const router = useRouter();
  const mine = useMyPill();
  const seen = useSeenPill();
  const id = useId();
  const copy = TRAY_COPY.mine;
  const { length, width } = mine ?? START;
  const set = (size: Partial<Size>) => store(MY_PILL, { length, width, ...size });
  const coins = copy.coins as readonly { label: string; length: number; width: number }[];
  const done = () => {
    set({});
    goBack(router, SINGLE_PAGES.pills);
  };
  const versus = () => {
    if (!seen) return null;
    if (!mine) return copy.before;
    const diff = compare(seen, mine);
    return diff.length === 0 && diff.width === 0 ? copy.same : copy.versus(TRAY_COPY.list.diff(diff.length, diff.width));
  };
  return (
    <>
      <Wall>
        <PageIntro title={copy.title} lead={seen ? copy.bodySeen : copy.body} />
        <Tray height={HEIGHT} label={seen ? copy.sceneSeen(seen.name, length, width) : copy.scene(length, width)}>
          <span className="bl-mine__spot" style={cells({ w: HEIGHT })}>
            {seen ? (
              // 점선의 가장 긴 길이만큼 자리를 잡아서, 점선을 늘려도 알이 움직이지 않아요.
              <span className="bl-mine__pair" style={cells({ l: MY_LENGTH.max })}>
                <Over ghost={{ length, width }}>
                  <PillArt pill={seen} />
                </Over>
              </span>
            ) : (
              <Ghost length={length} width={width} filled />
            )}
          </span>
        </Tray>
      </Wall>
      <div className="bl-mine">
        {seen ? (
          <div className="bl-mine__seen">
            <p>
              <b>{copy.seen}</b> {seen.name}, {aboutSize(seen.length, seen.width)}
            </p>
            <p role="status">{versus()}</p>
          </div>
        ) : null}
        <div className="bl-mine__line">
          <label htmlFor={`${id}l`}>{copy.length}</label>
          <output htmlFor={`${id}l`}>{copy.mm(length)}</output>
          <input id={`${id}l`} type="range" {...MY_LENGTH} value={length} onChange={(event) => set({ length: event.target.valueAsNumber })} />
        </div>
        <div className="bl-mine__line">
          <label htmlFor={`${id}w`}>{copy.width}</label>
          <output htmlFor={`${id}w`}>{copy.mm(width)}</output>
          <input id={`${id}w`} type="range" {...MY_WIDTH} value={width} onChange={(event) => set({ width: event.target.valueAsNumber })} />
        </div>
        <p className="bl-desk-only">{copy.desk}</p>
        <p>{copy.without}</p>
        <div className="bl-chips">
          {coins.map((coin) => (
            <button
              key={coin.label}
              type="button"
              className="bl-chip"
              aria-pressed={mine !== null && mine.length === coin.length && mine.width === coin.width}
              onClick={() => set({ length: coin.length, width: coin.width })}
            >
              {coin.label}
            </button>
          ))}
          {mine ? (
            <button type="button" className="bl-chip" onClick={() => store(MY_PILL, null)}>
              {copy.clear}
            </button>
          ) : null}
        </div>
        <div className="bl-foot">
          <p>
            {copy.kept} <Link href={`${SINGLE_PAGES.how}#fit`}>{TRAY_COPY.scale.open}</Link>
          </p>
        </div>
      </div>
      <div className="bl-bar">
        <div className="bl-bar__inner">
          <p className="bl-bar__text">
            <span className="bl-bar__name">{copy.now(length, width)}</span>
          </p>
          <button type="button" className="bl-bar__action" onClick={done}>
            {copy.done}
          </button>
        </div>
      </div>
    </>
  );
}
