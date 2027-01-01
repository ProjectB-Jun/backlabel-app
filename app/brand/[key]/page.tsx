import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  BottleStage,
  BrandHeading,
  MakerCheck,
  NameForks,
  OfficialLookups,
  Panel,
  RecordRoute,
  RecordStep,
  ScreenNotice,
  SourceAttribution,
  Wall,
  WatchButton,
  WeekChange,
} from "@/components";
import { NamePills } from "@/components/pill";
import type { Shelf, ShelfEntry } from "@/lib/contracts";
import { BRAND_COPY, CHECK_COPY, TRAY_COPY, WATCH_COPY } from "@/lib/copy";
import { notFoundMetadata, pageCatalog, pageMetadata, parsePageSegments } from "@/lib/seo";
import { homeShelf, trayIfReadable } from "@/lib/snapshot";
import { confirmedFirst, namedEntries, nonEmpty, siblings, toBottle, watchRecords } from "../../shelf-view";
import { pillItems, toSpot } from "../../tray-view";
import { makerAnswers } from "./maker-answers";
import { Digest, MakerSteps, NoMaker, splitMakers } from "./MakerSteps";

/** 처음 열 때 그려 두고 10분마다 새로 그려요. */
export const revalidate = 600;
export const generateStaticParams = () => [];

interface Props {
  params: Promise<{ key: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ref = parsePageSegments(["brand", (await params).key]);
  const page = ref && (await pageCatalog.get(ref));
  return page ? pageMetadata(page) : notFoundMetadata();
}

async function find(params: Props["params"]): Promise<{ stale: boolean; shelf: Shelf; entry: ShelfEntry }> {
  const ref = parsePageSegments(["brand", (await params).key]);
  const { status, shelf } = await homeShelf();
  const entry = ref && "key" in ref && shelf && namedEntries(shelf).find((item) => item.slug === ref.key);
  if (!shelf || !entry) notFound();
  return { stale: status === "stale", shelf, entry };
}

export default async function Brand({ params }: Props) {
  const { stale, shelf, entry } = await find(params);
  const makers = confirmedFirst(entry.makers);
  const related = nonEmpty(siblings(shelf, entry));
  const [openMakers, foldedMakers] = splitMakers(makers);
  const tray = await trayIfReadable();
  const pills = tray ? pillItems(tray).filter(({ said }) => said === entry.name).slice(0, 3).map(toSpot) : [];
  return (
    <main>
      <Wall>
        <BrandHeading name={entry.name} />
        {stale ? <ScreenNotice status="stale" weekStart={shelf.weekStart} /> : null}
        <BottleStage item={toBottle(entry)} category={shelf.topicName} />
      </Wall>

      <RecordRoute continues={related !== null}>
        {makers.length > 0 ? (
          <Digest makers={makers} />
        ) : (
          <NoMaker name={entry.name} topic={shelf.topicName} unsure={entry.unsure} checked={shelf.checked} />
        )}
        {makers.length > 0 ? (
          <RecordStep>
            <h2>{CHECK_COPY.title}</h2>
            <p>{CHECK_COPY.body}</p>
            <MakerCheck answers={makerAnswers(makers)} />
          </RecordStep>
        ) : null}
        {pills.length > 0 ? (
          <RecordStep>
            <h2>{TRAY_COPY.name.title}</h2>
            <p>{TRAY_COPY.name.body}</p>
            <NamePills items={pills} />
          </RecordStep>
        ) : null}
        <RecordStep>
          <h2>{BRAND_COPY.rank.title(entry.rank)}</h2>
          <p>{BRAND_COPY.rank.body(shelf.category.name)}</p>
          <p>
            <WeekChange kind="rank" current={entry.rank} previous={entry.previousRank} />
          </p>
          <SourceAttribution weekStart={shelf.weekStart} sourceUrl={entry.sourceUrl} kind="entity" />
        </RecordStep>
        <MakerSteps name={entry.name} topic={shelf.topicName} makers={openMakers} more={foldedMakers} checked={shelf.checked} />
        <RecordStep>
          <h2>{WATCH_COPY.title}</h2>
          <WatchButton key={entry.slug} slug={entry.slug} records={watchRecords(entry)} companies={makers.length} />
        </RecordStep>
      </RecordRoute>
      {related ? <NameForks names={related} /> : null}

      {makers.length > 0 ? (
        <Panel tone="wall" title={BRAND_COPY.check.title}>
          <p>{BRAND_COPY.check.withMaker}</p>
          <h3>{BRAND_COPY.lookup.title}</h3>
          <OfficialLookups />
        </Panel>
      ) : null}
    </main>
  );
}
