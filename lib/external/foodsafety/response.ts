import type { FoodSafetyServiceId } from "./services";

/**
 * 식품안전나라 응답 읽기: 결과 코드 나누기, 응답 모양 읽기, 키 가리기.
 *
 * 아래 모양과 코드는 서비스 설명 페이지의 응답 예시와 메시지 표에서 읽은 것이에요. 정상 응답(INFO-000)의
 * 모양은 실제로 확인했고, 오류 응답은 확인 전이에요.
 * - 응답 최상위 칸은 서비스 ID 이름이에요. 예: `{"I0030": {"total_count": "2", "row": [...], "RESULT": {...}}}`
 * - 인증키 오류처럼 서비스까지 가지 못한 응답은 최상위에 `RESULT`만 올 수 있다고 보고 그 꼴도 받아요.
 * - `RESULT`의 칸 이름은 `CODE`, `MSG`로 보고 있어요.
 */

/** 결과 코드를 나눈 종류. 클라이언트의 실패 종류와 같은 이름을 써요. */
export type ResultCodeKind =
  | "ok"
  | "empty"
  | "not_applied"
  | "application_invalid"
  | "limited"
  | "request_error"
  | "server_error"
  | "unknown_code";

/**
 * - INFO-000: 정상
 * - INFO-200: 해당하는 자료가 없음
 * - INFO-110: 이 서비스를 활용신청하지 않은 키
 * - INFO-120: 활용신청 상태가 유효하지 않음(승인 대기인지 다른 상태인지는 확인 전)
 * - INFO-300, INFO-320, INFO-330, ERROR-503: 호출 한도(INFO-320은 증분 인자 없이 시간당 100회 초과,
 *   ERROR-503은 06~19시 300회 초과, INFO-330은 파일 내려받기 하루 10회 초과)
 * - ERROR-3xx: 요청이 틀림(ERROR-336은 한 번에 1,000건 초과)
 * - 그 밖의 ERROR-xxx: 서버 쪽 오류
 */
export function classifyResultCode(code: string): ResultCodeKind {
  switch (code) {
    case "INFO-000":
      return "ok";
    case "INFO-200":
      return "empty";
    case "INFO-110":
      return "not_applied";
    case "INFO-120":
      return "application_invalid";
    case "INFO-300":
    case "INFO-320":
    case "INFO-330":
    case "ERROR-503":
      return "limited";
  }
  if (/^ERROR-3\d\d$/.test(code)) return "request_error";
  if (/^ERROR-\d{3}$/.test(code)) return "server_error";
  return "unknown_code";
}

/** 응답 한 줄. 칸 이름은 서비스마다 달라서 값의 모양만 정해 둬요. */
export type FoodSafetyRow = Readonly<Record<string, unknown>>;

/** 본문이 기대한 모양이 아닌 까닭. */
export type BadResponseDetail =
  /** 본문이 JSON이 아니에요. */
  | "not_json"
  /** 결과 코드(RESULT.CODE)가 없어요. */
  | "no_result_code"
  /** 정상(INFO-000)인데 서비스 ID 이름의 칸이 없어요(최상위에 RESULT만 왔어요). */
  | "not_in_service_block"
  /** 정상(INFO-000)인데 row 목록이 없어요. */
  | "no_row_array"
  /** row 목록에 줄(객체)이 아닌 값이 섞였어요. */
  | "row_not_object"
  /** 받은 줄 수가 요청한 범위와 전체 건수로 셈한 줄 수와 달라요. */
  | "row_count_mismatch"
  /** 정상(INFO-000)인데 전체 건수가 없고 줄도 0개예요. 자료가 없을 때는 INFO-200이 와야 해요. */
  | "empty_without_total";

export type ParsedBody =
  | {
      ok: true;
      code: string;
      message: string | null;
      totalCount: number | null;
      rows: FoodSafetyRow[];
      /** 서비스 ID 이름의 칸 안에서 결과를 읽었는지. false면 최상위 RESULT에서 읽었어요. */
      inServiceBlock: boolean;
      /** row가 목록이었는지. */
      hasRowArray: boolean;
      /** row 목록에서 줄(객체)이 아닌 값의 수. */
      nonObjectRows: number;
    }
  | { ok: false; detail: BadResponseDetail };

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function toCount(value: unknown): number | null {
  const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  if (!/^\d+$/.test(text)) return null;
  return Number(text);
}

