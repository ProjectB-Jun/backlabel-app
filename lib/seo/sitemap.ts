import type { MetadataRoute } from "next";
import type { SeoPage } from "./catalog";
import { ogImagePath } from "./metadata";
import { pagePath } from "./routes";
import { absoluteUrl } from "./site";

/**
 * 사이트맵과 robots.txt의 내용. app/sitemap.ts와 app/robots.ts가 이 함수를 불러요.
 * 색인을 막는 줄(Disallow)은 두지 않아요.
 */

export function buildSitemap(pages: readonly SeoPage[]): MetadataRoute.Sitemap {
  return pages.map((page) => ({
    url: absoluteUrl(pagePath(page.ref)),
    lastModified: page.lastModified ?? undefined,
    changeFrequency: "weekly",
    priority: page.ref.unit === "home" ? 1 : 0.7,
    images: [absoluteUrl(ogImagePath(page))],
  }));
}

export function buildRobots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
