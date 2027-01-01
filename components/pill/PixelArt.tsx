import { memo } from "react";
import { SHINE, pillSprite, spritePaths, tonesOf, type DrawnPill, type ScenePalette, type Sprite, sizeOf } from "@/lib/pill";
import { cells } from "./cells";

/** 도트 그림 하나. 뜻은 곁의 글이 전하므로 화면 읽기 도구에는 들리지 않아요. */
export function PixelArt({ sprite, colors }: { sprite: Sprite; colors: ScenePalette }) {
  const [l, w] = [sprite[0].length, sprite.length];
  return (
    <svg className="bl-px" viewBox={`0 0 ${l} ${w}`} shapeRendering="crispEdges" aria-hidden="true" focusable="false" style={cells({ l, w })}>
      {spritePaths(sprite).map(({ cell, d }) => (
        <path key={cell} fill={colors[cell]} d={d} />
      ))}
    </svg>
  );
}

const upper = (colors: ScenePalette) => Object.fromEntries(Object.entries(colors).map(([cell, color]) => [cell.toUpperCase(), color]));

/** 신고에서 읽은 값으로 그린 알. 대문자 칸은 캡슐의 윗통이에요. */
export const PillArt = memo(function PillArt({ pill }: { pill: DrawnPill }) {
  const { form, mg, color, tone, clear, cap, reportNo } = pill;
  const { length, width } = sizeOf(form, mg);
  const body = { ...tonesOf(color, tone), w: SHINE };
  const top = cap ? { ...tonesOf(cap), w: SHINE } : body;
  return <PixelArt sprite={pillSprite({ form, length, width, clear, seed: reportNo })} colors={{ ...body, ...upper(top) }} />;
});
