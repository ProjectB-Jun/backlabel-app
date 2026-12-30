import type { Clock } from "../limiter";

/**
 * 시험 도우미: 흉내 낸 시계와 가짜 fetch. 시험 파일에서만 불러요.
 * 배포용 코드에서는 쓰지 않아요.
 */

export interface FakeClock extends Clock {
  /** sleep이 불린 길이들. */
  sleeps: number[];
  advance(ms: number): void;
}

export function fakeClock(startIso = "2026-12-21T01:00:00.000Z"): FakeClock {
  let now = Date.parse(startIso);
  const sleeps: number[] = [];
  return {
    sleeps,
    now: () => now,
    sleep: async (ms) => {
      sleeps.push(ms);
      now += ms;
    },
    advance: (ms) => {
      now += ms;
    },
  };
}

export interface FakeResponseSpec {
  status: number;
  headers?: Record<string, string>;
  body?: unknown;
  /** 본문을 JSON이 아닌 글로 보낼 때. */
  rawBody?: string;
}

export interface SentRequest {
  url: string;
  headers: Record<string, string>;
  redirect: RequestRedirect | undefined;
  atMs: number;
}

/** 차례대로 응답을 돌려주는 가짜 fetch. 보낸 요청을 기록해요. */
export function fakeFetch(clock: Clock, responses: Array<FakeResponseSpec | Error>) {
  const sent: SentRequest[] = [];
  const queue = [...responses];
  const impl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, name) => {
      headers[name] = value;
    });
    sent.push({ url: String(input), headers, redirect: init?.redirect, atMs: clock.now() });
    const next = queue.shift();
    if (!next) throw new Error("가짜 응답이 더 없어요");
    if (next instanceof Error) throw next;
    const text =
      next.rawBody ?? (next.body === undefined || next.body === null ? null : JSON.stringify(next.body));
    return new Response(next.status === 304 ? null : text, { status: next.status, headers: next.headers });
  }) as typeof fetch;
  return { impl, sent, remaining: () => queue.length };
}
