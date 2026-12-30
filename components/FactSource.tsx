import type { Fact, GenRankEvidence, SourcePageKind } from "@/lib/contracts";
import { SOURCE_COPY, formatKstDateTime } from "@/lib/copy";
import { SourceAttribution } from "./SourceAttribution";
import { DerivedTag } from "./SourcedFigure";

/** 같은 측정 주와 원본 주소의 근거는 한 번만 적어요. 최근 측정 주가 앞에 와요. */
export function orderEvidence(evidence: readonly GenRankEvidence[]): GenRankEvidence[] {
  const seen = new Set<string>();
  return [...evidence]
    .sort((a, b) => (a.weekStart < b.weekStart ? 1 : a.weekStart > b.weekStart ? -1 : 0))
    .filter((e) => {
      const key = `${e.weekStart} ${e.sourceUrl}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/**
 * 사실 한 건의 근거. 가장 최근 측정 주의 근거 줄은 늘 보이게
 * 두고 외부 기록은 같은 줄에 이어 적어요. 다른 측정 주의 GenRank 근거(지난주 대비 등)는
 * "근거 더 보기"를 펼치면 보여요. 펼치기는 스크립트 없이 돌아요.
 */
export function FactSource({ fact, kind }: { fact: Fact<unknown>; kind?: SourcePageKind }) {
  const ordered = orderEvidence(fact.evidence.genrank);
  const [primary, ...rest] = ordered;
  return (
    <div className="bl-list">
      {fact.derived ? (
        <p>
          <DerivedTag />
        </p>
      ) : null}
      <SourceAttribution
        weekStart={primary.weekStart}
        sourceUrl={primary.sourceUrl}
        kind={kind}
        external={fact.evidence.external}
      />
      {rest.length > 0 ? (
        <details className="bl-evidence">
          <summary>{SOURCE_COPY.moreEvidence}</summary>
          <ul className="bl-evidence__list">
            {ordered.map((e) => (
              <li key={`${e.weekStart} ${e.sourceUrl}`}>
                <SourceAttribution weekStart={e.weekStart} sourceUrl={e.sourceUrl} kind={kind} />
                <span className="bl-tabular">{SOURCE_COPY.fetchedAt(formatKstDateTime(e.fetchedAt))}</span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
