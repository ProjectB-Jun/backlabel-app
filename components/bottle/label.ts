import { LINE_STEP, fitText, type FittedText, type Measure } from "./fit";
import { BOTTLE_PALETTE, BOTTLE_SHAPES, LABEL_BACK, LABEL_INK, type BottleLook } from "./looks";

/** 화면에서 라벨 글자가 이보다 작아지지 않아요(px). */
export const MIN_LABEL_PX = 13;

/** 라벨에 적는 글. 문구는 부르는 부품이 lib/copy/에서 가져와 넘겨요. */
export interface BottleFace {
  id: string;
  look: BottleLook;
  /** 앞면의 이름. */
  name: string;
  /** 뒷면의 회사 이름. */
  company: string;
  /** 작은 통 뒷면의 기록 한 줄. */
  summary: string;
  /** 큰 통에만 적는 것. */
  detail?: {
    /** 앞면 이름 아래의 분류. */
    category: string;
    makerLabel: string;
    rows: ReadonlyArray<readonly [string, string]>;
  };
}

// 글이 라벨을 감싸는 각도(라디안). 이보다 넓으면 통 옆으로 돌아가 읽기 어려워요.
const TEXT_ARC = 1.6;
const SUMMARY_ARC = 2.1;

/** 한 줄의 높이가 3D 공간에서 차지하는 길이. */
const ROW_UNITS = 1.72;

/** 선반에서 3D 단위 1이 화면의 몇 px인지. 칸이 좁으면 통이 옆 칸에 닿지 않게 줄여요. */
export function shelfScale(rowHeight: number, cellWidth: number): number {
  return Math.min(rowHeight / ROW_UNITS, cellWidth / 1.07);
}

/** 큰 통 화면에서 3D 단위 1이 화면의 몇 px인지. */
export function stageScale(height: number): number {
  return height / ROW_UNITS;
}

// 아래 두 배치의 길이는 모두 3D 공간 단위예요. `pxPerUnit`을 곱하면 화면의 px이고, 세로 자리는
// 라벨 위 끝에서 잰 거리예요. 글자는 어느 통에서도 13px보다 작아지지 않아요.

export interface PlacedText extends FittedText {
  /** 마지막 줄 글자의 아래 끝. */
  baseline: number;
}

export interface SmallLabelLayout {
  height: number;
  arc: number;
  name: PlacedText;
  /** 뒷면 맨 위에 작게 되풀이하는 이름. 돌아간 통이 어느 것인지 알려 줘요. */
  title: PlacedText;
  company: PlacedText;
  summary: PlacedText;
}

export function layoutSmallLabel(face: BottleFace, pxPerUnit: number, measure: Measure): SmallLabelLayout {
  const shape = BOTTLE_SHAPES[face.look.shape];
  const height = shape.label[1] - shape.label[0];
  const minSize = MIN_LABEL_PX / pxPerUnit;
  const arc = shape.radius * TEXT_ARC;
  const name = fitText(face.name, measure, {
    maxWidth: arc,
    maxSize: height * 0.36,
    minSize,
    maxLines: 3,
    goodSize: 0.14,
    maxHeight: height * 0.66,
    keepLast: true,
  });
  // 기록은 줄일 수 없어서, 잘 보이는 폭에 13px로 안 들어갈 때만 통 옆쪽까지 넓혀 적어요.
  const summaryWidth = measure(face.summary) * minSize <= arc ? arc : shape.radius * SUMMARY_ARC;
  const summary = fitText(face.summary, measure, { maxWidth: summaryWidth, maxSize: 0.165, minSize, maxLines: 1 });
  const title = fitText(face.name, measure, { maxWidth: shape.radius * SUMMARY_ARC, maxSize: minSize, minSize, maxLines: 1 });
  const titleBaseline = height * 0.05 + 0.03 + title.size * 0.95;
  // 회사 이름은 위의 이름과 기록 한 줄 사이의 가운데에 둬요.
  const top = titleBaseline + title.size * 0.3;
  const room = height * 0.89 - summary.size * 1.15 - top;
  const company = fitText(face.company, measure, {
    maxWidth: arc,
    maxSize: height * 0.27,
    minSize,
    maxLines: 2,
    goodSize: 0.17,
    maxHeight: room,
  });
  return {
    height,
    arc,
    name: { ...name, baseline: height * 0.88 },
    title: { ...title, baseline: titleBaseline },
    company: { ...company, baseline: top + (room + blockHeight(company)) / 2 },
    summary: { ...summary, baseline: height * 0.89 },
  };
}

