/**
 * 식품안전나라 Open API 호출 한도 값. 호출 간격과 횟수 상한은 이 파일 한 곳에서만 정해요.
 *
 * 서비스 설명 페이지에서 읽은 한도(확인 전, 실제 응답으로 본 적 없음):
 * - 한 번에 받을 수 있는 건수는 1,000건까지예요(넘으면 ERROR-336).
 * - 증분 인자(CHNG_DT)를 쓰지 않으면 한 시간에 100회까지예요(넘으면 INFO-320).
 * - 06시~19시(한국 시간)에는 인증키·서비스별 300회까지예요(넘으면 ERROR-503). 그 시간대 전체인지
 *   시간당인지는 문장만으로는 알 수 없었어요.
 * - 서비스마다 "API호출제한" 숫자(I0030 1,000, I0490 2,000, I0470 500)가 적혀 있는데 단위는 없었어요.
 *
 * 그래서 아래 값은 위 숫자 가운데 가장 빡빡한 해석에도 들어가게 잡은 이 모듈의 설계 값이에요.
 * 클라이언트 하나(예약 실행 한 번)가 모든 서비스를 합쳐 `maxCallsPerRun`번까지만 불러요.
 * 예약 실행이 하루 네 번이면 하루 최대 80번이라, 시간당 100회와 낮 300회 어느 쪽으로 읽어도 넘지 않아요.
 */

export interface FoodSafetyLimits {
  /** 한 번에 받을 건수. API 최대값이에요. */
  pageSize: number;
  /** 앞 호출을 보낸 시각에서 이만큼 지나야 다음 호출을 보내요. */
  minIntervalMs: number;
  /** 클라이언트 하나가 보낼 수 있는 호출 수. 넘으면 부르지 않고 budget_exhausted로 돌려줘요. */
  maxCallsPerRun: number;
  /** 응답을 기다리는 최대 시간. 넘으면 network 실패. */
  timeoutMs: number;
}

export const FOODSAFETY_LIMITS: Readonly<FoodSafetyLimits> = Object.freeze({
  pageSize: 1_000,
  minIntervalMs: 1_500,
  maxCallsPerRun: 20,
  timeoutMs: 20_000,
});

/** 낮 시간 한도가 걸리는 한국 시간. 시작 시는 포함하고 끝 시는 빼요. */
export const DAYTIME_LIMIT_HOURS_KST = Object.freeze({ start: 6, end: 19 });

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/**
 * 지금이 낮 시간 한도(06시~19시, 한국 시간)가 걸리는 때인지. 수집 예약을 고를 때 써요.
 * 증분 받기는 19시~06시 사이에 부르는 편이 안전해요.
 */
export function isDaytimeLimitWindow(nowMs: number): boolean {
  const hour = new Date(nowMs + KST_OFFSET_MS).getUTCHours();
  return hour >= DAYTIME_LIMIT_HOURS_KST.start && hour < DAYTIME_LIMIT_HOURS_KST.end;
}

/**
 * 오늘 바뀐 자료를 부를 수 있는 때인지. 19시(한국 시간) 전에 오늘 날짜를 증분 인자로 부르면 INFO-700
 * ("오늘날짜에 생성 및 변경된 데이터는 19시 이후에 호출이 가능합니다")이 와요.
 */
export function canFetchTodaysChanges(nowMs: number): boolean {
  return new Date(nowMs + KST_OFFSET_MS).getUTCHours() >= DAYTIME_LIMIT_HOURS_KST.end;
}

/** 한국 날짜 `YYYY-MM-DD`. */
export function kstDate(nowMs: number): string {
  return new Date(nowMs + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export interface Clock {
  /** 지금 시각, 유닉스 밀리초. */
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
