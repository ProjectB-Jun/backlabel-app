import "server-only";
import { GENRANK_ENDPOINTS, type GenRankEndpoint, type SnapshotParams } from "@/lib/contracts";
import { getGenRankClient, type GenRankClient } from "@/lib/genrank";
import type { CollectorCall, GenRankCallers } from "@/lib/snapshot/collector";

/**
 * 수집기가 부를 GenRank 접근 함수. 1번 묶음의 클라이언트(키는 서버 환경 변수에서 읽음)를
 * 경로 이름마다 이어요. 매개변수 모양은 경로마다 다르고, 수집 계획(genrank-plan.ts)이
 * 경로에 맞는 이름으로 적어 넘겨요. 틀린 매개변수는 접근 함수가 부르지 않고
 * bad_request로 돌려줘요.
 */
export function genrankCallers(
  client: Pick<GenRankClient, GenRankEndpoint> = getGenRankClient(),
): GenRankCallers {
  const callers: GenRankCallers = {};
  for (const endpoint of GENRANK_ENDPOINTS) {
    const call: CollectorCall = (params: SnapshotParams, options) =>
      (client[endpoint] as unknown as CollectorCall)(params, options);
    callers[endpoint] = call;
  }
  return callers;
}
