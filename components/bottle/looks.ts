/**
 * 약통의 모양과 색(docs/design-rules.md 3절, 4절).
 *
 * 모양, 색, 무늬는 개체 ID와 이름만으로 정해요. 순위나 기록이 바뀌어도 같은 이름은 늘 같은
 * 통이에요. 순위나 기록에 따라 통이 달라지면 평가처럼 보여서예요. 실제 제품의 포장은 보지 않아요.
 */

/** 통에 쓰는 색 여섯 가지. 조명을 받으면 화면에서는 이보다 밝게 보여요. */
export const BOTTLE_PALETTE = {
  sky: "#b9c9d4",
  butter: "#ead79c",
  pink: "#e3c0c4",
  mint: "#b3cabd",
  pearl: "#f1f2f0",
  slate: "#4f5a66",
} as const;

export type BottleColor = keyof typeof BOTTLE_PALETTE;

/**
 * 라벨 글자색. app/globals.css의 --ink와 같아야 하고 시험이 확인해요. 조명을 받으면 글자가 밝아져서
 * 보조 글자도 옅은 색이나 가는 굵기를 쓰지 않고 크기와 자리로만 나눠요.
 */
export const LABEL_INK = "#30353b";
/** 뒷면 라벨 바탕. */
export const LABEL_BACK = "#fbfbfa";
/** 책상 색(스타일의 --desk). 나뭇결 그림을 받기 전과 받지 못했을 때 상판에 보여요. */
export const DESK_COLOR = "#efede7";

/** 길이는 모두 3D 공간의 단위예요. 휴대폰 선반에서는 1이 약 100px이에요. */
export interface BottleShape {
  /** 몸통 반지름과 높이. */
  radius: number;
  height: number;
  /** 목 반지름과 어깨 높이. */
  neck: number;
  shoulder: number;
  capRadius: number;
  capHeight: number;
  /** 라벨의 아래 끝과 위 끝. */
  label: readonly [number, number];
  /** 스포이트 고무가 달린 통. */
  dropper?: boolean;
}

export const BOTTLE_SHAPES = {
  jar: { radius: 0.46, height: 1.02, neck: 0.33, shoulder: 0.16, capRadius: 0.37, capHeight: 0.27, label: [0.1, 0.8] },
  tall: { radius: 0.41, height: 1.2, neck: 0.25, shoulder: 0.24, capRadius: 0.29, capHeight: 0.25, label: [0.1, 0.9] },
  wide: { radius: 0.49, height: 0.92, neck: 0.42, shoulder: 0.1, capRadius: 0.47, capHeight: 0.25, label: [0.08, 0.76] },
  can: { radius: 0.44, height: 1.14, neck: 0.4, shoulder: 0.06, capRadius: 0.45, capHeight: 0.2, label: [0.07, 1.0] },
  dropper: {
    radius: 0.42,
    height: 0.95,
    neck: 0.16,
    shoulder: 0.16,
    capRadius: 0.19,
    capHeight: 0.21,
    label: [0.08, 0.76],
    dropper: true,
  },
} as const satisfies Record<string, BottleShape>;

export type BottleShapeName = keyof typeof BOTTLE_SHAPES;

export const BOTTLE_PATTERNS = ["sun", "band", "half", "lines", "dots", "arcs"] as const;
export type BottlePattern = (typeof BOTTLE_PATTERNS)[number];

export interface BottleLook {
  shape: BottleShapeName;
  body: BottleColor;
  cap: BottleColor;
  /** 앞면 라벨 바탕과 무늬 색. */
  label: BottleColor;
  accent: BottleColor;
  pattern: BottlePattern;
}

/** 함께 두었을 때 어울리는 [몸통, 뚜껑, 라벨, 무늬] 묶음. 라벨은 늘 옅은 색이라 글자가 잘 읽혀요. */
export const BOTTLE_COLORWAYS: ReadonlyArray<readonly [BottleColor, BottleColor, BottleColor, BottleColor]> = [
  ["sky", "pearl", "pearl", "sky"],
  ["butter", "slate", "pearl", "butter"],
  ["pink", "pearl", "pearl", "pink"],
  ["pearl", "butter", "butter", "pearl"],
  ["mint", "pearl", "pearl", "mint"],
  ["pearl", "mint", "mint", "pearl"],
  ["pearl", "slate", "pearl", "sky"],
  ["pink", "slate", "pearl", "pink"],
  ["slate", "pearl", "pearl", "butter"],
  ["pearl", "sky", "sky", "pearl"],
  ["mint", "slate", "pearl", "mint"],
  ["sky", "slate", "pearl", "sky"],
];

/** 글자마다 섞어 32비트 정수를 만들어요(FNV-1a와 마무리 섞기). 서버와 브라우저에서 같은 값이 나와요. */
export function hashText(text: string): number {
  let h = 0x811c9dc5;
  for (const ch of text) {
    h ^= ch.codePointAt(0) ?? 0;
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** 스포이트 통은 라벨이 좁아서 이 글자 수까지만 써요. */
const DROPPER_MAX_NAME = 4;

/** 이름 하나의 통. 같은 ID와 이름이면 언제나 같아요. */
export function lookFor(id: string, name: string): BottleLook {
  const pick = <T,>(from: readonly T[], salt: string): T => from[hashText(`${salt}:${id}`) % from.length];
  const shapes = (Object.keys(BOTTLE_SHAPES) as BottleShapeName[]).filter(
    (shape) => shape !== "dropper" || Array.from(name).length <= DROPPER_MAX_NAME,
  );
  const [body, cap, label, accent] = pick(BOTTLE_COLORWAYS, "color");
  return { shape: pick(shapes, "shape"), body, cap, label, accent, pattern: pick(BOTTLE_PATTERNS, "pattern") };
}
