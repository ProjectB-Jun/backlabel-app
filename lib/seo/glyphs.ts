/**
 * lib/seo/fonts/의 두 글꼴이 그릴 수 있는 글자(유니코드 코드 포인트 구간, 두 글꼴이 같아요).
 * 글꼴 파일의 cmap 표에서 뽑았어요. 글꼴을 바꾸면 이 표도 다시 뽑아요.
 *
 * 공유 그림에 이 밖의 글자를 넣으면 그림 도구(next/og)가 빠진 글자를 바깥(Google Fonts)에서
 * 받아 오려고 해요. 그래서 그림에 넣는 글은 이 표로 걸러요.
 */
export const FONT_GLYPH_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0020, 0x007e],
  [0x00a0, 0x00ff],
  [0x2010, 0x2016],
  [0x2018, 0x201a],
  [0x201c, 0x201e],
  [0x2020, 0x2022],
  [0x2025, 0x2027],
  [0x2030, 0x2030],
  [0x2032, 0x2033],
  [0x2035, 0x2035],
  [0x2039, 0x203c],
  [0x2042, 0x2042],
  [0x2047, 0x2049],
  [0x2051, 0x2051],
  [0x2190, 0x2193],
  [0x25b2, 0x25b2],
  [0x25bc, 0x25bc],
  [0x25cf, 0x25cf],
  [0x3000, 0x303f],
  [0x3131, 0x318e],
  [0xac00, 0xd7a3],
  [0xff01, 0xff5e],
];

/** 그 글자를 넣은 글꼴로 그릴 수 있는지. */
export function hasGlyph(codePoint: number): boolean {
  let lo = 0;
  let hi = FONT_GLYPH_RANGES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [start, end] = FONT_GLYPH_RANGES[mid];
    if (codePoint < start) hi = mid - 1;
    else if (codePoint > end) lo = mid + 1;
    else return true;
  }
  return false;
}

/** 그릴 수 없는 글자를 빼요. */
export function keepDrawable(text: string): string {
  return Array.from(text)
    .filter((ch) => hasGlyph(ch.codePointAt(0)!))
    .join("");
}
