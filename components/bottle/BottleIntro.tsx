"use client";

import { PageIntro } from "../Layout";
import { useFlat } from "./useBottleView";

interface IntroText {
  title: string;
  hint: string;
}

/**
 * 약통 선반 위의 안내. 3D 통을 그리지 못하는 기기에서는 돌릴 통이 없어서 `flat`의 말로 바꿔요.
 * 서버가 보내는 HTML에는 늘 `title`과 `hint`가 들어 있어요.
 */
export function BottleIntro({ title, hint, lead, flat }: IntroText & { lead: string; flat: IntroText }) {
  const shown = useFlat() ? flat : { title, hint };
  return <PageIntro title={shown.title} lead={lead} hint={shown.hint} />;
}
