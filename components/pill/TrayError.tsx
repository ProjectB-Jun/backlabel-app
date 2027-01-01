"use client";

import { TRAY_STATUS_COPY } from "@/lib/copy";
import { TrayStatus } from "./TrayStatus";

/** 저장 공간을 읽지 못하는 동안, 아직 그려 둔 적 없는 쟁반이나 알의 화면을 처음 열면 나와요. */
export function TrayError() {
  return (
    <main>
      <TrayStatus status="error">
        <p>
          <button type="button" className="bl-action" onClick={() => window.location.reload()}>
            {TRAY_STATUS_COPY.retry}
          </button>
        </p>
      </TrayStatus>
    </main>
  );
}
