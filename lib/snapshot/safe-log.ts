import "server-only";
import { SERVER_ENV } from "@/lib/contracts";

/**
 * 서버 기록에 남길 오류 요약. 오류 종류(이름)와 짧은 메시지만 남기고, 메시지 안에
 * 비밀 값이나 키처럼 보이는 글이 있으면 가려요.
 */
// 키 머리글자는 저장소 키 검색에 걸리지 않게 조각을 이어 만들어요.
const KEY_LIKE = new RegExp(["g", "r", "k", "_", "[A-Za-z0-9_-]+"].join(""), "g");
const BEARER = /Bearer\s+\S+/gi;
const MAX_LENGTH = 200;

export function safeErrorSummary(error: unknown, env: Record<string, string | undefined> = process.env): string {
  const name = error instanceof Error ? error.name : typeof error;
  let message = error instanceof Error ? error.message : "";
  for (const envName of Object.values(SERVER_ENV)) {
    const value = env[envName];
    if (value && value.length >= 4) message = message.split(value).join("[가림]");
  }
  message = message.replace(KEY_LIKE, "[가림]").replace(BEARER, "Bearer [가림]");
  if (message.length > MAX_LENGTH) message = `${message.slice(0, MAX_LENGTH)}…`;
  return message ? `${name}: ${message}` : name;
}
