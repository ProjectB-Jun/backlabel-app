import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { HOME_COPY } from "@/lib/copy";
import type { SeoPage } from "./catalog";
import { OG_IMAGE_SIZE } from "./metadata";
import { PAGE_UNITS } from "./routes";
import { SITE_NAME } from "./site";
import { keepDrawable } from "./glyphs";
import { clampText, formatWeek, normalizeText } from "./text";

/**
 * 공유 그림(og:image) 1200×630 PNG.
 *
 * 모양은 디자인 규칙(docs/design-rules.md)의 "뒷면 라벨"을 따라요. 흰 바탕에 짙은 회색 글자,
 * 굵은 가로줄로 구획을 나누고 이름과 값을 한 줄씩 적어요. 그라데이션, 그림자, 흐림,
 * 이모지는 쓰지 않아요.
 *
 * 첫 화면의 그림은 첫 화면처럼 벽 앞에 약통을 세워요. 약통 줄(og-shelf.png)은 이 사이트의 3D 통을
 * 그대로 찍은 것이고, 라벨에는 브랜드 이름 대신 이 사이트에서 볼 수 있는 것을 적었어요.
 *
 * 글꼴은 Noto Sans KR(SIL Open Font License 1.1)을 한글 완성형 11,172자와 라틴 문자 등으로
 * 줄여 lib/seo/fonts/에 넣었어요. next/og는 넣은 글꼴에 없는 글자를 만나면 그 글자를 그릴
 * 글꼴을 Google Fonts에서 받아 오려고 해요. 그래서 그림에 넣는 글은 모두 `drawableText()`로
 * 넣은 글꼴이 그릴 수 있는 글자만 남겨, 그림을 만들 때 바깥 요청이 생기지 않게 해요.
 * 걸러진 글자(한자, 이모지 등)는 그림에서 빠지고, 제목과 설명에는 그대로 남아요.
 */

const COLOR = {
  paper: "#FFFFFF",
  /** 첫 화면의 벽. 약통 줄 그림의 바탕과 같은 색이라 이은 자리가 보이지 않아요. */
  wall: "#DFE4E8",
  ink: "#30353B",
  muted: "#535A62",
  hairline: "#D3D8DE",
} as const;

const FONT_FAMILY = "Noto Sans KR";
const FONT_DIR = join(process.cwd(), "lib", "seo", "fonts");

let fontsPromise: Promise<{ regular: ArrayBuffer; bold: ArrayBuffer }> | null = null;

function toArrayBuffer(data: Buffer): ArrayBuffer {
  const copy = new ArrayBuffer(data.byteLength);
  new Uint8Array(copy).set(data);
  return copy;
}

function loadFonts() {
  fontsPromise ??= Promise.all([
    readFile(join(FONT_DIR, "NotoSansKR-Regular.otf")),
    readFile(join(FONT_DIR, "NotoSansKR-Bold.otf")),
  ])
    .then(([regular, bold]) => ({ regular: toArrayBuffer(regular), bold: toArrayBuffer(bold) }))
    .catch((error: unknown) => {
      fontsPromise = null;
      throw error;
    });
  return fontsPromise;
}

/** 약통 줄 그림의 크기. */
const SHELF = { width: 1200, height: 293 } as const;
let shelfPromise: Promise<string> | null = null;

function loadShelf(): Promise<string> {
  shelfPromise ??= readFile(join(process.cwd(), "lib", "seo", "og-shelf.png"))
    .then((data) => `data:image/png;base64,${data.toString("base64")}`)
    .catch((error: unknown) => {
      shelfPromise = null;
      throw error;
    });
  return shelfPromise;
}

/** 그림에 넣을 글: 공백을 다듬고, 넣은 글꼴로 그릴 수 없는 글자(이모지, 한자 등)를 빼요. */
export function drawableText(text: string): string {
  return normalizeText(keepDrawable(normalizeText(text)));
}

export interface OgContent {
  /** 위 줄 오른쪽에 적는 단위 이름. 첫 화면은 null. */
  unitLabel: string | null;
  /** 가운데 큰 글자. */
  headline: string;
  /** 이름과 값 줄. */
  rows: ReadonlyArray<readonly [string, string]>;
}

