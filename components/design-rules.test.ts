import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { BOTTLE_COLORWAYS, BOTTLE_PALETTE, DESK_COLOR, LABEL_BACK, LABEL_INK } from "./bottle/looks";
import { BOTTLE_COLORS as BOTTLE_SCENE, PILL_COLORS, TRAY_COLORS, tonesOf, type PillColor } from "@/lib/pill";
import { THEME_COLOR } from "./tokens";

/**
 * 디자인 규칙 자동 시험(docs/design-rules.md).
 * app/과 components/ 아래의 스타일과 공통 부품만 봐요. 문서는 보지 않아요.
 *
 * 검사는 `findStyleProblems`와 `findComponentProblems` 두 함수에 모았어요. 실제 파일에서
 * 문제가 없는지 보고, 일부러 규칙을 어긴 조각을 넣어 검사가 잡아내는지도 함께 봐요.
 */

const root = join(__dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

function listFiles(dir: string, pattern: RegExp): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)));
}

const STYLE_FILES = [...listFiles("app", /\.css$/), ...listFiles("components", /\.css$/)];
const COMPONENT_FILES = [
  "app/layout.tsx",
  ...listFiles("components", /\.(ts|tsx)$/).filter((f) => !/\.test\.tsx?$/.test(f)),
];

// docs/design-rules.md 4절의 화면 색 열 가지
export const PALETTE = {
  paper: "#ffffff",
  wall: "#dfe4e8",
  ink: "#30353b",
  muted: "#535a62",
  wood: "#e2d1b6",
  "wood-side": "#b99d73",
  butter: "#f2e4b8",
  desk: "#efede7",
  mint: "#cfe0d6",
  hairline: "#d3d8de",
} as const;

// 같은 절의 통 색 여섯 가지. 3D 통에만 써요.
const BOTTLE_COLORS = {
  sky: "#b9c9d4",
  butter: "#ead79c",
  pink: "#e3c0c4",
  mint: "#b3cabd",
  pearl: "#f1f2f0",
  slate: "#4f5a66",
};

// 여러 칸으로 늘어놓을 수 있는 단 한 곳, 약통 선반(3절).
const SHELF_SELECTOR = ".bl-shelf__list";
const SHELF_COLUMNS = /^repeat\([35], minmax\(0, 1fr\)\)$/;

// 브라우저에서 도는 부품은 맨 위의 두 칸, 약통, 지켜보기, 쟁반뿐이고, 색 값은 통의 색을 정하는 파일과 조명 파일에만 둬요.
const BROWSER_FILES = [
  "components/JumpLink.tsx",
  "components/SiteSwitch.tsx",
  "components/bottle/BottleIntro.tsx",
  "components/bottle/BottleShelf.tsx",
  "components/bottle/BottleStage.tsx",
  "components/bottle/SoundToggle.tsx",
  "components/bottle/useBottleView.ts",
  "components/pill/AnswerCard.tsx",
  "components/pill/AskPills.tsx",
  "components/pill/CardFit.tsx",
  "components/pill/DragSpot.tsx",
  "components/pill/DrawByWeight.tsx",
  "components/pill/KindStrip.tsx",
  "components/pill/MyPill.tsx",
  "components/pill/PickBar.tsx",
  "components/pill/PillFit.tsx",
  "components/pill/SendPills.tsx",
  "components/pill/ShareButtons.tsx",
  "components/pill/SpotMarks.tsx",
  "components/pill/TrayError.tsx",
  "components/pill/back.ts",
  "components/pill/stored.ts",
  "components/watch/WatchButton.tsx",
  "components/watch/WatchList.tsx",
  "components/watch/useWatch.ts",
];
const COLOR_FILES = ["components/tokens.ts", "components/bottle/looks.ts", "components/bottle/engine.ts"];

