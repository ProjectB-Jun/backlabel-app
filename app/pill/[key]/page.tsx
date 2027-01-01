import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionLink, BrandHeading, ScreenNotice, SourceAttribution, Wall } from "@/components";
import { PickBar, PillFacts, PillFit, PillScene, TrayStatus } from "@/components/pill";
import { TRAY_COPY, TRAY_STATUS_COPY } from "@/lib/copy";
import { kindCounts } from "@/lib/pill";
import { notFoundMetadata, pageCatalog, pageMetadata, parsePageSegments } from "@/lib/seo";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import { homeShelf, homeTray } from "@/lib/snapshot";
import { checkedSources } from "../../shelf-view";
import { pillItems, questionLinks, toSpot, trayHref } from "../../tray-view";

/** 처음 열 때 그려 두고 10분마다 새로 그려요. */
export const revalidate = 600;
export const generateStaticParams = () => [];

interface Props {
  params: Promise<{ key: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const ref = parsePageSegments(["pill", (await params).key]);
  const page = ref && (await pageCatalog.get(ref));
  return page ? pageMetadata(page) : notFoundMetadata();
}

/** 알 하나: 어림한 실제 크기로 놓고, 지금 드시는 알과 대 보고, 담아요. 아래에 신고한 회사와 기록이 있어요. */
export default async function Pill({ params }: Props) {
  const [{ status, tray }, { shelf }, { key }] = await Promise.all([homeTray(), homeShelf(), params]);
  // 저장 공간을 읽지 못한 것을 없는 알이라고 하지 않아요. 앞서 그린 화면이 있으면 그 화면이 계속 나와요.
  if (status === "error") throw new Error("tray unreadable");
  if (!tray) {
    return (
      <main>
        <TrayStatus status="collecting">
          <p>
            <ActionLink href={SINGLE_PAGES.home}>{TRAY_STATUS_COPY.companies}</ActionLink>
          </p>
        </TrayStatus>
      </main>
    );
  }
  const items = pillItems(tray, shelf);
  const item = items.find(({ reportNo }) => reportNo === key);
  if (!item) notFound();
  const pill = toSpot(item);
  const copy = TRAY_COPY.pill;
  const hasKind = kindCounts(items).some(({ kind }) => kind === item.kind);
  return (
    <main>
      <Wall>
        <BrandHeading name={item.name} />
        {status === "stale" ? <ScreenNotice status="stale" weekStart={tray.weekStart} /> : null}
        <PillScene pill={pill} />
      </Wall>
      <PillFit pill={pill} />
      <PillFacts item={item} questions={questionLinks(tray)} />
      <div className="bl-foot">
        <p>
          {TRAY_COPY.board.estimate} <Link href={SINGLE_PAGES.how}>{TRAY_COPY.board.how}</Link>
        </p>
        <p className="bl-desk-only">{TRAY_COPY.board.desk}</p>
        <p>{TRAY_COPY.care}</p>
        <p>
          <Link href={trayHref({ kind: hasKind ? item.kind : null, page: 1 })}>{hasKind ? copy.more(TRAY_COPY.kinds[item.kind]) : copy.moreAll}</Link>
        </p>
        <SourceAttribution weekStart={tray.weekStart} sourceUrl={item.entityUrl} kind="entity" external={shelf ? checkedSources(shelf) : [{ ...tray.reports, recordId: "dataset" }]} folded />
      </div>
      <PickBar />
    </main>
  );
}
