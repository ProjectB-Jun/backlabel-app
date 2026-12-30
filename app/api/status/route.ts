import { readCollectorStatus } from "@/lib/snapshot";

/**
 * 상태 경로. 저장본의 측정 주, 마지막 수집 시각, 마지막 응답 코드, 남은 한도와
 * 마지막으로 성공한 수집 시각만 내보내요.
 * 키와 응답 본문은 내보내지 않아요. 키 없이 운영 연결을 확인하는 창구예요.
 *
 * 누구나 열 수 있는 주소라, Vercel CDN에 10분 동안 맡겨 둬요. 여러 번 열어도
 * Blob 읽기(Hobby 한 달 10,000번)가 10분에 한 번 넘게 늘지 않아요.
 */
export const dynamic = "force-dynamic";

const CACHE = "public, max-age=0, s-maxage=600, stale-while-revalidate=60";

export async function GET(): Promise<Response> {
  try {
    const status = await readCollectorStatus();
    return Response.json(status, { headers: { "Cache-Control": CACHE } });
  } catch {
    return Response.json(
      { error: "storage_unavailable" },
      { status: 503, headers: { "Cache-Control": "public, max-age=0, s-maxage=60" } },
    );
  }
}
