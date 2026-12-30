import Link from "next/link";
import type { ReactNode } from "react";
import { CHANGE_COPY } from "@/lib/copy";
import { ScreenNotice } from "./ScreenStatus";
import { SourceAttribution, type SourceProps } from "./SourceAttribution";
import { WeekChange } from "./WeekChange";

export interface RankedItem {
  /** 목록 안에서 겹치지 않는 값. 보통 GenRank 개체 ID. */
  id: string;
  rank: number;
  name: string;
  /** 이름 오른쪽에 적는 값(이미 표기를 마친 글). */
  value?: string;
  /** 이 사이트 안에서 그 항목을 따로 여는 주소. */
  href?: string;
  /** 이름 아래 한 줄. */
  meta?: ReactNode;
  /** 그 아래 굵게 한 줄. 찾은 기록이 있을 때만 적어요. */
  record?: string;
  /** 지난주 순위. 지난주 저장본이 없으면 null, 칸을 아예 빼려면 넣지 않아요. */
  previousRank?: number | null;
  /** 항목마다 원본 페이지가 다르면 여기에. 목록 전체 근거 줄은 따로 받아요. */
  source?: SourceProps;
}

export interface RankedListProps {
  /** 화면 읽기 도구가 읽는 목록 이름. */
  label: string;
  items: readonly RankedItem[];
  /** 목록 전체의 근거. 없으면 그릴 수 없어요. */
  source: SourceProps;
  /** 항목이 없을 때 안내 아래 둘 다른 것을 고르는 링크. 반드시 받아요. */
  emptyAction: ReactNode;
}

/**
 * 순위 목록. 카드를 늘어놓지 않고 이름과 값을 한 줄씩 적어요.
 * 항목이 없으면 빈 칸을 남기지 않고 빈 결과 안내를 보여 줘요.
 */
export function RankedList({ label, items, source, emptyAction }: RankedListProps) {
  if (items.length === 0) {
    return <ScreenNotice status="empty" weekStart={source.weekStart} action={emptyAction} />;
  }
  return (
    <div className="bl-list">
      <ol className="bl-rank-list" aria-label={label}>
        {items.map((item) => (
          <li key={item.id} className="bl-rank-list__item">
            <span className="bl-rank-list__rank">{CHANGE_COPY.rank(item.rank)}</span>
            <div className="bl-rank-list__body">
              <div className="bl-row">
                <span className="bl-rank-list__name">{item.href ? <Link href={item.href}>{item.name}</Link> : item.name}</span>
                {item.value ? <span className="bl-row__value">{item.value}</span> : null}
              </div>
              {item.meta ? <span className="bl-rank-list__meta">{item.meta}</span> : null}
              {item.record ? <span className="bl-rank-list__record">{item.record}</span> : null}
              {item.previousRank !== undefined ? (
                <WeekChange kind="rank" current={item.rank} previous={item.previousRank} />
              ) : null}
              {item.source ? <SourceAttribution {...item.source} /> : null}
            </div>
          </li>
        ))}
      </ol>
      <SourceAttribution {...source} />
    </div>
  );
}
