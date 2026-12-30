import type { GenRankFailureKind } from "@/lib/contracts";

/**
 * 호출 한도 지키기. 시계와 기다리기를 바깥에서 넣을 수 있어서 시험에서 시간을 흉내 내요.
 *
 * 지키는 것:
 * - 호출 사이 간격: 앞 호출을 보낸 시각에서 `minIntervalMs`가 지나야 다음 호출을 보내요.
 *   기본값 6,500ms는 분당 10건 아래예요. 공모전 한도(분당 30건)보다 느리지만, 2027년
 *   1월 20일부터의 기본 한도와 일요일(주간 측정일이라 기본 한도)에도 그대로 맞아요.
 * - 멈춤: 429나 503이 기다릴 시간을 알려 주면 그때까지 부르지 않아요. 문서에 따르면
 *   일찍 다시 부르면 또 거절되고 그 거절도 분당 한도에 셈해요.
 * - 분당 남은 수가 0이면 X-RateLimit-Reset 시각까지 멈춰요.
 *
 * 멈출 시간이 `maxWaitMs`보다 길거나 하루·한 달 한도(quota)라면 기다리지 않고 바로
 * 실패로 돌려줘요. 서버 함수는 실행 시간에 끝이 있어서, 긴 대기는 다음 예약 실행에 넘겨요.
 */

export interface Clock {
  /** 지금 시각, 유닉스 밀리초. */
  now(): number;
  sleep(ms: number): Promise<void>;
}

export const systemClock: Clock = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};

export interface LimiterOptions {
  minIntervalMs?: number;
  maxWaitMs?: number;
  clock?: Clock;
}

export const DEFAULT_MIN_INTERVAL_MS = 6_500;
export const DEFAULT_MAX_WAIT_MS = 20_000;

/** 머리말이 기다릴 시간을 알려 주지 않은 429에 쓰는 값. */
export const FALLBACK_RATE_LIMIT_PAUSE_SECONDS = 60;
export const FALLBACK_QUOTA_PAUSE_SECONDS = 3_600;

/** 지금 멈춰 있는 까닭과 끝나는 시각. */
export interface Pause {
  kind: Extract<GenRankFailureKind, "rate_limited" | "quota" | "unavailable">;
  untilMs: number;
}

/** 호출 전 판단: 보내도 됨, 또는 보내지 않고 이 실패로 돌려줌. */
export type Admission = { go: true } | { go: false; kind: Pause["kind"]; retryAfterSeconds: number };

export class RateLimiter {
  private readonly minIntervalMs: number;
  private readonly maxWaitMs: number;
  readonly clock: Clock;
  private lastSentAtMs: number | null = null;
  private pause: Pause | null = null;
  /** 앞 호출이 대기열에 있으면 다음 호출은 그 뒤에 서요. 한 번에 하나씩만 보내요. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(options: LimiterOptions = {}) {
    this.minIntervalMs = options.minIntervalMs ?? DEFAULT_MIN_INTERVAL_MS;
    this.maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
    this.clock = options.clock ?? systemClock;
  }

  /** 지금의 멈춤. 수집기가 다음 실행에 넘기려고 저장할 수 있어요. */
  currentPause(): Pause | null {
    if (this.pause && this.pause.untilMs <= this.clock.now()) this.pause = null;
    return this.pause;
  }

  /** 지난 실행에서 저장해 둔 멈춤을 이어받아요. 더 늦게 끝나는 쪽을 남겨요. */
  restorePause(pause: Pause | null): void {
    if (!pause) return;
    if (!this.pause || pause.untilMs > this.pause.untilMs) this.pause = pause;
  }

  /** 응답이 알려 준 기다릴 시간만큼 멈춰요. */
  pauseFor(kind: Pause["kind"], seconds: number): void {
    this.restorePause({ kind, untilMs: this.clock.now() + seconds * 1000 });
  }

  /** 정해진 시각까지 멈춰요. */
  pauseUntil(kind: Pause["kind"], untilMs: number): void {
    this.restorePause({ kind, untilMs });
  }

  /**
   * 호출 하나를 한도 안에서 돌려요. 멈춤이 짧으면 기다리고, 길면 `refuse`로 만든 값을
   * 부르지 않고 돌려줘요.
   */
  run<T>(send: () => Promise<T>, refuse: (kind: Pause["kind"], retryAfterSeconds: number) => T): Promise<T> {
    const next = this.queue.then(async () => {
      const admission = await this.admit();
      if (!admission.go) return refuse(admission.kind, admission.retryAfterSeconds);
      this.lastSentAtMs = this.clock.now();
      return send();
    });
    // 실패해도 대기열은 이어 가요.
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async admit(): Promise<Admission> {
    const pause = this.currentPause();
    if (pause) {
      const waitMs = pause.untilMs - this.clock.now();
      if (pause.kind === "quota" || waitMs > this.maxWaitMs) {
        return { go: false, kind: pause.kind, retryAfterSeconds: Math.ceil(waitMs / 1000) };
      }
      await this.clock.sleep(waitMs);
      this.pause = null;
    }
    if (this.lastSentAtMs !== null) {
      const waitMs = this.lastSentAtMs + this.minIntervalMs - this.clock.now();
      if (waitMs > 0) await this.clock.sleep(waitMs);
    }
    return { go: true };
  }
}
