import type { Metadata } from "next";
import { PILLS_PAGE, pageCatalog, pageMetadata } from "@/lib/seo";
import { homeTray } from "@/lib/snapshot";
import { trayScreen } from "./TrayScreen";

/** 10분마다 새로 그려요. 저장본은 하루에 몇 번만 바뀌어요. */
export const revalidate = 600;

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata((await pageCatalog.get(PILLS_PAGE.ref)) ?? PILLS_PAGE);
}

/** 꿀꺽의 첫 화면: AI가 추천한 영양제의 알을 어림한 실제 크기로 놓은 쟁반. */
export default async function Pills() {
  return trayScreen(await homeTray(), { kind: null, page: 1 });
}
