import type { MetadataRoute } from "next";
import { pageCatalog } from "@/lib/seo/catalog";
import { buildSitemap } from "@/lib/seo/sitemap";

// 사이트맵: 검색엔진이 따로 열리는 주소를 모두 찾게 해요(검색 노출).
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap(await pageCatalog.list());
}