// 스타일에 까는 그림은 직접 만든 넷뿐이에요: 책상과 나무 판의 나뭇결, 쟁반의 1cm 점과 테.
const STYLE_IMAGE = 'url("../components/bottle/desk.webp")';
const STYLE_IMAGES = [STYLE_IMAGE, 'url("../components/plank.webp")', 'url("../components/pill/tray.svg")', 'url("../components/pill/rim.svg")'];
const withoutStyleImages = (value: string) => STYLE_IMAGES.reduce((left, image) => left.replace(image, " "), value);

// 규칙이 정한 예외(7절 "쟁반의 움직임", 3절 "쟁반과 알"): 끊어서 떨어지는 알, 기다리는 동안 흔들리는 통, 매끈한 점선.
const SLOW_ANIMATIONS = ["bl-drop 500ms steps(9, end) both", "bl-shake 500ms steps(1, end) infinite"];
const SMOOTH_SELECTOR = /^\.bl-ghost(\[data-shape="oval"\])?$/;

const ALLOWED_SPACING_PX = [0, 4, 8, 12, 16, 24, 32, 48];
const SPACE_SCALE_PX = [4, 8, 12, 16, 24, 32, 48];

const stripCssComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const stripTsComments = (code: string) =>
  code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/**
 * 선언(속성, 값, 선택자) 목록. 중괄호 블록마다 세미콜론으로 나누므로, 블록 마지막 줄에
 * 세미콜론이 없어도 놓치지 않아요.
 */
export function declarations(css: string): Array<[string, string, string]> {
  const out: Array<[string, string, string]> = [];
  for (const block of stripCssComments(css).matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    const selector = block[1].trim();
    for (const piece of block[2].split(";")) {
      const colon = piece.indexOf(":");
      if (colon < 0) continue;
      const prop = piece.slice(0, colon).trim().toLowerCase();
      const value = piece.slice(colon + 1).trim();
      if (prop && value) out.push([prop, value, selector]);
    }
  }
  return out;
}

// 색이 들어가는 속성에서 색 이름 대신 쓸 수 있는 낱말. 이 밖의 낱말(blue, purple 등)은 색 이름으로 봐요.
const NON_COLOR_WORDS = new Set([
  "solid",
  "dashed",
  "dotted",
  "double",
  "none",
  "transparent",
  "currentcolor",
  "inherit",
  "initial",
  "unset",
  "revert",
  "auto",
  "underline",
  "light",
  "calc",
  "collapse",
]);
const COLOR_PROP = /(^|-)(color|background|fill|stroke|outline|border|caret|accent|text-decoration)(-|$)/;

const BANNED_PROPS = new Set([
  "-webkit-box-shadow",
  "-moz-box-shadow",
  "backdrop-filter",
  "-webkit-backdrop-filter",
  "filter",
  "box-shadow",
  "text-shadow",
  "mix-blend-mode",
]);
const SIDE_BAND_PROP = /^border-(left|right|inline|inline-start|inline-end)(-width|-color|-style)?$/;

