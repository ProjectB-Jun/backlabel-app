import type { Sprite } from "./sprite";

/** 알 곁에 두는 그림과 색. 통은 크기를 재는 그림이 아니라, 알이 어디서 나왔는지 알리는 그림이에요. 상표는 그리지 않아요. */

/** 거꾸로 든 통. 라벨은 비워 둬요. */
export const BOTTLE_SPRITE: Sprite = [
  "ollllllllllllllllllo",
  "olwwwwwwwwwwwwwwlllo",
  "ollllllllllllllllllo",
  "ohbbbbbbbbbbbbbbbsso",
  "ohbbbbbbbbbbbbbbbsso",
  ".ohbbbbbbbbbbbbbsso.",
  "..oobbbbbbbbbbssoo..",
  "...oooooooooooooo...",
  "...ohbbbbbbbbbsso...",
  "...osssssssssssso...",
  "...ohbbbbbbbbbsso...",
  "...osssssssssssso...",
  "..ohbbbbbbbbbbbsso..",
  "..okkkkkkkkkkkkkko..",
  "...oooooooooooooo...",
];

export type ScenePalette = Readonly<Record<string, string>>;
export const COIN_COLORS: ScenePalette = { o: "#5d666e", s: "#9aa4ab", b: "#c6ced3", h: "#e6ebed" };
export const BOTTLE_COLORS: ScenePalette = { o: "#4c5660", s: "#c3cdd2", b: "#eef2f2", h: "#ffffff", l: "#b9c9d4", k: "#4f5a66", w: "#ffffff" };
/**
 * 쟁반의 바탕, 1cm마다 찍는 점, 테의 두 색. 약통을 놓은 책상과 기록 판의 나무색이에요. 스타일(app/globals.css)과 쟁반 무늬
 * 그림도 같은 값을 써요.
 */
export const TRAY_COLORS = { tray: "#efede7", dot: "#e2d1b6", rim: "#e2d1b6", rimDark: "#b99d73" } as const;
/** 캡슐의 반짝임. */
export const SHINE = "#ffffff";

/** 가루나 액의 모양 그림. 얼마나 큰지 신고에 없어서 크기를 재는 그림이 아니에요. */
export const PACKET_SPRITES: Readonly<Record<"powder" | "liquid", Sprite>> = {
  powder: [
    "ooooooooooooooooooooooooo.....",
    "ohohhhhhhhhhhhhhhhhhhhhho.....",
    "obobbbbbbbbbbbbbbbbbbbbo...c..",
    "obobbbbbbcccbbbbbbbbbbbo.c...c",
    "obobbbbbcccccbbbbbbbbbo.cc.c..",
    "obobbbbbcccccbbbbbbbbo.c.cc.c.",
    "obobbbbbbcccbbbbbbbbbo..c...c.",
    "osossssssssssssssssssso.......",
    "ooooooooooooooooooooooo.......",
  ],
  liquid: [
    "ooooooooooooooooooooooooo.....",
    "ohohhhhhhhhhhhhhhhhhhhhho.....",
    "obobbbbbbbbcbbbbbbbbbbbo.cc...",
    "obobbbbbbbcccbbbbbbbbbbo.ccc..",
    "obobbbbbbcccccbbbbbbbbo...ccc.",
    "obobbbbbbcccccbbbbbbbo.....cc.",
    "obobbbbbbbcccbbbbbbbbo........",
    "osossssssssssssssssssso.......",
    "ooooooooooooooooooooooo.......",
  ],
};
export const PACKET_COLORS: Readonly<Record<"powder" | "liquid", ScenePalette>> = {
  powder: { o: "#7a858f", s: "#cbd4d9", b: "#f0f3f3", h: "#ffffff", c: "#f4e9bf" },
  liquid: { o: "#7a858f", s: "#cbd4d9", b: "#f0f3f3", h: "#ffffff", c: "#b27133" },
};
