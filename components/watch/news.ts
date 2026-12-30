import { WATCH_COPY } from "@/lib/copy";
import type { WatchRecord } from "./saved";

/**
 * 새로 찾은 기록을 누구의 것인지 나눠 적어요. 회사의 기록을 이 이름의 기록처럼 적지 않고, 회사가 여럿이면
 * 몇 곳의 기록인지 적어요. 한 곳뿐이면 그 이름을 적어요(docs/design-rules.md 8절).
 */
export function describeNews(fresh: readonly WatchRecord[], companies: number): string {
  const { news } = WATCH_COPY;
  const own = fresh.filter((record) => record.own);
  const ofCompany = fresh.filter((record) => !record.own);
  const recalls = ofCompany.filter(({ kind }) => kind === "recall").length;
  const penalties = ofCompany.length - recalls;
  const counts = [...(recalls > 0 ? [news.recalls(recalls)] : []), ...(penalties > 0 ? [news.penalties(penalties)] : [])];
  const places = new Map(ofCompany.map(({ place, placeName }) => [place, placeName]));
  const [only] = places.values();
  const where = (records: string) => (places.size === 1 && only ? news.atCompany(only, records) : news.atPlaces(places.size, records));
  return [
    ...(own.length > 0 ? [news.ofName(news.recalls(own.length))] : []),
    ...(counts.length === 0 ? [] : companies > 1 ? [where(counts.join(", "))] : counts.map(news.ofCompany)),
  ].join(", ");
}
