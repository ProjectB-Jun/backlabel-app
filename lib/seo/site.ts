/**
 * 사이트 이름과 공개 주소.
 *
 * 검색 결과와 공유 미리보기는 절대 주소를 써야 해요(정식 주소, 공유 그림, 사이트맵).
 * 주소는 아래 순서로 정해요.
 *
 * 1. `SITE_URL`: 직접 넣은 값. 따로 붙인 도메인을 쓸 때 배포 서비스의 환경 변수에 넣어요.
 * 2. Vercel 운영 배포: `VERCEL_PROJECT_PRODUCTION_URL`(운영 도메인).
 * 3. Vercel 미리보기 배포: `VERCEL_BRANCH_URL`, 없으면 `VERCEL_URL`. 미리보기를 여는 사람이
 *    그 미리보기의 공유 그림을 보게 하려는 거예요.
 * 4. 그 밖(내 컴퓨터, 시험): `http://localhost:3000`.
 *
 * 이 값들은 비밀이 아니에요. 키는 여기서 읽지 않아요.
 */

export const SITE_NAME = "추천의 뒷면";

/** 서비스 한 줄. 첫 화면의 설명과 공유 그림의 아래 줄에 써요. */
export const SITE_TAGLINE = "AI가 추천하는 브랜드 뒤에 어떤 회사와 공개 기록이 있는지 보여 줘요";

export const SITE_LOCALE = "ko_KR";

const LOCAL_URL = "http://localhost:3000";

type Env = Readonly<Record<string, string | undefined>>;

function withScheme(host: string): string {
  return /^https?:\/\//i.test(host) ? host : `https://${host}`;
}

/** 끝의 빗금을 뗀 사이트 주소(예: `https://backlabel-three.vercel.app`). */
export function siteUrl(env: Env = process.env): string {
  const pick = (value: string | undefined) => (value && value.trim() !== "" ? value.trim() : null);

  const explicit = pick(env.SITE_URL);
  const vercelEnv = pick(env.VERCEL_ENV);
  const production = vercelEnv === "production" ? pick(env.VERCEL_PROJECT_PRODUCTION_URL) : null;
  const preview = vercelEnv === "preview" ? pick(env.VERCEL_BRANCH_URL) ?? pick(env.VERCEL_URL) : null;

  const chosen = explicit ?? production ?? preview ?? LOCAL_URL;
  const url = new URL(withScheme(chosen));
  return `${url.protocol}//${url.host}`;
}

/** 사이트 안 경로를 절대 주소로 바꿔요. 경로는 `/`로 시작해야 해요. */
export function absoluteUrl(path: string, env?: Env): string {
  if (!path.startsWith("/")) {
    throw new Error(`사이트 안 경로는 /로 시작해야 해요: ${path}`);
  }
  return `${siteUrl(env)}${path === "/" ? "/" : path}`;
}
