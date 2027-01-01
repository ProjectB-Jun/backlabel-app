import type { Metadata } from "next";
import { HOME_PAGE, type SeoPage } from "./catalog";
import { isSingle, pagePath, type PageRef } from "./routes";
import { SITE_LOCALE, SITE_NAME, absoluteUrl, siteUrl } from "./site";
import {
  DESCRIPTION_MAX,
  SINGLE_TEXT,
  UNIT_TEXT,
  clampText,
  formatWeek,
  normalizeText,
  withSiteName,
} from "./text";

/**
 * 페이지마다 제목, 설명, 공유 그림을 다는 함수와 색인 허용.
 *
 * 화면 경로는 이렇게 써요.
 *
 * ```ts
 * export async function generateMetadata({ params }) {
 *   const page = await pageCatalog.get({ unit: "brand", key: (await params).key });
 *   return page ? pageMetadata(page) : notFoundMetadata();
 * }
 * ```
 *
 * 제목은 사이트 이름까지 붙인 절대 제목으로 넘겨요. 루트 레이아웃의 제목 틀과 같은 모양
 * ("… · 추천의 뒷면")이라 결과가 같고, 사이트 이름이 두 번 붙지 않아요.
 *
 * 루트 레이아웃은 `rootMetadata()`를 펼쳐 넣어요. 상대 주소를 절대 주소로 바꾸는 기준
 * (`metadataBase`)과 기본값이 거기서 와요.
 */

export const OG_IMAGE_SIZE = { width: 1200, height: 630 } as const;

/** 공유 그림의 경로. 측정 주가 있으면 주소 끝에 붙여, 주가 바뀌면 공유 미리보기가 새 그림을 받게 해요. */
export function ogImagePath(page: Pick<SeoPage, "ref" | "weekStart">): string {
  const path = pagePath(page.ref);
  const base = path === "/" ? "/og" : `/og${path}`;
  return page.weekStart ? `${base}?w=${page.weekStart}` : base;
}

export interface PageText {
  title: string;
  description: string;
  ogAlt: string;
}

/** 페이지의 제목, 설명, 공유 그림 대체 글. */
export function pageText(page: SeoPage): PageText {
  const input = { name: page.name, qualifier: page.qualifier, weekStart: page.weekStart };
  const base =
    isSingle(page.ref)
      ? { title: SINGLE_TEXT[page.ref.unit].title, description: SINGLE_TEXT[page.ref.unit].description(page.weekStart) }
      : { title: withSiteName(UNIT_TEXT[page.ref.unit].title(input)), description: UNIT_TEXT[page.ref.unit].description(input) };

  const summary = page.summary ? normalizeText(page.summary) : "";
  const description = clampText(summary ? `${/[.!?。]$/.test(summary) ? summary : `${summary}.`} ${base.description}` : base.description, DESCRIPTION_MAX);
  const week = page.weekStart ? `, ${formatWeek(page.weekStart)}` : "";
  const ogAlt =
    isSingle(page.ref)
      ? `${SITE_NAME} 공유 그림: ${SINGLE_TEXT[page.ref.unit].title}`
      : `${SITE_NAME} 공유 그림: ${normalizeText(page.name)}${week}`;

  return { title: clampText(base.title, 80), description, ogAlt };
}

/** 색인 허용. 모든 공개 페이지에 같은 값을 둬요. */
export const INDEXABLE = { index: true, follow: true } as const;

/** 한 페이지의 메타데이터. */
export function pageMetadata(page: SeoPage): Metadata {
  const text = pageText(page);
  const url = absoluteUrl(pagePath(page.ref));
  const image = { url: absoluteUrl(ogImagePath(page)), ...OG_IMAGE_SIZE, alt: text.ogAlt, type: "image/png" };
  return {
    title: { absolute: text.title },
    description: text.description,
    alternates: { canonical: url },
    robots: INDEXABLE,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      url,
      title: text.title,
      description: text.description,
      images: [image],
    },
    twitter: {
      card: "summary_large_image",
      title: text.title,
      description: text.description,
      images: [image.url],
    },
  };
}

/**
 * 목록에 없는 화면의 메타데이터: 부모님께 보낸 링크, 답을 받은 링크, 휴대폰 폭마다 보는 화면. 사이트맵에는 넣지
 * 않아요. `path`와 `image`는 사이트 안의 경로예요.
 */
export function sharedMetadata({ title, description, path, image }: { title: string; description: string; path: string; image: string }): Metadata {
  const full = withSiteName(title);
  const url = absoluteUrl(path);
  const picture = { url: absoluteUrl(image), ...OG_IMAGE_SIZE, alt: title, type: "image/png" };
  return {
    title: { absolute: full },
    description,
    alternates: { canonical: url },
    robots: INDEXABLE,
    openGraph: { type: "website", siteName: SITE_NAME, locale: SITE_LOCALE, url, title, description, images: [picture] },
    twitter: { card: "summary_large_image", title, description, images: [picture.url] },
  };
}

/**
 * 루트 레이아웃이 자기 메타데이터에 펼쳐 넣는 기본값. 제목은 넣지 않아요(레이아웃의 제목
 * 틀을 그대로 두려는 것). 정식 주소와 공유 주소(og:url)도 넣지 않아요. 넣으면 자기 값을
 * 정하지 않은 하위 페이지가 모두 첫 화면 주소를 물려받아요.
 *
 * ```ts
 * export const metadata: Metadata = { ...rootMetadata(), title: { default: ..., template: ... } };
 * ```
 */
export function rootMetadata(home: SeoPage = HOME_PAGE): Metadata {
  const text = pageText(home);
  const image = { url: absoluteUrl(ogImagePath(home)), ...OG_IMAGE_SIZE, alt: text.ogAlt, type: "image/png" };
  return {
    metadataBase: new URL(siteUrl()),
    applicationName: SITE_NAME,
    description: text.description,
    robots: INDEXABLE,
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      locale: SITE_LOCALE,
      title: text.title,
      description: text.description,
      images: [image],
    },
    twitter: { card: "summary_large_image", title: text.title, description: text.description, images: [image.url] },
  };
}

/** 목록에 없는 페이지의 메타데이터. 화면은 이와 함께 `notFound()`로 404를 돌려줘요. */
export function notFoundMetadata(): Metadata {
  return {
    title: { absolute: withSiteName("찾는 페이지가 없어요") },
  };
}

/** 페이지 주소를 절대 주소로. 화면에서 공유 링크를 만들 때 써요. */
export function pageUrl(ref: PageRef): string {
  return absoluteUrl(pagePath(ref));
}
