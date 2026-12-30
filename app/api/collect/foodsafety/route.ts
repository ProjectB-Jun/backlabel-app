import { SERVER_ENV } from "@/lib/contracts";
import { createFoodSafetyClient } from "@/lib/external/foodsafety";
import { isAuthorizedCron } from "@/lib/snapshot/auth";
import { vercelBlobStore } from "@/lib/snapshot/blob-store";
import { runFoodSafetyCollector, type FoodSafetyRunOutcome } from "@/lib/snapshot/foodsafety/collector";
import { safeErrorSummary } from "@/lib/snapshot/safe-log";

/**
 * 식품안전나라 수집기 경로. Vercel 예약 실행이 운영 배포에서 GET으로 불러요.
 * CRON_SECRET이 없거나 맞지 않으면 아무것도 하지 않고 401을 돌려줘요.
 *
 * 예약(vercel.json)은 UTC 0, 6, 12, 18시(한국 9, 15, 21, 3시) 네 개예요. 정한 시각의 한 시간 안에
 * 아무 때나 돌아요. 낮 시간 한도(한국 06~19시)에 걸리는 때에는 끝까지 받은 것을 확인하기 전에만 불러요.
 *
 * GenRank 수집기(/api/collect)와 경로, 상태 파일, 실행 중 표시가 따로라 한쪽이 실패해도 다른 쪽은
 * 그대로 돌아요. 한 경로에 둘을 넣으면 GenRank의 240초에 이 수집기의 시간이 더해져 함수 한도(300초)를
 * 넘을 수 있어요.
 *
 * 응답에는 실행 요약(호출 수, 서비스별 결과, 칸 이름 맞춤 검사)만 담아요. 키, 응답 원문, 응답
 * 메시지는 담지 않아요.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const HTTP_STATUS: Record<FoodSafetyRunOutcome, number> = {
  done: 200,
  partial: 200,
  skipped: 200,
  busy: 200,
  failed: 502,
};

export async function GET(request: Request): Promise<Response> {
  if (!isAuthorizedCron(request.headers.get("authorization"), process.env[SERVER_ENV.cronSecret])) {
    return new Response("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  try {
    // 예약 실행 한 번에 클라이언트 하나. 세 서비스가 같이 써서 호출 수 상한과 간격을 한 곳에서 세요.
    // 키는 클라이언트가 서버 환경 변수에서 읽어요. 없으면 부르지 않고 no_key를 돌려줘요.
    const summary = await runFoodSafetyCollector({ blob: vercelBlobStore(), client: createFoodSafetyClient() });
    // busy는 200이고 상태에도 남지 않아서, 서버 기록에 남겨야 되풀이되는 것을 알 수 있어요.
    if (summary.outcome === "busy") console.warn("foodsafety collector busy: another run holds the state");
    return Response.json(summary, {
      status: HTTP_STATUS[summary.outcome],
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error(`foodsafety collector failed: ${safeErrorSummary(error)}`);
    return Response.json({ outcome: "error" }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
