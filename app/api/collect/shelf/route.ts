import { HOME_TOPIC, SERVER_ENV } from "@/lib/contracts";
import { sourceUrl } from "@/lib/genrank/source-url";
import { isAuthorizedCron } from "@/lib/snapshot/auth";
import { vercelBlobStore } from "@/lib/snapshot/blob-store";
import { GENRANK_SOURCE } from "@/lib/snapshot/keys";
import { RANKING_ITEM } from "@/lib/snapshot/plan";
import { safeErrorSummary } from "@/lib/snapshot/safe-log";
import { runShelfBuilder } from "@/lib/snapshot/shelf";
import { GENRANK_COLLECT_PLAN } from "../genrank-plan";

/**
 * 선반을 만드는 경로. Vercel 예약 실행이 운영 배포에서 GET으로 불러요.
 * CRON_SECRET이 없거나 맞지 않으면 아무것도 하지 않고 401을 돌려줘요.
 *
 * 저장해 둔 순위와 식품안전나라 자료만 읽고, 바깥 API는 부르지 않아요. 예약(vercel.json)은
 * UTC 2, 8, 14, 20시예요. 예약은 정한 시각의 한 시간 안에 아무 때나 돌아서, 두 수집기(0, 6, 12,
 * 18시)가 끝난 뒤에 돌도록 두 시간씩 뒤에 뒀어요. 재료가 그대로면 큰 자료를 읽지 않고 끝나요.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env[SERVER_ENV.cronSecret])) {
    return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const key = RANKING_ITEM && GENRANK_COLLECT_PLAN.keyFor(RANKING_ITEM, RANKING_ITEM.params);
    const summary = await runShelfBuilder({
      blob: vercelBlobStore(),
      topic: HOME_TOPIC,
      rankingKey: key && { source: GENRANK_SOURCE, ...key },
      sourceUrl,
      codeVersion: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    });
    return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error(`shelf builder failed: ${safeErrorSummary(error)}`);
    return Response.json({ outcome: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