/** 페이지에서 그림에 들어갈 글을 골라요. 그림을 그리지 않고 시험할 수 있게 따로 뒀어요. */
export function ogContent(page: SeoPage): OgContent {
  const week: readonly [string, string] = ["측정 주", page.weekStart ? formatWeek(page.weekStart) : "매주 갱신"];
  const source: readonly [string, string] = ["출처", "GenRank.com"];

  if (page.ref.unit === "home") return { unitLabel: null, headline: HOME_COPY.title, rows: [source] };

  const unit = PAGE_UNITS[page.ref.unit];
  const name = clampText(drawableText(page.name), 40);
  const qualifier = page.qualifier ? clampText(drawableText(page.qualifier), 24) : "";
  // 이름이 모두 걸러지면 단위 이름을 크게 적어요.
  const headline = name === "" ? unit.label : page.ref.unit === "question" ? `“${name}”` : name;
  const rows: Array<readonly [string, string]> = [];
  if (qualifier !== "") rows.push(["구분", qualifier]);
  rows.push(week, source);
  return { unitLabel: unit.label, headline, rows };
}

function headlineSize(text: string): number {
  const length = Array.from(text).length;
  if (length <= 10) return 96;
  if (length <= 18) return 76;
  if (length <= 28) return 60;
  return 50;
}

/** 첫 화면의 그림: 위에 이름과 한 줄, 아래에 약통 줄. */
function HomePicture({ content, shelf }: { content: OgContent; shelf: string }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: COLOR.wall,
        color: COLOR.ink,
        fontFamily: FONT_FAMILY,
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", padding: "48px 64px 0" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div style={{ fontSize: 38, fontWeight: 700 }}>{SITE_NAME}</div>
          {content.rows.map(([label, value]) => (
            <div key={label} style={{ fontSize: 26, color: COLOR.muted }}>{`${label}: ${value}`}</div>
          ))}
        </div>
        <div style={{ display: "flex", marginTop: 48, fontSize: 80, fontWeight: 700, lineHeight: 1.2, letterSpacing: -2 }}>
          {content.headline}
        </div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- 그림 파일로 굽는 자리라 화면의 img가 아니에요. */}
      <img src={shelf} width={SHELF.width} height={SHELF.height} />
    </div>
  );
}

/** 공유 그림을 그려요. */
export async function renderOgImage(page: SeoPage, init?: { headers?: Record<string, string> }): Promise<ImageResponse> {
  const { regular, bold } = await loadFonts();
  const content = ogContent(page);
  const shelf = page.ref.unit === "home" ? await loadShelf() : null;

  return new ImageResponse(
    shelf ? (
      <HomePicture content={content} shelf={shelf} />
    ) : (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: COLOR.paper,
          color: COLOR.ink,
          fontFamily: FONT_FAMILY,
          padding: "56px 72px 52px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <div style={{ fontSize: 34, fontWeight: 700 }}>{SITE_NAME}</div>
          {content.unitLabel ? (
            <div style={{ fontSize: 30, fontWeight: 400, color: COLOR.muted }}>{content.unitLabel}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", height: 8, backgroundColor: COLOR.ink, marginTop: 20 }} />
        <div
          style={{
            display: "flex",
            flexGrow: 1,
            alignItems: "center",
            fontSize: headlineSize(content.headline),
            fontWeight: 700,
            lineHeight: 1.25,
            wordBreak: "keep-all",
          }}
        >
          {content.headline}
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {content.rows.map(([label, value], i) => (
            <div
              key={label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "baseline",
                borderTop: `${i === 0 ? 4 : 2}px solid ${i === 0 ? COLOR.ink : COLOR.hairline}`,
                padding: "14px 0",
                fontSize: 30,
              }}
            >
              <div style={{ color: COLOR.muted, fontWeight: 400 }}>{label}</div>
              <div style={{ fontWeight: 700 }}>{value}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
      fonts: [
        { name: FONT_FAMILY, data: regular, weight: 400, style: "normal" },
        { name: FONT_FAMILY, data: bold, weight: 700, style: "normal" },
      ],
      headers: init?.headers,
    },
  );
}