/** 글 덩어리의 높이. 첫 줄 글자의 위 끝부터 마지막 줄 글자의 아래 끝까지. */
function blockHeight(text: FittedText): number {
  return text.size * (0.86 + (text.lines.length - 1) * LINE_STEP);
}

export interface BigLabelLayout {
  height: number;
  arc: number;
  name: PlacedText;
  category: PlacedText;
  maker: PlacedText;
  company: PlacedText;
  /** 회사와 기록 사이의 가로줄 자리. */
  divider: number;
  rows: ReadonlyArray<{ label: PlacedText; value: PlacedText; rule: number | null }>;
}

export type BigBottleFace = BottleFace & { detail: NonNullable<BottleFace["detail"]> };

export function layoutBigLabel(face: BigBottleFace, pxPerUnit: number, measure: Measure): BigLabelLayout {
  const shape = BOTTLE_SHAPES[face.look.shape];
  const height = shape.label[1] - shape.label[0];
  const minSize = MIN_LABEL_PX / pxPerUnit;
  const arc = shape.radius * TEXT_ARC;
  const supportSize = Math.max(minSize, height * 0.066);
  const categorySize = Math.max(minSize, height * 0.085);
  const last = height * 0.93;
  const name = fitText(face.name, measure, {
    maxWidth: arc,
    maxSize: height * 0.29,
    minSize,
    maxLines: 3,
    goodSize: 0.11,
    maxHeight: height * 0.6,
    keepLast: true,
  });

  // 기록 줄은 아래에서 위로 쌓고, 남는 자리에 회사 이름을 가장 크게 넣어요.
  const { rows } = face.detail;
  const valueSize = Math.max(minSize * 1.25, height * 0.085);
  const pitch = Math.max(valueSize * 1.65, height * 0.16);
  const divider = last - pitch * (rows.length - 1) - valueSize * 1.3;
  const makerBaseline = height * 0.055 + supportSize * 1.35;
  const room = divider - makerBaseline;
  const company = fitText(face.company, measure, {
    maxWidth: arc,
    maxSize: height * 0.2,
    minSize,
    maxLines: 2,
    goodSize: 0.11,
    maxHeight: room * 0.84,
  });
  return {
    height,
    arc,
    name: { ...name, baseline: last - categorySize * 1.35 },
    category: { lines: [face.detail.category], size: categorySize, baseline: last },
    maker: { lines: [face.detail.makerLabel], size: supportSize, baseline: makerBaseline },
    company: { ...company, baseline: makerBaseline + (room + blockHeight(company)) / 2 },
    divider,
    rows: rows.map(([label, value], i) => {
      const baseline = last - pitch * (rows.length - 1 - i);
      const fitted = fitText(value, measure, { maxWidth: arc * 0.68, maxSize: valueSize, minSize, maxLines: 1 });
      return {
        label: { lines: [label], size: supportSize, baseline },
        value: { ...fitted, baseline },
        rule: i < rows.length - 1 ? baseline + pitch * 0.32 : null,
      };
    }),
  };
}

interface Pen {
  ctx: CanvasRenderingContext2D;
  /** 3D 단위 1이 그림의 몇 px인지. */
  scale: number;
  font: string;
}

function measureWith({ ctx, font }: Pen, weight: 400 | 700): Measure {
  return (text) => {
    ctx.font = `${weight} 100px ${font}`;
    return ctx.measureText(text).width / 100;
  };
}

/** 여러 줄을 적어요. 자리와 크기는 배치가 정한 3D 단위예요. */
function write(pen: Pen, text: PlacedText, x: number, weight: 400 | 700) {
  const size = text.size * pen.scale;
  pen.ctx.font = `${weight} ${size}px ${pen.font}`;
  text.lines.forEach((line, i) => {
    const above = (text.lines.length - 1 - i) * LINE_STEP * size;
    pen.ctx.fillText(line, x, text.baseline * pen.scale - above);
  });
}

