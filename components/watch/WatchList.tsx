"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { WATCH_COPY } from "@/lib/copy";
import { WeekChange } from "../WeekChange";
import { describeNews } from "./news";
import { newRecords, type WatchRecord } from "./saved";
import { current, save, useWatch } from "./useWatch";

/**
 * 어디까지 찾아봤는지. 모두 끝까지(`all`), 몇 곳만이거나 끝까지는 아님(`part`), 맞는 회사인지 확인 전(`waiting`),
 * 회사를 찾지 못함(`none`), 회사를 가릴 수 없음(`unsure`)이에요.
 */
export type Lookup = "all" | "part" | "waiting" | "none" | "unsure";

export interface WatchItem {
  slug: string;
  name: string;
  href: string;
  rank: number;
  previousRank: number | null;
  records: readonly WatchRecord[];
  companies: number;
  lookup: Lookup;
}

/** 새 기록이 없는 것, 몇 곳만 찾아본 것, 찾아보지 못한 것을 섞지 않아요. */
function News({ item, seen }: { item: WatchItem; seen: readonly string[] }) {
  const { list, found } = WATCH_COPY;
  const news = newRecords(seen, item.records);
  if (news.length === 0) return <p>{list.quiet[item.lookup]}</p>;
  return (
    <>
      <p className="bl-watch__new">{found(describeNews(news, item.companies))}</p>
      {item.lookup === "part" ? <p>{list.partly}</p> : null}
    </>
  );
}

/** 지켜보는 이름마다 지난번 본 뒤로 달라진 것. `children`은 목록이 있을 때 붙이는 근거 줄이에요. */
export function WatchList({ items, children }: { items: readonly WatchItem[]; children: ReactNode }) {
  const saved = useWatch() ?? {};
  const { list } = WATCH_COPY;
  const shown = items.flatMap((item) => (saved[item.slug] ? [{ item, seen: saved[item.slug] }] : []));
  const gone = Object.keys(saved).filter((slug) => !items.some((item) => item.slug === slug));
  if (shown.length + gone.length === 0) return <p>{list.empty}</p>;
  const drop = () => save(Object.fromEntries(Object.entries(current()).filter(([slug]) => !gone.includes(slug))));
  return (
    <div className="bl-watch">
      {shown.length > 0 ? (
        <>
          <ul className="bl-moves">
            {shown.map(({ item, seen }) => (
              <li key={item.slug}>
                <Link href={item.href}>{item.name}</Link>
                <News item={item} seen={seen} />
                <div>
                  <WeekChange kind="rank" current={item.rank} previous={item.previousRank} />
                </div>
              </li>
            ))}
          </ul>
          {children}
        </>
      ) : null}
      {gone.length > 0 ? (
        <>
          <p>{list.gone(gone.length)}</p>
          <button type="button" className="bl-action" data-variant="plain" onClick={drop}>
            {list.drop}
          </button>
        </>
      ) : null}
    </div>
  );
}