/** 스타일 한 덩어리를 보고 규칙에 어긋난 점을 돌려줘요. */
export function findStyleProblems(css: string): string[] {
  const problems: string[] = [];
  const decls = declarations(css);
  for (const [prop, value, selector] of decls) {
    const where = `${prop}: ${value}`;
    if (/url\(/i.test(withoutStyleImages(value))) problems.push(`정한 것 밖의 그림 ${where}`);
    if (/gradient\(/i.test(value)) problems.push(`그라데이션 ${where}`);
    if (BANNED_PROPS.has(prop)) problems.push(`유리 효과·흐림·그림자 ${where}`);
    if (SIDE_BAND_PROP.test(prop)) problems.push(`한쪽 띠 ${where}`);
    if (/^border(-width|-color|-style)?$/.test(prop) && !prop.startsWith("border-radius")) {
      // border-width: 0 0 0 4px 처럼 변마다 다른 값을 주면 한쪽 띠가 돼요.
      const parts = value.replace(/var\([^)]*\)/g, "v").split(/\s+/);
      if (prop !== "border" && parts.length > 1 && new Set(parts).size > 1) problems.push(`한쪽 띠 ${where}`);
    }
    if (/\b(rgb|rgba|hsl|hsla|hwb|oklch|oklab|lab|lch|color-mix)\(/i.test(value)) problems.push(`색 함수 ${where}`);
    for (const hex of value.matchAll(/#[0-9a-f]{3,8}\b/gi)) {
      if (!(Object.values(PALETTE) as string[]).includes(hex[0].toLowerCase())) problems.push(`정한 색 밖의 색 ${where}`);
    }
    // animation-fill-mode는 이름에 fill이 있지만 색이 아니라 움직임이 끝난 뒤의 모습을 정해요.
    if (COLOR_PROP.test(prop) && !prop.startsWith("--") && prop !== "border-radius" && prop !== "animation-fill-mode") {
      const words = withoutStyleImages(value)
        .replace(/var\([^)]*\)/g, " ")
        .replace(/#[0-9a-f]{3,8}\b/gi, " ")
        .replace(/-?\d*\.?\d+[a-z%]*/gi, " ")
        .match(/[a-z][a-z-]*/gi);
      for (const word of words ?? []) {
        if (!NON_COLOR_WORDS.has(word.toLowerCase())) problems.push(`색 이름 ${where}`);
      }
    }
    if (prop === "grid-template-columns" || prop === "grid-template") {
      const frTracks = value.match(/\d*\.?\d+fr\b/g) ?? [];
      const shelf = selector === SHELF_SELECTOR && SHELF_COLUMNS.test(value);
      if (!shelf && (/repeat\(/i.test(value) || frTracks.length > 1)) problems.push(`카드 격자 ${where}`);
    }
    if (prop === "grid-auto-flow" && /column/.test(value)) problems.push(`카드 격자 ${where}`);
    if (prop === "grid-auto-columns") problems.push(`카드 격자 ${where}`);
    if (/^(margin|padding|gap|row-gap|column-gap|inset)(-[a-z-]+)?$/.test(prop)) {
      if (/\d(rem|em|%|vw|vh|vmin|vmax|ch)\b/.test(value)) problems.push(`여백 단위 ${where}`);
      for (const px of value.matchAll(/(-?\d+(?:\.\d+)?)px/g)) {
        if (!ALLOWED_SPACING_PX.includes(Math.abs(Number(px[1])))) problems.push(`여백 값 ${where}`);
      }
    }
    if (prop === "font-weight" && !["400", "700"].includes(value)) problems.push(`굵기 ${where}`);
    if (prop === "font-size" && !/^(var\(--text-[a-z]+\)|100%)$/.test(value)) problems.push(`글자 크기 ${where}`);
    if (prop === "border-radius" && value !== "var(--radius)" && !SMOOTH_SELECTOR.test(selector)) problems.push(`모서리 ${where}`);
    if ((prop === "transition" || prop === "animation" || prop.endsWith("-duration")) && !SLOW_ANIMATIONS.includes(value)) {
      for (const t of value.matchAll(/(\d+(?:\.\d+)?)(ms|s)\b/g)) {
        const ms = t[2] === "s" ? Number(t[1]) * 1000 : Number(t[1]);
        if (ms > 150) problems.push(`긴 움직임 ${where}`);
      }
    }
  }
  if (/prefers-color-scheme/.test(css)) problems.push("어두운 화면");
  return problems;
}

/** 부품 코드 한 파일을 보고 규칙에 어긋난 점을 돌려줘요. */
export function findComponentProblems(code: string): string[] {
  const problems: string[] = [];
  const body = stripTsComments(code).replace(/throw new Error\(`[^`]*`\)/g, "");
  if (/[가-힣]/.test(body)) problems.push("부품에 한글 문구를 직접 적음(lib/copy/에서 가져와요)");
  if (/\p{Extended_Pictographic}|\uFE0F/u.test(body)) problems.push("이모지");
  if (/#[0-9a-f]{6}\b/i.test(body)) problems.push("부품에 색 값");
  if (/style=\{\{/.test(body)) problems.push("인라인 스타일");
  if (/^\s*["']use client["']/m.test(code)) problems.push("브라우저 전용 파일");
  return problems;
}

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function hueAndSaturation(hex: string): { hue: number; saturation: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  if (range === 0) return { hue: 0, saturation: 0 };
  const sector = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { hue: sector * 60, saturation: range / (1 - Math.abs(max + min - 1)) };
}

const css = read("app/globals.css");
const tokens = Object.fromEntries(
  declarations(css)
    .filter(([prop]) => prop.startsWith("--"))
    .map(([prop, value]) => [prop.slice(2), value]),
);

describe("실제 스타일과 부품", () => {
  it("검사할 스타일 파일이 있어요", () => {
    expect(STYLE_FILES).toContain("app/globals.css");
  });

  it.each(STYLE_FILES)("%s: 규칙에 어긋난 선언이 없어요", (file) => {
    expect(findStyleProblems(read(file))).toEqual([]);
  });

  it.each(COMPONENT_FILES)("%s: 한글 문구, 이모지, 색 값, 인라인 스타일, 브라우저 전용 표시가 없어요", (file) => {
    // 색 값을 둘 수 있는 파일의 값은 아래 색 시험이 봐요.
    const problems = findComponentProblems(read(file)).filter(
      (p) =>
        !(COLOR_FILES.includes(file) && p === "부품에 색 값") &&
        !(BROWSER_FILES.includes(file) && p === "브라우저 전용 파일"),
    );
    expect(problems).toEqual([]);
  });
});

describe("화면 안의 길", () => {
  it("같은 화면의 자리로도 Link로 가요(JumpLink). 보통 <a>로 가면 다른 화면에서 뒤로 올 때 화면이 그대로예요", () => {
    for (const file of COMPONENT_FILES) expect(stripTsComments(read(file)), file).not.toMatch(/<a\b[^>]*href=(["'{`]+)#/);
  });
});

