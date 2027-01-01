import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { SampleNote, SiteFooter, SiteHeader, THEME_COLOR } from "@/components";
import { SCALE_SCRIPT } from "@/components/pill/scale";
import { SITE_COPY } from "@/lib/copy";
import { TITLE_SEPARATOR, rootMetadata } from "@/lib/seo";
import { sampleDir } from "@/lib/snapshot";
import "./globals.css";

// 절대 주소 기준, 설명, 색인 허용, 기본 공유 그림은 lib/seo/의 rootMetadata()가 채워요.
// 페이지별 제목과 설명은 각 페이지가 lib/seo/의 함수로 더해요.
export const metadata: Metadata = {
  ...rootMetadata(),
  title: {
    default: SITE_COPY.name,
    template: `%s${TITLE_SEPARATOR}${SITE_COPY.name}`,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: THEME_COLOR,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // 아래 글이 화면을 그리기 전에 <html>에 1mm의 크기를 적어서, 서버가 보낸 것과 속성이 달라요.
    <html lang="ko" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: SCALE_SCRIPT }} />
        {sampleDir() ? <SampleNote /> : null}
        <SiteHeader />
        <div className="bl-shell">{children}</div>
        <SiteFooter />
      </body>
    </html>
  );
}
