import "server-only";
import type { SnapshotParams } from "@/lib/contracts";
import { ENDPOINT_SPECS, latestCompletedWeek, type EndpointSpec, type MeasurementStatusBody } from "@/lib/genrank";
import { sourceUrl } from "@/lib/genrank/source-url";
import {
  COLLECT_ITEMS,
  MEASUREMENT_STATUS_ITEM,
  type CollectItem,
  type CollectPlan,
  type UnwrappedData,
} from "@/lib/snapshot/plan";

/**
 * GenRank에 맞춘 수집 계획. 수집기(lib/snapshot/collector.ts)는 경로의 모양을 모르고, 여기서
 * 1번 묶음의 함수로 저장본 열쇠, 본문, 원본 주소를 만들어 넘겨요.
 */

/**
 * 저장본 열쇠를 만들 때만 쓰는 자리 채움 측정 주(일요일). 개체 상세는 요청을 만들 때
 * `asOfWeek`가 있어야 하지만 그 값은 요청 주소에 들어가지 않아서, 열쇠는 이 값과 상관없어요.
 */
const KEY_WEEK_PLACEHOLDER = "1970-01-04";

function keyFor(item: CollectItem, params: SnapshotParams) {
  const spec = ENDPOINT_SPECS[item.endpoint] as EndpointSpec<never, never>;
  const withWeek = item.weekParam === "asOfWeek" ? { ...params, asOfWeek: KEY_WEEK_PLACEHOLDER } : params;
  const built = spec.build(withWeek as never);
  if (!built.ok) return null;
  return { path: built.request.path, params: built.request.params };
}

function unwrap(data: unknown): UnwrappedData {
  const payload = (data ?? {}) as { body?: unknown; methodologyVersion?: unknown; staleSince?: unknown };
  return {
    body: payload.body ?? null,
    methodologyVersion: typeof payload.methodologyVersion === "string" ? payload.methodologyVersion : null,
    staleSince: typeof payload.staleSince === "string" ? payload.staleSince : null,
  };
}

/** 개체 상세 본문의 슬러그. 응답 모양은 1번 묶음의 EntityDetailBody를 따라요. */
function entitySlug(body: unknown): string | null {
  const entity = (body as { entity?: { slug?: unknown } } | null)?.entity;
  return typeof entity?.slug === "string" ? entity.slug : null;
}

function sourceUrlFor(item: CollectItem, params: SnapshotParams, body: unknown): string | null {
  const source = item.source;
  if (!source) return null;
  const value = "param" in source ? params[source.param] : entitySlug(body);
  if (typeof value !== "string") return null;
  return sourceUrl(source.kind, value);
}

function finishedWeek(statusBody: unknown) {
  return latestCompletedWeek((statusBody ?? {}) as Pick<MeasurementStatusBody, "runs">);
}

export const GENRANK_COLLECT_PLAN: CollectPlan = {
  status: MEASUREMENT_STATUS_ITEM,
  items: COLLECT_ITEMS,
  finishedWeek,
  keyFor,
  unwrap,
  sourceUrlFor,
};
