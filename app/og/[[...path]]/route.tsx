import { kindCounts, readPills } from "@/lib/pill";
import { pageCatalog } from "@/lib/seo/catalog";
import { ASK_LINES, TRAY_LINES, pillLines, renderOgImage, renderTrayImage } from "@/lib/seo/og";
import { parsePageSegments } from "@/lib/seo/routes";
import { trayIfReadable } from "@/lib/snapshot";
import { openingOf, pillItems } from "../../tray-view";

// 공유 그림 경로. /og는 첫 화면, /og/<단위 이름>/<키>는 그 페이지, /og/ask/<알>은 부모님께 보내는 링크의 그림이에요.
// 페이지 목록(lib/seo/catalog.ts)에 없는 주소와 읽을 수 없는 알은 404예요.
export const runtime = "nodejs";

const CACHE_CONTROL = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";
const headers = { "cache-control": CACHE_CONTROL };

/** 그림에 쟁반과 알을 그리는 화면. */
const TRAY_UNITS: readonly string[] = ["pills", "mine", "send", "draw", "kind", "pill"];

const missing = () =>
  new Response("공유 그림이 없는 주소예요.", {
    status: 404,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

export async function GET(_request: Request, { params }: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await params;
  if (path[0] === "ask" && path.length > 1) {
    const pills = path.length === 2 ? readPills(path[1]) : null;
    return pills ? renderTrayImage(ASK_LINES, pills[0], { headers }) : missing();
  }
  const ref = parsePageSegments(path);
  const page = ref ? await pageCatalog.get(ref) : null;
  if (!page) return missing();
  if (!TRAY_UNITS.includes(page.ref.unit)) return renderOgImage(page, { headers });
  const tray = await trayIfReadable();
  const items = tray ? pillItems(tray) : [];
  const key = "key" in page.ref ? page.ref.key : null;
  if (page.ref.unit === "pill") {
    const pill = items.find(({ reportNo }) => reportNo === key);
    return pill ? renderTrayImage(pillLines(pill), pill, { headers }) : missing();
  }
  // 종류 화면에는 그 종류에서 가장 긴 알을 놓아요.
  const longest = items.filter(({ kind }) => kind === key).sort((a, b) => b.length - a.length)[0];
  return renderTrayImage(TRAY_LINES, longest ?? openingOf(items, kindCounts(items))?.heavy ?? null, { headers });
}
