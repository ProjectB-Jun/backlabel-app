"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { ASK_COPY, TRAY_COPY, aboutSize } from "@/lib/copy";
import { answersCode, readAnswers, sizeOf } from "@/lib/pill";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import type { SentPill } from "./AskPills";
import { PillArt } from "./PixelArt";
import { isRecallSearched, ownRecallText } from "./record";
import { ShareButtons } from "./ShareButtons";

function subscribe(watcher: () => void) {
  window.addEventListener("hashchange", watcher);
  return () => window.removeEventListener("hashchange", watcher);
}

/** 답을 받은 화면과 약국에서 보여 줄 카드. 답은 주소의 `#` 뒤에서 읽어서 서버에는 오지 않아요. */
export function AnswerCard({ pills, code }: { pills: readonly SentPill[]; code: string }) {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => "");
  const answers = readAnswers(hash, pills.length);
  const { answer: copy, pharmacy, ask } = ASK_COPY;
  if (!answers) {
    return (
      <section className="bl-answer">
        <h1>{copy.waiting}</h1>
        <p>{copy.waitingBody}</p>
        <p>
          <Link className="bl-action" data-variant="solid" href={`/ask/${code}`}>
            {copy.open}
          </Link>
        </p>
      </section>
    );
  }
  const yes = pills.filter((_, at) => answers[at]);
  const no = pills.filter((_, at) => !answers[at]);
  const cards = yes.length > 0 ? yes : no;
  return (
    <>
      <section className="bl-answer">
        <h1>{no.length === 0 && yes.length > 1 ? copy.allTitle : copy.title(yes.length)}</h1>
        {no.length > 0 ? (
          <p>
            {copy.dropped(no.length)}: {no.map(({ name, reportNo }) => name ?? ask.unnamed(reportNo)).join(", ")}
          </p>
        ) : null}
      </section>
      <section className="bl-pharmacy" aria-labelledby="pharmacy-title">
        <h2 id="pharmacy-title">{pharmacy.title}</h2>
        <p>{yes.length > 0 ? pharmacy.body : pharmacy.none}</p>
        {cards.map((pill) => {
          const { length, width } = sizeOf(pill.form, pill.mg);
          const recalls = pill.company ? ownRecallText(pill.records) : null;
          return (
            <article key={pill.reportNo}>
              <span className="bl-pill__band">
                <span className="bl-pill__pills">
                  <PillArt pill={pill} />
                </span>
              </span>
              <dl className="bl-facts">
                <div>
                  <dt>{pharmacy.product}</dt>
                  <dd>{pill.name ?? ask.unnamed(pill.reportNo)}</dd>
                </div>
                {pill.company ? (
                  <div>
                    <dt>{pharmacy.company}</dt>
                    <dd>{pill.company}</dd>
                  </div>
                ) : null}
                {recalls ? (
                  <div>
                    <dt>{pharmacy.recalls}</dt>
                    <dd>{recalls}</dd>
                  </div>
                ) : null}
                <div>
                  <dt>{pharmacy.dose}</dt>
                  <dd>{pharmacy.doseValue(pill.perDay, pill.unit, pill.mg)}</dd>
                </div>
                <div>
                  <dt>{pharmacy.size}</dt>
                  <dd>{aboutSize(length, width)}</dd>
                </div>
                <div>
                  <dt>{pharmacy.reportNo}</dt>
                  <dd>{pill.reportNo}</dd>
                </div>
              </dl>
              {pill.name === null ? <p className="bl-fine">{pharmacy.fromLink}</p> : null}
            </article>
          );
        })}
        <p>{TRAY_COPY.care}</p>
        {cards.some(({ name }) => name !== null) ? <p className="bl-fine">{pharmacy.source} {cards.some(({ company, records }) => company !== null && isRecallSearched(records)) ? pharmacy.recallSource : null}</p> : null}
      </section>
      <section className="bl-answer">
        <ShareButtons label={copy.share} title={pharmacy.title} text={copy.message} path={`/answer/${code}#${answersCode(answers)}`} />
        <p>
          <Link className="bl-action" data-variant="plain" href={SINGLE_PAGES.pills}>
            {copy.find}
          </Link>
        </p>
      </section>
    </>
  );
}
