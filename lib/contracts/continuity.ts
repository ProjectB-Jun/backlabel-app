/**
 * 로그인과 DB 없이 할 일을 이어 가는 약속.
 *
 * - 로그인, 회원 가입, 서버 쪽 DB는 넣지 않아요.
 * - 결과와 고른 값은 주소에 담아요. 같은 주소를 열면 같은 결과가 열리고, 그 주소를
 *   남에게 보내면 그 사람도 같은 화면을 봐요.
 * - 그 사람만의 이어 하기(저장해 둔 목록, 마지막으로 본 것)는 브라우저 저장(localStorage)에
 *   둬요. 화면 묶음들이 서로의 값을 덮어쓰지 않도록 아래 머리글자를 붙여요.
 * - 브라우저 저장에는 GenRank 응답 본문을 넣지 않아요. 주소와 ID만 넣어요.
 */
export const BROWSER_STORAGE_PREFIX = "backlabel:v1:";

/** 브라우저 저장 열쇠를 만들어요. 이름은 영문 소문자, 숫자, 하이픈만 써요. */
export function browserStorageKey(name: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
    throw new Error(`브라우저 저장 이름은 영문 소문자, 숫자, 하이픈만 써요: ${name}`);
  }
  return `${BROWSER_STORAGE_PREFIX}${name}`;
}