/**
 * JSON 본문을 읽어 결과 코드, 전체 건수, 줄을 꺼내요. 결과 코드가 없으면 `{ ok: false }`.
 * 정상 코드인데 row 목록이 없는 것 같은 모양 문제는 클라이언트가 코드와 함께 판단해요.
 */
export function parseBody(service: FoodSafetyServiceId, body: unknown): ParsedBody {
  const top = asObject(body);
  if (!top) return { ok: false, detail: "no_result_code" };
  const block = asObject(top[service]);
  const blockResult = asObject(block?.RESULT);
  const result = blockResult ?? asObject(top.RESULT);
  const code = typeof result?.CODE === "string" ? result.CODE.trim() : "";
  if (code === "") return { ok: false, detail: "no_result_code" };
  const message = typeof result?.MSG === "string" ? result.MSG : null;
  const hasRowArray = Array.isArray(block?.row);
  const rawRows: unknown[] = hasRowArray ? (block?.row as unknown[]) : [];
  const rows = rawRows.filter((row): row is FoodSafetyRow => asObject(row) !== null);
  return {
    ok: true,
    code,
    message,
    totalCount: toCount(block?.total_count),
    rows,
    inServiceBlock: blockResult !== null,
    hasRowArray,
    nonObjectRows: rawRows.length - rows.length,
  };
}

/**
 * 정상 응답(INFO-000)의 모양이 요청과 맞는지 봐요. 맞으면 null, 아니면 까닭.
 *
 * - 서비스 ID 이름의 칸 안에 결과와 row 목록이 있어야 해요.
 * - 전체 건수를 알면 받은 줄 수가 `min(end, 전체) - start + 1`과 같아야 해요. 한 쪽이 덜 차서
 *   오면 다음 쪽으로 넘어가 빠진 줄을 모른 채 끝났다고 하게 되니까요.
 * - 전체 건수를 모르면 요청한 범위보다 많이 오지 않아야 하고, 줄이 하나 이상 있어야 해요. 자료가
 *   없을 때는 INFO-200이 오므로, 전체 건수도 줄도 없는 정상 응답은 무엇이 빠졌는지 알 수 없어요.
 *   그래서 0줄로 끝났다고 하지 않고 bad_response로 돌려줘요. 그 대가로, 전체 건수를 주지 않는
 *   응답에서 마지막 쪽이 딱 1,000건으로 차 있으면 그다음 쪽이 이 실패가 돼 끝났다고 하지 못해요.
 *   실제 응답에 전체 건수가 늘 있는지는 확인 전이에요.
 */
export function checkOkShape(
  parsed: Extract<ParsedBody, { ok: true }>,
  start: number,
  end: number,
): BadResponseDetail | null {
  if (!parsed.inServiceBlock) return "not_in_service_block";
  if (!parsed.hasRowArray) return "no_row_array";
  if (parsed.nonObjectRows > 0) return "row_not_object";
  const expected =
    parsed.totalCount === null ? null : Math.max(0, Math.min(end, parsed.totalCount) - start + 1);
  if (expected !== null && parsed.rows.length !== expected) return "row_count_mismatch";
  if (expected === null && parsed.rows.length > end - start + 1) return "row_count_mismatch";
  if (expected === null && parsed.rows.length === 0) return "empty_without_total";
  return null;
}

const MAX_MESSAGE_LENGTH = 200;
// 주소 경로의 키 자리(`/api/<키>/`)를 통째로 가려요. 응답 메시지가 요청 주소를 되풀이해도 키가 남지 않게요.
const KEY_SEGMENT = /\/api\/[^/\s"'?#]+\//g;

/**
 * 글에서 키를 지워요. 키 그대로, 주소에 넣은 꼴(인코딩한 값), 주소 경로의 키 자리를 모두 가려요.
 * 응답 메시지는 사람이 읽을 짧은 글만 남기려고 200자에서 자르고, 줄바꿈은 빈칸으로 바꿔요.
 */
export function redactSecret(text: string, secret: string | null): string {
  let out = text;
  if (secret && secret.length > 0) {
    for (const form of new Set([secret, encodeURIComponent(secret)])) {
      out = out.split(form).join("[가림]");
    }
  }
  out = out.replace(KEY_SEGMENT, "/api/[가림]/").replace(/\s+/g, " ").trim();
  return out.length > MAX_MESSAGE_LENGTH ? `${out.slice(0, MAX_MESSAGE_LENGTH)}…` : out;
}
