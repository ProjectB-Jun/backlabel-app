import type { MetadataRoute } from "next";
import { buildRobots } from "@/lib/seo/sitemap";

// robots.txt: 모든 검색엔진에 모든 공개 주소의 색인을 허용해요.
export default function robots(): MetadataRoute.Robots {
  return buildRobots();
}