describe("3D 코드", () => {
  it("three는 engine.ts만 부르고, 부품은 engine.ts를 나중에 받아요", () => {
    for (const file of COMPONENT_FILES) {
      const code = stripTsComments(read(file));
      if (file !== "components/bottle/engine.ts") expect(code, file).not.toMatch(/from\s+["']three/);
      // 타입만 가져오는 것은 화면 파일에 들어가지 않아요.
      for (const [line] of code.matchAll(/^import\b[^;]*["']\.\/engine["']/gm)) expect(line, file).toMatch(/^import type\b/);
    }
    expect(read("components/bottle/useBottleView.ts")).toMatch(/import\("\.\/engine"\)/);
  });
});

describe("일부러 규칙을 어긴 조각을 잡아요", () => {
  const cases: Array<[string, string]> = [
    ["블록 마지막 줄의 그라데이션(세미콜론 없음)", ".a { color: var(--ink); background: linear-gradient(90deg, #ffffff, #30353b) }"],
    ["radial 그라데이션", ".a { background-image: radial-gradient(circle, #ffffff, #30353b); }"],
    ["블록 마지막 줄의 그림자", ".a { color: var(--ink); box-shadow: 0 0 24px #30353b }"],
    ["유리 효과", ".a { backdrop-filter: blur(12px); }"],
    ["흐림", ".a { filter: blur(4px); }"],
    ["글자 그림자", ".a { text-shadow: 0 0 2px #30353b; }"],
    ["접두어 붙은 그림자", ".a { -webkit-box-shadow: 0 4px 12px #30353b }"],
    ["가로로 흐르는 격자", ".a { display: grid; grid-auto-flow: column; }"],
    ["가로 칸 너비 격자", ".a { display: grid; grid-auto-columns: 160px; }"],
    ["!important를 붙인 긴 움직임", ".a { transition: opacity 600ms ease !important; }"],
    ["왼쪽 색 띠", ".a { border-left: 4px solid var(--wood); }"],
    ["border-inline 띠", ".a { border-inline-start: 4px solid var(--wood); }"],
    ["border-width로 만든 띠", ".a { border-style: solid; border-width: 0 0 0 4px; }"],
    ["border-color로 만든 띠", ".a { border-color: transparent transparent transparent var(--wood); }"],
    ["색 이름", ".a { color: blue; }"],
    ["색 이름(테두리)", ".a { border: 1px solid purple; }"],
    ["정한 색 밖의 색", ".a { color: #7c3aed; }"],
    ["다른 그림", '.a { background-image: url("/photo.webp"); }'],
    ["나뭇결 뒤에 붙인 다른 그림", `.a { background-image: ${STYLE_IMAGE}, url(https://example.com/a.png); }`],
    ["색 함수", ".a { background: rgb(124 58 237); }"],
    ["repeat 카드 격자", ".a { display: grid; grid-template-columns: repeat(3, 1fr); }"],
    ["선반이 아닌 곳의 여러 칸", ".bl-news { grid-template-columns: repeat(3, minmax(0, 1fr)); }"],
    ["선반의 정하지 않은 칸 수", ".bl-shelf__list { grid-template-columns: repeat(4, minmax(0, 1fr)); }"],
    ["fr 여러 칸 격자", ".a { grid-template-columns: 1fr 1fr; }"],
    ["rem 여백", ".a { padding: 1.5rem; }"],
    ["눈금 밖 px 여백", ".a { margin-top: 10px; }"],
    ["굵기 600", ".a { font-weight: 600; }"],
    ["토큰 밖 글자 크기", ".a { font-size: 11px; }"],
    ["큰 모서리", ".a { border-radius: 16px; }"],
    ["긴 움직임", ".a { transition: color 400ms ease; }"],
    ["어두운 화면", "@media (prefers-color-scheme: dark) { :root { --paper: #141412 } }"],
  ];

  it.each(cases)("%s", (_name, sample) => {
    expect(findStyleProblems(sample)).not.toEqual([]);
  });

  it("허용하는 선언은 통과해요", () => {
    const ok = `
      .a { border-top: var(--rule-heavy) solid var(--ink); border-bottom: 1px solid var(--hairline) }
      .b { grid-template-columns: 2.5rem minmax(0, 1fr); padding: var(--space-3) var(--space-4) }
      .c { color: var(--muted); background: transparent; border: var(--rule-thin) solid currentColor }
      .bl-shelf__list { grid-template-columns: repeat(3, minmax(0, 1fr)) }
      @media (min-width: 600px) { .bl-shelf__list { grid-template-columns: repeat(5, minmax(0, 1fr)) } }
      .d { transition: color 120ms ease-out; font-weight: 700; font-size: var(--text-small) }`;
    expect(findStyleProblems(ok)).toEqual([]);
  });

  it("부품의 규칙 위반을 잡아요", () => {
    expect(findComponentProblems('export const A = () => <p>바로 적은 문구</p>;')).not.toEqual([]);
    expect(findComponentProblems('export const A = () => <p style={{ color: "#7c3aed" }} />;')).toHaveLength(2);
    expect(findComponentProblems('"use client";\nexport const A = 1;')).not.toEqual([]);
    expect(findComponentProblems("export const A = () => <i>\u{2728}</i>;")).not.toEqual([]);
    expect(findComponentProblems("// 주석의 한글은 괜찮아요\nexport const A = () => <p>{COPY.a}</p>;")).toEqual([]);
  });
});

describe("색", () => {
  it("색 토큰은 문서의 열 가지 그대로예요", () => {
    for (const [name, value] of Object.entries(PALETTE)) expect(tokens[name]?.toLowerCase(), name).toBe(value);
  });

  it("글자 색은 네 가지 바탕 위에서 4.5:1을 넘어요", () => {
    for (const text of [PALETTE.ink, PALETTE.muted]) {
      for (const ground of [PALETTE.paper, PALETTE.wall, PALETTE.butter, PALETTE.desk, PALETTE.mint]) {
        expect(contrast(text, ground), `${text} / ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    // 짙은 막대와 단추의 흰 글자
    expect(contrast(PALETTE.paper, PALETTE.ink)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(PALETTE.paper, PALETTE.muted)).toBeGreaterThanOrEqual(4.5);
    // 나무 판 위의 네모와, 갈래 끝 이름의 글자
    expect(contrast(PALETTE.ink, PALETTE.wood)).toBeGreaterThanOrEqual(4.5);
  });

  it("짙은 색은 초록이나 보라로 기울지 않은 회색이에요", () => {
    const { hue, saturation } = hueAndSaturation(PALETTE.ink);
    expect(hue).toBeGreaterThanOrEqual(205);
    expect(hue).toBeLessThanOrEqual(215);
    expect(saturation).toBeLessThanOrEqual(0.12);
  });

  it("통 색은 문서의 여섯 가지이고, 라벨 글자색은 화면의 글자색과 같아요", () => {
    expect(BOTTLE_PALETTE).toEqual(BOTTLE_COLORS);
    expect(LABEL_INK).toBe(PALETTE.ink);
    expect(DESK_COLOR).toBe(PALETTE.desk);
  });

  it("라벨 글자는 어느 통에서도 4.5:1을 넘어요", () => {
    for (const [, , label, accent] of BOTTLE_COLORWAYS) {
      expect(contrast(LABEL_INK, BOTTLE_PALETTE[label]), label).toBeGreaterThanOrEqual(4.5);
      expect(contrast(LABEL_INK, BOTTLE_PALETTE[accent]), accent).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(LABEL_INK, LABEL_BACK)).toBeGreaterThanOrEqual(4.5);
  });

  it("쟁반의 색은 화면, 공유 그림, 무늬 그림에서 같아요", () => {
    expect(TRAY_COLORS).toEqual({ tray: PALETTE.desk, dot: PALETTE.wood, rim: PALETTE.wood, rimDark: PALETTE["wood-side"] });
    expect(BOTTLE_SCENE.l).toBe(BOTTLE_COLORS.sky);
    expect(BOTTLE_SCENE.k).toBe(BOTTLE_COLORS.slate);
    expect(read("components/pill/tray.svg")).toContain(TRAY_COLORS.dot);
    expect(read("components/pill/rim.svg")).toContain(TRAY_COLORS.rimDark);
  });

  it("어떤 색의 알도 쟁반에서 테두리가 3:1 넘게 보여요", () => {
    for (const color of Object.keys(PILL_COLORS) as PillColor[]) {
      for (const tone of ["light", "plain", "deep"] as const) {
        expect(contrast(tonesOf(color, tone).o, TRAY_COLORS.tray), `${color} ${tone}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("밝은 화면 하나만 둬요", () => {
    expect(declarations(css).find(([prop]) => prop === "color-scheme")?.[1]).toBe("light");
  });

  it("주소창 색은 화면 맨 위의 벽색이에요", () => {
    expect(THEME_COLOR).toBe(PALETTE.wall);
  });
});

describe("글꼴, 여백, 모서리, 움직임", () => {
  it("글자 크기 토큰은 rem이고 13px보다 작지 않아요", () => {
    const sizes = Object.entries(tokens).filter(([name]) => name.startsWith("text-"));
    expect(sizes.length).toBeGreaterThan(0);
    for (const [name, value] of sizes) {
      const rem = /^([\d.]+)rem$/.exec(value);
      expect(rem, name).not.toBeNull();
      expect(Number(rem![1]) * 16, name).toBeGreaterThanOrEqual(13);
    }
  });

  it("여백 토큰은 4, 8, 12, 16, 24, 32, 48px이에요", () => {
    const scale = Array.from({ length: 7 }, (_, i) => parseInt(tokens[`space-${i + 1}`], 10));
    expect(scale).toEqual(SPACE_SCALE_PX);
  });

  it("기준 화면, 누르는 곳, 굵은 줄, 모서리", () => {
    expect(tokens.measure).toBe("640px");
    expect(tokens.tap).toBe("44px");
    expect(tokens["rule-heavy"]).toBe("2px");
    expect(parseFloat(tokens.radius)).toBeLessThanOrEqual(2);
  });

  it("움직임 줄이기 설정을 따라요", () => {
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce/);
  });
});
