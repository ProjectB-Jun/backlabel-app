import type { Metadata } from "next";
import { MyPill } from "@/components/pill";
import { MINE_PAGE, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata(MINE_PAGE);

/** 지금 드시는 알을 맞추는 화면. 자료를 읽지 않아서 언제 열어도 같아요. */
export default function MinePage() {
  return (
    <main>
      <MyPill />
    </main>
  );
}
