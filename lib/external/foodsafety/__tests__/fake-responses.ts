import type { Clock } from "../limits";
import type { FoodSafetyServiceId } from "../services";

/**
 * 시험 도우미: 가짜 응답, 흉내 낸 시계, 가짜 fetch. 시험 파일에서만 불러요.
 *
 * 가짜 응답의 칸 이름은 식품안전나라 서비스 설명 페이지에서 읽은 것이에요. 수집기가 옮기는 칸은 실제
 * 응답에도 모두 있어요. 업소명, 제품명, 사람 이름, 주소, 전화는 모두 지어낸 값이에요. 대표자명·주소·전화 칸의
 * 이름은 설명 페이지에서 읽지 못해 짐작해 넣었어요(버려지는지 보려는 용도).
 */

// 시험용 가짜 키. 주소 경로에 들어가므로 인코딩이 필요한 글자를 섞었어요.
export const TEST_KEY = "fs-test+key/not=real";

export function okBody(service: FoodSafetyServiceId, rows: unknown[], totalCount: number | string) {
  return {
    [service]: {
      total_count: String(totalCount),
      row: rows,
      RESULT: { MSG: "정상처리되었습니다.", CODE: "INFO-000" },
    },
  };
}

export function codeBody(service: FoodSafetyServiceId, code: string, msg = "시험용 메시지") {
  return { [service]: { total_count: "0", RESULT: { MSG: msg, CODE: code } } };
}

/** 서비스까지 가지 못한 오류가 최상위에 RESULT만 담아 올 때의 꼴(짐작). */
export function topLevelCodeBody(code: string, msg = "시험용 메시지") {
  return { RESULT: { MSG: msg, CODE: code } };
}

export function productRow(n: number, overrides: Record<string, unknown> = {}) {
  return {
    LCNS_NO: `1990000${String(n).padStart(4, "0")}`,
    BSSH_NM: "가상건강제조(주)",
    PRDLST_REPORT_NO: `2020001000${String(n).padStart(4, "0")}`,
    PRDLST_NM: `시험용 비타민 정 ${n}`,
    PRMS_DT: "20201015",
    PRIMARY_FNCLTY: "시험용 기능성 문구",
    IFTKN_ATNT_MATR_CN: "시험용 주의사항",
    NTK_MTHD: "1일 1회, 1회 1정을 물과 함께 섭취",
    STDR_STND: "1) 성상: 시험용 정제\n2) 비타민C: 표시량(100 mg/ 1560 mg)의 80 ~ 150%",
    PRODUCTION: "아니오",
    INDUTY_CD_NM: "건강기능식품전문제조업",
    INDIV_RAWMTRL_NM: "시험용 원재료",
    LAST_UPDT_DTM: "2026-12-01 10:00:00",
    ...overrides,
  };
}

export function recallRow(n: number, overrides: Record<string, unknown> = {}) {
  return {
    RTRVLDSUSE_SEQ: String(900000 + n),
    PRDTNM: `시험용 유산균 ${n}`,
    BSSHNM: "가상바이오식품",
    PRDLST_REPORT_NO: `2020001000${String(n).padStart(4, "0")}`,
    LCNS_NO: `1990000${String(n).padStart(4, "0")}`,
    RTRVLPRVNS: "시험용 회수 사유",
    RTRVL_GRDCD_NM: "3등급",
    PRDLST_TYPE: "건강기능식품",
    PRDLST_CD_NM: "프로바이오틱스",
    CRET_DTM: "2026-11-30 14:22:10.0",
    IMG_FILE_PATH: "https://example.invalid/fake-product-photo.jpg",
    BRCDNO: "8800000000000",
    // 짐작한 개인 정보 칸. 결과에 남으면 안 돼요.
    ADDR: "가상시 가상구 지어낸로 1",
    TELNO: "000-0000-0000",
    ...overrides,
  };
}

export function dispositionRow(n: number, overrides: Record<string, unknown> = {}) {
  return {
    DSPSDTLS_SEQ: String(700000 + n),
    PRCSCITYPOINT_BSSHNM: "가상건강제조(주)",
    INDUTY_CD_NM: "건강기능식품전문제조업",
    LCNS_NO: `1990000${String(n).padStart(4, "0")}`,
    DSPS_DCSNDT: "20260301",
    DSPS_TYPECD_NM: "시정명령",
    DSPSCN: "시험용 처분 내용",
    VILTCN: "시험용 위반 내용",
    LAWORD_CD_NM: "시험용 법령",
    PUBLIC_DT: "20270301",
    DSPS_INSTTCD_NM: "가상시청",
    // 짐작한 개인 정보 칸. 결과에 남으면 안 돼요.
    PRSDNT_NM: "홍가상",
    ADDR: "가상시 가상구 지어낸로 2",
    TELNO: "000-1111-2222",
    ...overrides,
  };
}

export interface FakeClock extends Clock {
  sleeps: number[];
}

export function fakeClock(startIso = "2026-12-21T12:00:00.000Z"): FakeClock {
  let now = Date.parse(startIso);
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
  };
}

export interface FakeResponseSpec {
  status?: number;
  body?: unknown;
  /** 본문을 JSON이 아닌 글로 보낼 때. */
  rawBody?: string;
  headers?: Record<string, string>;
}

export interface SentRequest {
  url: string;
  redirect: RequestRedirect | undefined;
  atMs: number;
}

/** 차례대로 응답을 돌려주는 가짜 fetch. 보낸 요청을 기록해요. */
export function fakeFetch(clock: Clock, responses: Array<FakeResponseSpec | Error>) {
  const sent: SentRequest[] = [];
  const queue = [...responses];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), redirect: init?.redirect, atMs: clock.now() });
    const next = queue.shift();
    if (!next) throw new Error(`가짜 응답이 더 없어요: ${String(input)}`);
    if (next instanceof Error) throw next;
    const text = next.rawBody ?? JSON.stringify(next.body ?? null);
    return new Response(text, { status: next.status ?? 200, headers: next.headers });
  }) as typeof fetch;
  return { impl, sent, remaining: () => queue.length };
}
