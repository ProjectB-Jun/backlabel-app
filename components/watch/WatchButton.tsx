"use client";

import { useEffect, useState } from "react";
import { WATCH_COPY } from "@/lib/copy";
import { describeNews } from "./news";
import { newRecords, type WatchRecord } from "./saved";
import { current, save, useWatch } from "./useWatch";

export interface WatchButtonProps {
  slug: string;
  records: readonly WatchRecord[];
  /** 이 이름에 이어진 회사의 수. */
  companies: number;
}

/** 이름 하나를 지켜보는 단추. 지켜보는 이름의 화면을 열면 새로 찾은 기록을 알리고, 지금 기록까지 본 것으로 바꿔요. */
export function WatchButton({ slug, records, companies }: WatchButtonProps) {
  const saved = useWatch();
  const [failed, setFailed] = useState(false);
  // 화면을 연 때까지 본 것. 아래에서 본 것으로 바꾼 뒤에도 무엇이 새로운지 알려면 따로 들고 있어야 해요.
  const [before] = useState(() => (typeof window === "undefined" ? undefined : current()[slug]));
  const watching = saved?.[slug] !== undefined;

  // 화면을 열 때만 하고, 다른 탭이 고친 것에는 답하지 않아요. 탭끼리 서로 고치기를 되풀이하지 않게 해요.
  useEffect(() => {
    const now = current();
    const seen = now[slug];
    const fresh = seen ? newRecords(seen, records) : [];
    if (seen && fresh.length > 0) save({ ...now, [slug]: [...seen, ...fresh.map(({ key }) => key)] });
  }, [slug, records]);

  const toggle = () => {
    const { [slug]: seen, ...others } = current();
    setFailed(!save(seen ? others : { ...others, [slug]: records.map(({ key }) => key) }));
  };
  const news = watching && before ? newRecords(before, records) : [];
  const status = () => {
    if (failed) return WATCH_COPY.failed;
    if (!watching) return null;
    return news.length > 0 ? WATCH_COPY.found(describeNews(news, companies)) : WATCH_COPY.saved;
  };
  return (
    <div className="bl-watch">
      {watching ? null : <p>{WATCH_COPY.body}</p>}
      <p role="status">{status()}</p>
      <button type="button" className="bl-action" data-variant={watching ? "plain" : "solid"} disabled={saved === null} onClick={toggle}>
        {watching ? WATCH_COPY.stop : WATCH_COPY.start}
      </button>
    </div>
  );
}
