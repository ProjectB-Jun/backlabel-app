import type { Metadata } from "next";
import Link from "next/link";
import {
  BottleIntro,
  BottleShelf,
  PageIntro,
  Panel,
  RankedList,
  ScreenNotice,
  Section,
  SourceAttribution,
  Wall,
  WatchList,
  WeekChange,
  type SourceProps,
} from "@/components";
import { HOME_COPY, SITE_COPY, WATCH_COPY } from "@/lib/copy";
import { HOME, HOME_PAGE, pageCatalog, pageMetadata } from "@/lib/seo";
import { homeShelf, trayIfReadable } from "@/lib/snapshot";
import {
  BOTTLE_COUNT,
  brandHref,
  checkedSources,
  movedEntries,
  namedEntries,
  nonEmpty,
  toBottle,
  toRanked,
  toWatch,
} from "./shelf-view";
import { pillHrefs } from "./tray-view";

/** 10분마다 새로 그려요. 저장본은 하루에 몇 번만 바뀌어요. */
export const revalidate = 600;

const MOVED_COUNT = 5;

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata((await pageCatalog.get(HOME)) ?? HOME_PAGE);
}

export default async function Home() {
  const [{ status, shelf }, tray] = await Promise.all([homeShelf(), trayIfReadable()]);
  // 쟁반을 읽지 못해도 이 화면은 그대로예요. 알을 대 보는 단추만 빠져요.
  const pills = tray ? pillHrefs(tray) : new Map<string, string>();
  const bottles = shelf && nonEmpty(namedEntries(shelf).slice(0, BOTTLE_COUNT).map((entry) => ({ ...toBottle(entry), pillHref: pills.get(entry.name) })));
  if (!shelf || !bottles) {
    return (
      <main>
        <Wall>
          <PageIntro title={HOME_COPY.title} lead={HOME_COPY.leadNoData} />
          <ScreenNotice status={status === "empty" ? "collecting" : "error"} weekStart={null} />
        </Wall>
      </main>
    );
  }

  const { category, entries, weekStart } = shelf;
  const ranking: SourceProps = { weekStart, sourceUrl: category.sourceUrl, kind: "category" };
  const moved = movedEntries(namedEntries(shelf), MOVED_COUNT);
  return (
    <main>
      <Wall>
        <BottleIntro
          title={HOME_COPY.title}
          hint={HOME_COPY.hint}
          lead={HOME_COPY.lead(category.name, bottles.length)}
          flat={HOME_COPY.flat}
        />
        {status === "stale" ? <ScreenNotice status="stale" weekStart={weekStart} /> : null}
        <BottleShelf
          label={HOME_COPY.shelfLabel(bottles.length)}
          items={bottles}
          source={{ ...ranking, external: checkedSources(shelf) }}
        />
      </Wall>
      <Section title={WATCH_COPY.list.title}>
        <WatchList items={namedEntries(shelf).map(toWatch)}>
          <SourceAttribution {...ranking} external={checkedSources(shelf)} folded />
        </WatchList>
      </Section>
      <Panel tone="mint" title={HOME_COPY.moved.title}>
        {moved.length > 0 ? (
          <ul className="bl-moves">
            {moved.map((entry) => (
              <li key={entry.id}>
                <Link href={brandHref(entry)}>{entry.name}</Link>
                <div>
                  <WeekChange kind="rank" current={entry.rank} previous={entry.previousRank} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>{HOME_COPY.moved.none}</p>
        )}
        <SourceAttribution {...ranking} />
      </Panel>
      <Section title={HOME_COPY.list.title} description={HOME_COPY.list.description(category.name, entries.length)}>
        <RankedList
          label={HOME_COPY.list.label}
          items={entries.map(toRanked)}
          source={ranking}
          emptyAction={<Link href="/">{SITE_COPY.notFound.action}</Link>}
        />
      </Section>
      <p className="bl-fine">{HOME_COPY.bottleNote}</p>
    </main>
  );
}
