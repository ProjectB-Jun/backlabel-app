"use client";

import Link from "next/link";
import { useEffect } from "react";
import { ASK_COPY, TRAY_COPY, TRAY_STATUS_COPY, aboutSize } from "@/lib/copy";
import { MAX_SENT, pillsCode } from "@/lib/pill";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { ActionLink, PageIntro, Wall } from "../Layout";
import { cells } from "./cells";
import { PillArt } from "./PixelArt";
import { ShareButtons } from "./ShareButtons";
import { PICKED, store, usePicked } from "./stored";
import { TrayStatus } from "./TrayStatus";
import type { TrayPill } from "./types";

/** 담은 알을 보고 부모님께 링크를 보내는 화면. 담은 알은 이 브라우저만 알아서, 서버가 보내는 화면은 늘 비어 있을 때의 것이에요. */
export function SendPills({ items }: { items: readonly TrayPill[] }) {
  const ids = usePicked();
  const picked = ids.flatMap((id) => items.find(({ reportNo }) => reportNo === id) ?? []);
  const gone = items.length > 0 && picked.length < ids.length;
  const kept = picked.map(({ reportNo }) => reportNo).join(" ");
  // 다음 주에 쟁반에서 빠진 알은 담은 것에서도 빼요. 맨 위의 수와 이 화면의 수가 달라지지 않게요.
  useEffect(() => {
    if (gone) store(PICKED, kept === "" ? null : kept.split(" "));
  }, [gone, kept]);

  if (picked.length === 0) {
    return (
      <TrayStatus status="unpicked">
        <p>
          <ActionLink href={SINGLE_PAGES.pills}>{TRAY_STATUS_COPY.tray}</ActionLink>
        </p>
      </TrayStatus>
    );
  }
  const copy = ASK_COPY.send;
  const code = pillsCode(picked);
  return (
    <>
      <Wall>
        <PageIntro title={copy.title(picked.length)} lead={copy.body} />
      </Wall>
      <ShareButtons label={copy.share} title={copy.shareTitle} text={copy.message} path={`/ask/${code}`} />
      <section className="bl-section" aria-labelledby="picked-title">
        <h2 id="picked-title">{copy.list}</h2>
        <ul className="bl-chosen">
          {picked.map((pill) => (
            <li key={pill.reportNo}>
              <span className="bl-pill__band" style={cells({ w: Math.ceil(pill.width) })}>
                <span className="bl-pill__pills">
                  <PillArt pill={pill} />
                </span>
              </span>
              <p>
                <b>{pill.name}</b>
                <span>
                  {aboutSize(pill.length, pill.width)}, {TRAY_COPY.board.dose(pill.perDay, pill.mg)}
                </span>
              </p>
              <button type="button" className="bl-action" data-variant="plain" aria-label={copy.removeLabel(pill.name)} onClick={() => store(PICKED, ids.filter((id) => id !== pill.reportNo))}>
                {copy.remove}
              </button>
            </li>
          ))}
        </ul>
        {picked.length < MAX_SENT ? (
          <p>
            <ActionLink href={SINGLE_PAGES.pills} variant="plain">
              {copy.more}
            </ActionLink>
          </p>
        ) : null}
      </section>
      <section className="bl-section" aria-labelledby="looks-title">
        <h2 id="looks-title">{copy.looks}</h2>
        {/* 메신저에 뜨는 것과 같은 그림이에요. 크기가 정해진 서버 그림이라 그대로 넣어요. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="bl-looks" src={`/og/ask/${code}`} width={1200} height={630} alt={copy.shareTitle} loading="lazy" />
        <p>
          <Link className="bl-action" data-variant="plain" href={`/ask/${code}`}>
            {copy.preview}
          </Link>
        </p>
      </section>
    </>
  );
}
