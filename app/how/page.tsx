import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PageIntro, Section, SourceAttribution, Wall } from "@/components";
import { CardFit, CountedAnswers } from "@/components/pill";
import { HOW_COPY, TRAY_COPY, mgText } from "@/lib/copy";
import { answerCounts } from "@/lib/match/tray";
import type { UnreadReason } from "@/lib/pill";
import { HOW_PAGE, pageCatalog, pageMetadata } from "@/lib/seo";
import { homeTray } from "@/lib/snapshot";
import { countedQuestions, pillItems } from "../tray-view";

export const revalidate = 600;

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata((await pageCatalog.get(HOW_PAGE.ref)) ?? HOW_PAGE);
}

const Points = ({ items }: { items: readonly { name: string; body: string }[] }) => (
  <dl className="bl-points">
    {items.map(({ name, body }) => (
      <div key={name}>
        <dt>{name}</dt>
        <dd>{body}</dd>
      </div>
    ))}
  </dl>
);

/** 접어 둔 셈법. 궁금한 사람만 펴서 보고, 글은 화면을 열 때부터 문서에 있어요. */
const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="bl-fold">
    <summary>{title}</summary>
    {children}
  </details>
);

/** 세는 법: 무엇을 읽고 어떻게 셈했는지와, 쟁반에 놓은 알마다 신고번호와 읽은 값. */
export default async function How() {
  const { tray } = await homeTray();
  const items = tray ? pillItems(tray).sort((a, b) => a.length - b.length) : [];
  const counted = tray ? countedQuestions(tray) : [];
  const totals = tray && answerCounts(tray);
  const copy = HOW_COPY;
  const coverage = tray?.coverage ?? null;
  const unread = Object.entries(coverage?.unread ?? {}).sort(([, a], [, b]) => b - a) as [UnreadReason, number][];
  const answers = counted.reduce((total, question) => total + question.total, 0);
  return (
    <main>
      <Wall>
        <PageIntro title={copy.title} lead={copy.lead} />
      </Wall>
      <Section id="fit" title={copy.fit.title}>
        <p>{copy.fit.body}</p>
        <CardFit open />
      </Section>
      <Section title={copy.steps.title}>
        <Points items={copy.steps.items} />
      </Section>
      <Section title={copy.more}>
        <Fold title={copy.size.title}>
          <Points items={copy.size.items} />
        </Fold>
        <Fold title={copy.draw.title}>
          <Points items={copy.draw.items} />
        </Fold>
        <Fold title={copy.coverage.title}>
          {coverage ? (
            <>
              <p>{copy.coverage.body(coverage.total, coverage.read)}</p>
              <p>{copy.coverage.matched(coverage.matched)}</p>
              {coverage.label && coverage.label.daily > 0 ? <p>{copy.coverage.label(coverage.label.daily, coverage.label.daily + coverage.label.other)}</p> : null}
              <Points items={unread.map(([reason, count]) => ({ name: copy.coverage.reason(count), body: TRAY_COPY.missing.reasons[reason] }))} />
            </>
          ) : (
            <p>{copy.coverage.none}</p>
          )}
        </Fold>
        {tray && items.length > 0 ? (
          <Fold title={copy.table.title(items.length)}>
            <p>{copy.table.body}</p>
            <table className="bl-table">
              <thead>
                <tr>
                  <th scope="col">{copy.table.product}</th>
                  <th scope="col">{copy.table.dose}</th>
                  <th scope="col">{copy.table.size}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.reportNo}>
                    <td>
                      {item.name} <small>{item.reportNo}</small>
                    </td>
                    <td>
                      {item.perDay}
                      {item.unit}, {mgText(item.mg)}
                    </td>
                    <td>{copy.table.range(item.length, item.min, item.max)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Fold>
        ) : null}
      </Section>
      {tray && counted.length > 0 ? (
        <Section
          id="counted"
          title={TRAY_COPY.counted.title(
            counted.reduce((total, { size }) => total + size, 0),
            answers,
          )}
        >
          <p>
            {TRAY_COPY.counted.body(
              counted.length,
              counted.reduce((total, { count }) => total + count, 0),
            )}
          </p>
          {totals && totals.length !== null && totals.record !== null ? <p>{TRAY_COPY.counted.more(totals.length, totals.record)}</p> : null}
          <p>{TRAY_COPY.counted.way}</p>
          <CountedAnswers questions={counted} />
        </Section>
      ) : null}
      <Section title={copy.limits.title}>
        <ul className="bl-bullets">
          {copy.limits.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p>{TRAY_COPY.care}</p>
        {tray ? (
          <SourceAttribution weekStart={tray.weekStart} sourceUrl={tray.category.sourceUrl} kind="category" external={[{ ...tray.reports, recordId: "dataset" }]} />
        ) : null}
      </Section>
    </main>
  );
}
