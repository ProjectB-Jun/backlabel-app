import type { Metadata } from "next";
import { SourceAttribution } from "@/components";
import { SendPills } from "@/components/pill";
import { SEND_PAGE, pageMetadata } from "@/lib/seo";
import { homeTray } from "@/lib/snapshot";
import { sourceOf } from "../pills/TrayScreen";
import { pillItems, toSpot } from "../tray-view";

export const revalidate = 600;
export const metadata: Metadata = pageMetadata(SEND_PAGE);

/** 담은 알을 보고 부모님께 묻는 링크를 보내는 화면. 받는 분의 화면은 `/ask/<알>`이에요. */
export default async function Send() {
  const { tray } = await homeTray();
  return (
    <main>
      <SendPills items={tray ? pillItems(tray).map(toSpot) : []} />
      {tray ? <SourceAttribution {...sourceOf(tray)} folded /> : null}
    </main>
  );
}
