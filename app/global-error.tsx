"use client";

import "./globals.css";
import { SITE_COPY, STATUS_COPY } from "@/lib/copy";

/**
 * 화면을 그리다 멈췄을 때(응답 코드 500). 저장 공간을 읽지 못하는 동안 아직 그려 둔 적 없는
 * 브랜드 화면을 처음 열면 나와요. 이미 그려 둔 화면은 이때도 그대로 나와요(lib/snapshot/index.ts).
 */
export default function GlobalError() {
  return (
    <html lang="ko">
      <body>
        <title>{SITE_COPY.name}</title>
        <div className="bl-shell">
          <main>
            <div className="bl-intro">
              <h1>{STATUS_COPY.error.title}</h1>
              <p>{STATUS_COPY.error.body}</p>
            </div>
            <p>
              {/* 화면이 멈춘 뒤라 Link 대신 문서를 새로 여는 링크를 써요. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a className="bl-action" href="/">
                {SITE_COPY.notFound.action}
              </a>
            </p>
          </main>
        </div>
      </body>
    </html>
  );
}
