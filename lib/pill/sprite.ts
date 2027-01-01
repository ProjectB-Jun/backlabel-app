import type { PillForm } from "./look";

/**
 * 알을 1mm 한 칸의 도트로 그려요. 칸을 세면 길이가 돼요. 그림은 규칙으로 만들어서, 같은 신고는 늘 같은 그림이에요.
 *
 * 글자 하나가 한 칸이에요. `.` 빈칸, `o` 테두리, `s` 그늘, `b` 바탕, `h` 밝은 곳, `w` 반짝임. 대문자는 캡슐 윗통이에요.
 */
export type Sprite = readonly string[];

/** 눌러 만든 알에 찍는 점의 자리. 신고번호마다 달라요. */
function hashOf(text: string): number {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

export interface SpriteInput {
  form: PillForm;
  /** mm. */
  length: number;
  width: number;
  clear?: boolean;
  seed?: string;
}

export function pillSprite({ form, length, width, clear = false, seed = "" }: SpriteInput): Sprite {
  const columns = Math.max(5, Math.round(length));
  const lines = Math.max(4, Math.round(width));
  const halfX = columns / 2;
  const halfY = lines / 2;
  const isIn = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= columns || y >= lines) return false;
    const px = x + 0.5;
    const py = y + 0.5;
    const u = Math.abs(px - halfX) / halfX;
    const v = Math.abs(py - halfY) / halfY;
    if (form === "oval" || form === "round" || form === "tablet-round") return u ** 2.1 + v ** 2.1 <= 1;
    if (form === "tablet-oblong") return u ** 3.4 + v ** 2.6 <= 1;
    const center = Math.min(Math.max(px, halfY), columns - halfY);
    return (px - center) ** 2 + (py - halfY) ** 2 <= halfY ** 2;
  };
  const grid: string[][] = Array.from({ length: lines }, (_, y) =>
    Array.from({ length: columns }, (_, x) => {
      if (!isIn(x, y)) return ".";
      return isIn(x - 1, y) && isIn(x + 1, y) && isIn(x, y - 1) && isIn(x, y + 1) ? "b" : "o";
    }),
  );
  const put = (x: number, y: number, cell: string) => {
    const now = grid[y]?.[x];
    if (now !== undefined && now !== "." && now !== "o") grid[y][x] = cell;
  };
  const big = lines >= 8;
  for (let x = 0; x < columns; x += 1) {
    const inner = grid.flatMap((line, y) => (line[x] === "b" ? [y] : []));
    if (inner.length > 1) put(x, inner[inner.length - 1], "s");
    if (big && inner.length > 4) put(x, inner[inner.length - 2], "s");
  }
  const at = (share: number) => Math.round(share * columns);
  if (form === "tablet-round" || form === "tablet-oblong") {
    // 눌러 만든 알은 위 가장자리가 밝고, 반짝임 대신 가루 점이 있어요.
    for (let x = 0; x < columns; x += 1) {
      const y = grid.findIndex((line) => line[x] === "b");
      if (y >= 0) put(x, y, "h");
    }
    const dots = Math.max(2, Math.round(columns / 4));
    let random = hashOf(seed);
    for (let index = 0; index < dots; index += 1) {
      random = Math.imul(random ^ (random >>> 13), 1540483477) >>> 0;
      const x = Math.floor(((index + 0.5) * columns) / dots);
      const y = 2 + (random % Math.max(1, lines - 5));
      if (grid[y]?.[x] === "b") grid[y][x] = "s";
    }
  } else {
    const y = big ? 2 : 1;
    for (let x = at(0.2); x <= at(0.42); x += 1) put(x, y, "w");
    put(at(0.42) + 2, y, "w");
    if (big) put(at(0.2) - 1, y + 1, "w");
    if (clear) for (let x = at(0.52); x <= at(0.84); x += 1) put(x, lines - (big ? 4 : 3), "h");
  }
  if (form === "hard") {
    // 두 통이 겹친 자리부터 윗통이에요.
    const seam = Math.round(columns * 0.56);
    for (const line of grid) {
      for (let x = seam; x < columns; x += 1) line[x] = line[x].toUpperCase();
      if (line[seam] !== ".") line[seam] = "O";
    }
    const y = big ? 2 : 1;
    for (let x = seam + 2; x <= Math.min(seam + 4, columns - 4); x += 1) if (grid[y][x] === "B") grid[y][x] = "W";
  }
  return grid.map((line) => line.join(""));
}

/** 견줄 동전. 지름 26.5mm를 27칸으로 그려요. 돈의 그림은 쓰지 않고 숫자만 적어요. */
export const COIN_MM = 26.5;
const COIN_CELLS = 27;
const DIGITS: Readonly<Record<string, readonly string[]>> = {
  "5": ["111", "100", "111", "001", "111"],
  "0": ["111", "101", "101", "101", "111"],
};

export function coinSprite(): Sprite {
  const center = (COIN_CELLS - 1) / 2;
  const grid: string[][] = Array.from({ length: COIN_CELLS }, (_, y) =>
    Array.from({ length: COIN_CELLS }, (_, x) => {
      const radius = Math.hypot(x - center, y - center);
      if (radius > COIN_CELLS / 2) return ".";
      if (radius > COIN_CELLS / 2 - 1.15) return "o";
      if (radius > COIN_CELLS / 2 - 2.2) return x + y < COIN_CELLS - 1 ? "h" : "s";
      return "b";
    }),
  );
  const text = "500";
  const left = Math.round((COIN_CELLS - (text.length * 4 - 1)) / 2);
  const top = COIN_CELLS - 9;
  [...text].forEach((digit, index) =>
    DIGITS[digit].forEach((line, y) => [...line].forEach((bit, x) => bit === "1" && (grid[top + y][left + index * 4 + x] = "o"))),
  );
  return grid.map((line) => line.join(""));
}

export interface SpritePath {
  cell: string;
  d: string;
}

/** 같은 색이 옆으로 이어진 칸을 묶어 SVG 길로 바꿔요. */
export function spritePaths(sprite: Sprite): SpritePath[] {
  const paths = new Map<string, string>();
  sprite.forEach((line, y) => {
    for (let x = 0; x < line.length; ) {
      const cell = line[x];
      let run = 1;
      while (line[x + run] === cell) run += 1;
      if (cell !== ".") paths.set(cell, `${paths.get(cell) ?? ""}M${x} ${y}h${run}v1h-${run}z`);
      x += run;
    }
  });
  return [...paths].map(([cell, d]) => ({ cell, d }));
}
