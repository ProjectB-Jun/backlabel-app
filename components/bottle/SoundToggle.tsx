"use client";

import { useSyncExternalStore } from "react";
import { BOTTLE_COPY } from "@/lib/copy";
import { SoundIcon } from "./icons";
import { setSoundOn, soundOn, watchSound } from "./sound";
import { useDrawn } from "./useBottleView";

/** 약통 소리를 끄고 켜는 단추. 소리 나는 통이 화면에 있을 때만 보여요. 그림은 지금 상태, 글은 누르면 될 일이에요. */
export function SoundToggle() {
  const drawn = useDrawn();
  const on = useSyncExternalStore(watchSound, soundOn, () => true);
  if (!drawn || typeof AudioContext === "undefined") return null;
  return (
    <button type="button" className="bl-sound" onClick={() => setSoundOn(!on)}>
      <SoundIcon on={on} />
      {on ? BOTTLE_COPY.muteSound : BOTTLE_COPY.playSound}
    </button>
  );
}
