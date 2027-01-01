import type { Metadata } from "next";
import { PageIntro, SourceAttribution, Wall } from "@/components";
import { DrawByWeight, MissingPills, PickBar } from "@/components/pill";
import { TRAY_COPY } from "@/lib/copy";
import { DRAW_PAGE, pageCatalog, pageMetadata } from "@/lib/seo";
import { homeTray } from "@/lib/snapshot";
import { sourceOf } from "../pills/TrayScreen";
import { missingItems } from "../tray-view";

export const revalidate = 600;

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata((await pageCatalog.get(DRAW_PAGE.ref)) ?? DRAW_PAGE);
}

/** 목록에 없는 제품의 알을 통에 적힌 무게로 그려 보는 화면. */
export default async function Draw() {
  const { tray } = await homeTray();
  const { title, body } = TRAY_COPY.draw;
  return (
    <main>
      <Wall>
        <PageIntro title={title} lead={body} />
      </Wall>
      <DrawByWeight />
      {tray ? (
        <>
          <MissingPills items={missingItems(tray)} />
          <SourceAttribution {...sourceOf(tray)} folded />
        </>
      ) : null}
      <PickBar />
    </main>
  );
}
