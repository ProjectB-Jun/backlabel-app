"use client";

import { useState } from "react";
import { ASK_COPY } from "@/lib/copy";
import { copyLink, shareLink, type ShareResult } from "./share";

/** 보내기와 복사 단추. 복사도 막혔으면 주소를 그대로 보여 줘요. `path`는 이 사이트 안의 주소예요. */
export function ShareButtons({ label, title, text, path }: { label: string; title: string; text: string; path: string }) {
  const [result, setResult] = useState<ShareResult | null>(null);
  const [url, setUrl] = useState("");
  const run = async (send: (url: string) => Promise<ShareResult>) => {
    const full = new URL(path, window.location.origin).href;
    setUrl(full);
    setResult(await send(full));
  };
  return (
    <div className="bl-share">
      <button type="button" className="bl-action" data-variant="solid" onClick={() => run((full) => shareLink({ title, text, url: full }))}>
        {label}
      </button>
      <button type="button" className="bl-action" data-variant="plain" onClick={() => run(copyLink)}>
        {ASK_COPY.send.copy}
      </button>
      <p role="status">
        {result === "copied" ? ASK_COPY.send.copied : null}
        {result === "failed" ? (
          <>
            {ASK_COPY.send.manual} <span className="bl-share__url">{url}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}
