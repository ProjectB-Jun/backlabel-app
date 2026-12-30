import { pageCatalog } from "@/lib/seo/catalog";
import { renderOgImage } from "@/lib/seo/og";
import { parsePageSegments } from "@/lib/seo/routes";

// 공유 그림 경로. /og는 첫 화면, /og/<단위 이름>/<키>는 그 페이지의 그림이에요.
// 페이지 목록(lib/seo/catalog.ts)에 없는 주소는 404예요.
export const runtime = "nodejs";

const CACHE_CONTROL = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  const ref = parsePageSegments(path);
  const page = ref ? await pageCatalog.get(ref) : null;
  if (!page) {
    return new Response("공유 그림이 없는 주소예요.", {
      status: 404,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }
  return renderOgImage(page, { headers: { "cache-control": CACHE_CONTROL } });
}
