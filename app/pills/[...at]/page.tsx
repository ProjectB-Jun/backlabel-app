import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { kindCounts } from "@/lib/pill";
import { PILLS_PAGE, absoluteUrl, notFoundMetadata, pageCatalog, pageMetadata } from "@/lib/seo";
import { homeTray } from "@/lib/snapshot";
import { pillItems, readTrayAt, trayHref } from "../../tray-view";
import { trayScreen } from "../TrayScreen";

/** 처음 열 때 그려 두고 10분마다 새로 그려요. */
export const revalidate = 600;
export const generateStaticParams = () => [];

interface Props {
  params: Promise<{ at: string[] }>;
}

async function find(params: Props["params"]) {
  const view = await homeTray();
  // 저장 공간을 읽지 못한 것을 없는 주소라고 하지 않아요. 앞서 그린 화면이 있으면 그 화면이 계속 나와요.
  if (view.status === "error") throw new Error("tray unreadable");
  const kinds = view.tray ? kindCounts(pillItems(view.tray)) : [];
  const at = readTrayAt((await params).at.map(decodeURIComponent), kinds);
  return at && { view, at };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await find(params);
  if (!found) return notFoundMetadata();
  const { at } = found;
  const page = at.kind === null ? PILLS_PAGE : await pageCatalog.get({ unit: "kind", key: at.kind });
  if (!page) return notFoundMetadata();
  const metadata = pageMetadata(page);
  return at.page === 1 ? metadata : { ...metadata, alternates: { canonical: absoluteUrl(trayHref(at)) } };
}

/** 종류마다 나눈 쟁반과 다음 쪽. */
export default async function KindTray({ params }: Props) {
  const found = await find(params);
  return (found && trayScreen(found.view, found.at)) ?? notFound();
}
