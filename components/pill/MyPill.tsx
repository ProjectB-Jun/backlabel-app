"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId } from "react";
import { TRAY_COPY } from "@/lib/copy";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { PageIntro, Wall } from "../Layout";
import { goBack } from "./back";
import { cells } from "./cells";
import { MY_LENGTH, MY_PILL, MY_WIDTH, store, useMyPill, type MyPill as Size } from "./stored";
import { Ghost, Tray } from "./Tray";

/** 아직 맞추지 않았을 때 보여 주는 점선. 이 크기로는 견주지 않아요. */
const START: Size = { length: 17, width: 8 };
const HEIGHT = 20;

/** 진짜 알을 화면에 올리고 점선을 맞추는 화면. 맞춘 크기는 이 브라우저에만 남고, 다 맞추면 보던 알로 돌아가요. */
export function MyPill() {
  const router = useRouter();
  const mine = useMyPill();
  const id = useId();
  const copy = TRAY_COPY.mine;
  const { length, width } = mine ?? START;
  const set = (size: Partial<Size>) => store(MY_PILL, { length, width, ...size });
  const coins = copy.coins as readonly { label: string; length: number; width: number }[];
  const done = () => {
    set({});
    goBack(router, SINGLE_PAGES.pills);
  };
  return (
    <>
      <Wall>
        <PageIntro title={copy.title} lead={copy.body} />
        <Tray height={HEIGHT} label={copy.scene(length, width)}>
          <span className="bl-mine__spot" style={cells({ w: HEIGHT })}>
            <Ghost length={length} width={width} filled />
          </span>
        </Tray>
      </Wall>
      <div className="bl-mine">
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
            <Link href={`${SINGLE_PAGES.how}#fit`}>{TRAY_COPY.scale.open}</Link>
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
