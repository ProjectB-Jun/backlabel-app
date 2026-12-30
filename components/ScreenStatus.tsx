import type { ReactNode } from "react";
import type { ScreenState, ScreenStatus as ScreenStatusName, WeekStart } from "@/lib/contracts";
import { STATUS_COPY, formatWeek } from "@/lib/copy";

/** `collecting`은 자료를 아직 한 번도 만들지 않은 때예요. 읽지 못한 것(`error`)과 나눠 알려요. */
type NoticeStatus = Exclude<ScreenStatusName, "ok" | "loading"> | "collecting";

function noticeText(status: NoticeStatus, week: string | null): { title: string; body: string } {
  switch (status) {
    case "empty":
      return { title: STATUS_COPY.empty.title, body: week ? STATUS_COPY.empty.body(week) : STATUS_COPY.empty.bodyNoWeek };
    case "stale":
      // 지난 저장본이 있어야 stale이에요. 측정 주가 없으면 보여 줄 것이 없으니 오류로 알려요.
      return week
        ? { title: STATUS_COPY.stale.title, body: STATUS_COPY.stale.body(week) }
        : { title: STATUS_COPY.error.title, body: STATUS_COPY.error.body };
    case "collecting":
    case "error":
      return { title: STATUS_COPY[status].title, body: STATUS_COPY[status].body };
  }
}

/**
 * 빈 결과, 지난 자료, 오류를 문장으로 알리는 칸.
 * 빈 결과에는 다른 것을 고르는 링크(`action`)가 반드시 있어야 해요. 막다른 화면을 두지 않으려는 거예요.
 */
export type ScreenNoticeProps =
  | { status: "empty"; weekStart: WeekStart | null; action: ReactNode }
  | { status: "stale" | "error" | "collecting"; weekStart: WeekStart | null; action?: ReactNode };

export function ScreenNotice({ status, weekStart, action }: ScreenNoticeProps) {
  const { title, body } = noticeText(status, weekStart ? formatWeek(weekStart) : null);
  const shown = status === "stale" && !weekStart ? "error" : status;
  return (
    <div className="bl-notice" role="status" data-status={shown}>
      <p className="bl-notice__title">{title}</p>
      <p className="bl-notice__body">{body}</p>
      {action ? <div className="bl-notice__action">{action}</div> : null}
    </div>
  );
}

/**
 * 느린 응답을 기다리는 동안 무엇을 불러오는지 적는 칸. 경로의 loading 파일이나
 * Suspense의 fallback에 써요. `title`로 더 구체적인 문장을 넘길 수 있어요(lib/copy/에서).
 */
export function LoadingState({ title = STATUS_COPY.loading.title }: { title?: string }) {
  return (
    <div className="bl-notice" role="status" aria-busy="true" data-status="loading">
      <p className="bl-notice__title">{title}</p>
      <p className="bl-notice__body">{STATUS_COPY.loading.body}</p>
    </div>
  );
}

/**
 * 화면 상태(lib/contracts의 ok, empty, stale, error, loading)에 맞춰 내용을 감싸요.
 * - ok: 내용만
 * - stale: 지난 자료라는 안내와 그 아래 내용
 * - empty, error: 안내만
 * - loading: 기다리는 칸
 */
export type ScreenStatusProps =
  | {
      /** 내용이 있거나 기다리는 중인 상태. 빈 결과가 될 수 없으니 링크가 없어도 돼요. */
      state: ScreenState & { status: "ok" | "loading" };
      children?: ReactNode;
      emptyAction?: ReactNode;
    }
  | {
      /** 어느 상태든 될 수 있는 값. 빈 결과일 때 다른 것을 고르는 링크를 반드시 받아요. */
      state: ScreenState;
      children?: ReactNode;
      emptyAction: ReactNode;
    };

export function ScreenStatus({ state, children, emptyAction }: ScreenStatusProps) {
  switch (state.status) {
    case "ok":
      return <>{children}</>;
    case "loading":
      return <LoadingState />;
    case "stale":
      return state.weekStart ? (
        <>
          <ScreenNotice status="stale" weekStart={state.weekStart} />
          {children}
        </>
      ) : (
        <ScreenNotice status="error" weekStart={null} />
      );
    case "empty":
      return <ScreenNotice status="empty" weekStart={state.weekStart} action={emptyAction} />;
    case "error":
      return <ScreenNotice status="error" weekStart={state.weekStart} />;
  }
}