function drawPattern(ctx: CanvasRenderingContext2D, look: BottleLook, front: number, width: number, height: number) {
  ctx.fillStyle = ctx.strokeStyle = BOTTLE_PALETTE[look.accent];
  const half = width / 2;
  switch (look.pattern) {
    case "sun":
      ctx.beginPath();
      ctx.arc(front, height * 0.36, height * 0.27, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "band":
      ctx.fillRect(0, height * 0.12, half, height * 0.34);
      break;
    case "half":
      ctx.fillRect(0, 0, half, height * 0.5);
      break;
    case "lines":
      for (let i = 0; i < 5; i += 1) ctx.fillRect(0, height * (0.12 + i * 0.08), half, height * 0.035);
      break;
    case "dots":
      // 앞면과 뒷면이 만나는 자리에서 점이 잘리지 않게 가운뎃줄은 하나 적게 찍어요.
      for (let j = 0; j < 3; j += 1) {
        const shift = j % 2 ? 1 : 0.5;
        for (let i = 0; i + shift < 13; i += 1) {
          ctx.beginPath();
          ctx.arc((half * (i + shift)) / 13, height * (0.16 + j * 0.15), height * 0.055, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case "arcs":
      ctx.lineWidth = height * 0.11;
      for (const radius of [0.44, 0.24]) {
        ctx.beginPath();
        ctx.arc(front, height * 0.52, height * radius, Math.PI, 0);
        ctx.stroke();
      }
      break;
  }
}

/**
 * 라벨 한 장을 펼친 그림. 왼쪽 절반이 앞면, 오른쪽 절반이 뒷면이에요.
 * 글자는 기기에 깔린 글꼴로 그려요.
 */
export function drawLabel(face: BottleFace, pxPerUnit: number, font: string): HTMLCanvasElement {
  const shape = BOTTLE_SHAPES[face.look.shape];
  const canvas = document.createElement("canvas");
  const width = face.detail ? 3072 : 1536;
  const scale = width / (2 * Math.PI * shape.radius);
  const height = Math.round((shape.label[1] - shape.label[0]) * scale);
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  const pen: Pen = { ctx, scale, font };
  const front = width * 0.25;
  const back = width * 0.75;
  const bold = measureWith(pen, 700);
  const small = layoutSmallLabel(face, pxPerUnit, bold);
  const big = face.detail ? layoutBigLabel({ ...face, detail: face.detail }, pxPerUnit, bold) : null;
  const ground = BOTTLE_PALETTE[face.look.label];

  /* 앞면 */
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, width, height);
  drawPattern(ctx, face.look, front, width, height);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  const name = big?.name ?? small.name;
  if (name.lines.length > 1) {
    // 여러 줄인 이름은 무늬와 겹치지 않게 뒤를 라벨 색으로 덮어요.
    const top = (name.baseline - name.size * ((name.lines.length - 1) * LINE_STEP + 1.2)) * scale;
    ctx.fillStyle = ground;
    ctx.fillRect(0, top, width / 2, height - top);
  }
  ctx.fillStyle = LABEL_INK;
  write(pen, name, front, 700);
  if (big) write(pen, big.category, front, 400);

  /* 뒷면 */
  ctx.fillStyle = LABEL_BACK;
  ctx.fillRect(width / 2, 0, width / 2, height);
  ctx.fillStyle = LABEL_INK;
  const left = back - (small.arc * scale) / 2;
  const right = back + (small.arc * scale) / 2;
  const rule = (y: number, thickness: number) => ctx.fillRect(left, y * scale, right - left, thickness * scale);
  if (!big) {
    rule(small.height * 0.05, 0.018);
    write(pen, small.title, back, 700);
    write(pen, small.company, back, 700);
    write(pen, small.summary, back, 700);
    return canvas;
  }
  rule(big.height * 0.04, 0.01);
  ctx.textAlign = "left";
  write(pen, big.maker, left, 700);
  write(pen, big.company, left, 700);
  rule(big.divider, 0.006);
  for (const row of big.rows) {
    ctx.textAlign = "left";
    write(pen, row.label, left, 700);
    ctx.textAlign = "right";
    write(pen, row.value, right, 700);
    if (row.rule !== null) rule(row.rule, 0.003);
  }
  return canvas;
}
