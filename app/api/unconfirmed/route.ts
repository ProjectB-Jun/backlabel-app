import { homeShelf } from "@/lib/snapshot";

/**
 * 아직 확인하지 않은 이름과 회사의 짝. 신고 자료를 보고 `lib/match/confirmed.ts`에 적을 때 무엇을 볼지 알려 줘요.
 * 화면에 이미 나오는 순위의 이름과 신고 자료만 내보내고, 회수와 처분 기록이 있는지는 알려 주지 않아요.
 * 기록을 먼저 보면 판단이 기울 수 있어서예요.
 *
 * 누구나 열 수 있는 주소라, 상태 경로처럼 Vercel CDN에 10분 동안 맡겨 둬요.
 */
export const dynamic = "force-dynamic";

const CACHE = "public, max-age=0, s-maxage=600, stale-while-revalidate=60";

export async function GET(): Promise<Response> {
  const { status, shelf } = await homeShelf();
  if (status === "error") {
    return Response.json(
      { error: "storage_unavailable" },
      { status: 503, headers: { "Cache-Control": "public, max-age=0, s-maxage=60" } },
    );
  }
  const pairs = (shelf?.entries ?? []).flatMap((entry) =>
    entry.makers
      .filter((maker) => maker.confirmed === null)
      .map((maker) => ({
        entityId: entry.id,
        name: entry.name,
        makerId: maker.id,
        company: maker.name,
        by: maker.by,
        products: maker.products.map((product) => product.name),
      })),
  );
  return Response.json({ status, weekStart: shelf?.weekStart ?? null, pairs }, { headers: { "Cache-Control": CACHE } });
}
