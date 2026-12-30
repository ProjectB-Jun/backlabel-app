import { SERVER_ENV } from "@/lib/contracts";
import { isAuthorizedCron } from "@/lib/snapshot/auth";
import { vercelBlobStore } from "@/lib/snapshot/blob-store";
import { runCollector, type CollectOutcome } from "@/lib/snapshot/collector";
import { COLLECT_LIMITS } from "@/lib/snapshot/plan";
import { safeErrorSummary } from "@/lib/snapshot/safe-log";
import { genrankCallers } from "./callers";
import { GENRANK_COLLECT_PLAN } from "./genrank-plan";

/**
 * 수집기 경로. Vercel 예약 실행(vercel.json의 crons)이 운영 배포에서 GET으로 불러요.
 * CRON_SECRET이 맞지 않으면 아무것도 하지 않고 401을 돌려줘요.
 *
 * 응답에는 실행 요약(호출 수, 측정 주, 진행)만 담아요. 키와 응답 본문은 담지 않아요.
 *
 * 예약(vercel.json)은 하루 한 번짜리 네 개예요: UTC 0, 6, 12, 18시(한국 9, 15, 21, 3시).
 * Hobby 요금제는 하루 한 번짜리 예약만 받고, 정한 시각의 한 시간 안에 실행해요.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const HTTP_STATUS: Record<CollectOutcome, number> = {
  done: 200,
  partial: 200,
  budget_exhausted: 200,
  paused: 200,
  busy: 200,
  stopped: 502,
  not_connected: 503,
};

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env[SERVER_ENV.cronSecret])) {
    return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const summary = await runCollector({
      blob: vercelBlobStore(),
      plan: GENRANK_COLLECT_PLAN,
      callers: genrankCallers(),
      limits: COLLECT_LIMITS,
    });
    // busy는 200이고 상태에도 남지 않아서, 서버 기록에 남겨야 되풀이되는 것을 알 수 있어요.
    if (summary.outcome === "busy") console.warn("collector busy: another run holds the state");
    return Response.json(summary, {
      status: HTTP_STATUS[summary.outcome],
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    // 응답에는 오류 내용을 싣지 않아요. 서버 기록에는 오류 종류와, 비밀 값을 가린 메시지만 남겨요.
    console.error(`collector failed: ${safeErrorSummary(error)}`);
    return Response.json({ outcome: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
