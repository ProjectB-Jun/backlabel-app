"use client";

import { useEffect, useRef, useState } from "react";
import { ASK_COPY } from "@/lib/copy";
import { answersCode, sizeOf, type DrawnPill } from "@/lib/pill";
import { PillArt } from "./PixelArt";
import { ShareButtons } from "./ShareButtons";
import { cells } from "./cells";
import { Tray } from "./Tray";
import type { PillRecords } from "./types";

/** 주소에 담긴 알. 이름은 이번 쟁반에서 찾은 것이고, 못 찾았으면 null이에요. */
export interface SentPill extends DrawnPill {
  name: string | null;
  company: string | null;
  unit: string;
  /** 신고한 회사의 기록. 약국 카드만 그 가운데 이 제품의 회수를 써요. */
  records: PillRecords;
}

const HEIGHT = 34;
const MOST = 3;

/** 부모님 화면: 알을 하나씩 실제 크기로 보고 두 단추 가운데 하나를 눌러요. 답은 링크의 `#` 뒤에만 담아요. */
export function AskPills({ pills, code }: { pills: readonly SentPill[]; code: string }) {
  const [answers, setAnswers] = useState<readonly boolean[]>([]);
  const copy = ASK_COPY.ask;
  const at = answers.length;
  const done = at >= pills.length;
  const back = () => setAnswers(answers.slice(0, -1));

  // 마지막 답을 누르면 단추가 사라져요. 화면을 읽어 주는 기능이 맨 앞으로 돌아가지 않게 제목으로 자리를 옮겨요.
  const finish = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (done) finish.current?.focus();
  }, [done]);

  if (done) {
    return (
      <section className="bl-ask" data-step="done">
        <h1 ref={finish} tabIndex={-1}>
          {copy.done}
        </h1>
        <p>{copy.doneBody}</p>
        <ul className="bl-ask__list">
          {pills.map((pill, index) => (
            <li key={pill.reportNo}>
              <span>{pill.name ?? copy.unnamed(pill.reportNo)}</span> <b>{answers[index] ? copy.answer.yes : copy.answer.no}</b>
            </li>
          ))}
        </ul>
        <ShareButtons label={copy.sendAnswer} title={ASK_COPY.answer.metaTitle} text={copy.message} path={`/answer/${code}#${answersCode(answers)}`} />
        <button type="button" className="bl-action" data-variant="plain" onClick={back}>
          {copy.back}
        </button>
      </section>
    );
  }

  const pill = pills[at];
  const { length, width } = sizeOf(pill.form, pill.mg);
  const dose = copy.dose(pill.perDay, length, width);
  return (
    <section className="bl-ask" data-step={at + 1}>
      <h1>{copy.title}</h1>
      <p>{copy.body}</p>
      <Tray height={HEIGHT} label={dose}>
        <span className="bl-ask__pills" key={pill.reportNo} style={cells({ w: HEIGHT })}>
          {Array.from({ length: Math.min(pill.perDay, MOST) }, (_, index) => (
            <span key={index} className="bl-drop" style={cells({ at: index })}>
              <PillArt pill={pill} />
            </span>
          ))}
        </span>
      </Tray>
      <p aria-live="polite">
        <b>{pill.name ?? copy.unnamed(pill.reportNo)}</b>
        <span>{dose}</span>
        {pills.length > 1 ? <span>{copy.place(at + 1, pills.length)}</span> : null}
      </p>
      <div className="bl-ask__buttons">
        <button type="button" data-answer="yes" onClick={() => setAnswers([...answers, true])}>
          {copy.yes}
        </button>
        <button type="button" data-answer="no" onClick={() => setAnswers([...answers, false])}>
          {copy.no}
        </button>
      </div>
      {at > 0 ? (
        <button type="button" className="bl-action" data-variant="plain" onClick={back}>
          {copy.back}
        </button>
      ) : null}
    </section>
  );
}
