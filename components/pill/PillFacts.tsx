import type { ReactNode } from "react";
import { SOURCE_COPY, TRAY_COPY } from "@/lib/copy";
import { ActionLink } from "../Layout";
import { ExternalLinkIcon } from "../ExternalLinkIcon";
import { pillRecordText } from "./record";
import type { PillItem } from "./types";

/** 식품안전나라의 제품 찾기 화면. 신고번호로 바로 여는 주소가 없어서 이름으로 찾아야 해요. */
export const FILING_SEARCH = "https://www.foodsafetykorea.go.kr/portal/healthyfoodlife/searchHomeHF.do?menu_grp=MENU_NEW04&menu_no=2823";

export interface QuestionSource {
  slug: string;
  label: string;
  sourceUrl: string;
}

function External({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener">
      {children}
      <span className="bl-visually-hidden">{SOURCE_COPY.externalOpensInNewTab}</span>
      <ExternalLinkIcon />
    </a>
  );
}

/**
 * 알 하나의 신고와 원본: 하루에 몇 알인지, 신고한 회사와 기록, AI가 말한 이름, 신고번호. 회수가 이 제품의 것인지 같은 회사의 다른
 * 제품의 것인지는 `pillRecordText`가 나눠 적어요.
 */
export function PillFacts({ item, questions }: { item: PillItem; questions: readonly QuestionSource[] }) {
  const { facts, company } = TRAY_COPY.pill;
  const copy = TRAY_COPY.list;
  const record = pillRecordText(item.records);
  const asked = questions.find(({ slug }) => item.questions.includes(slug));
  const rows: readonly (readonly [string, ReactNode])[] = [
    [
      facts.dose,
      <>
        {copy.dose(item.perDay, item.unit, item.mg)}
        {item.daily.length > 0 ? <span>{copy.daily(item.daily)}</span> : null}
      </>,
    ],
    [facts.filer, item.company ?? facts.noFiler],
    ...(item.company ? [[facts.records, record.text] as const] : []),
    [
      facts.said,
      <>
        {item.said}
        <span className="bl-pill__link" data-link={item.link}>
          <span>{copy.link[item.link]}</span>
        </span>
      </>,
    ],
    ...(item.models.length > 0 ? [[facts.models, item.models.join(", ")] as const] : []),
    [facts.filing, item.reportNo],
  ];
  return (
    <div className="bl-pill">
      <dl className="bl-facts">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {item.companyHref ? (
        <p>
          <ActionLink href={item.companyHref} variant="plain">
            {company}
          </ActionLink>
        </p>
      ) : null}
      <p className="bl-pill__links">
        <External href={FILING_SEARCH}>{copy.findGo}</External>
        {asked ? <External href={asked.sourceUrl}>{copy.question(asked.label)}</External> : <External href={item.entityUrl}>{copy.entity}</External>}
      </p>
      <details className="bl-fold">
        <summary>{copy.filingTitle}</summary>
        <dl className="bl-facts">
          {item.intake ? (
            <div>
              <dt>{copy.intake}</dt>
              <dd>{item.intake}</dd>
            </div>
          ) : null}
          {item.look ? (
            <div>
              <dt>{copy.look}</dt>
              <dd>{item.look}</dd>
            </div>
          ) : null}
        </dl>
        <p>{copy.range(item.min, item.max)}</p>
        {item.known ? null : <p>{copy.noColor}</p>}
        <p>{copy.findFiling}</p>
        <p>{copy.pictures}</p>
      </details>
    </div>
  );
}
