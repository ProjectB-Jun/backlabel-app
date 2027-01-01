// 묶음별 소유 경로. 0번 묶음 소유예요. 한 묶음은 자기 경로만 고쳐서, 여러 묶음을 동시에
// 만들어도 같은 파일을 고쳐 병합이 막히는 일이 없게 해요.
//
// 무늬 규칙: `**`는 하위 폴더 전부, `*`는 한 단계 안의 아무 글자.
// `except`에 걸리는 경로는 그 묶음 것이 아니에요.

export const OWNERSHIP = {
  0: {
    name: "뼈대",
    paths: [
      "*", // 저장소 뿌리의 설정 파일(README.md, LICENSE, vercel.json 제외)
      ".github/**",
      "lib/contracts/**",
    ],
    except: ["README.md", "LICENSE", "vercel.json"],
    // 첫 PR에서만 빌드와 휴대폰 폭 시험이 돌도록 둔 임시 파일. 병합 뒤에는 각 주인이 넘겨받아요.
    firstPrPlaceholders: ["app/layout.tsx", "app/page.tsx", "tests/e2e/**"],
  },
  1: { name: "GenRank 접근", paths: ["lib/genrank/**", "fixtures/genrank/**"] },
  2: {
    name: "저장과 수집",
    // vercel.json(예약 실행 설정)은 수집기와 함께 바뀌어서 2번 묶음에 둬요.
    paths: ["lib/snapshot/**", "app/api/collect/**", "app/api/status/**", "vercel.json"],
  },
  3: {
    name: "화면 공통",
    // public/(글꼴, 아이콘 같은 정적 파일)은 화면 공통 부품과 함께 바뀌어서 3번 묶음에 둬요.
    paths: ["components/**", "app/layout.*", "app/globals.css", "lib/copy/**", "public/**"],
  },
  4: {
    name: "검색 노출",
    paths: ["lib/seo/**", "app/sitemap.*", "app/robots.*", "app/og/**"],
  },
  5: { name: "문서", paths: ["README.md", "docs/**", "LICENSE"] },
  6: { name: "끝에서 끝 시험", paths: ["tests/e2e/**"] },
  7: { name: "외부 데이터", paths: ["lib/external/**"] },
  8: { name: "이름 맞추기", paths: ["lib/match/**", "lib/pill/**"] },
  9: {
    name: "핵심 화면",
    paths: ["app/**"],
    except: [
      "app/api/collect/**",
      "app/api/status/**",
      "app/layout.*",
      "app/globals.css",
      "app/sitemap.*",
      "app/robots.*",
      "app/og/**",
    ],
  },
};

/** 무늬를 정규식으로 바꿔요. */
export function patternToRegExp(pattern) {
  let source = "";
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === "*" && pattern[i + 1] === "*") {
      source += ".*";
      i += 1;
    } else if (ch === "*") {
      source += "[^/]*";
    } else {
      source += ch.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
    }
  }
  return new RegExp(`^${source}$`);
}

export function matchesAny(path, patterns = []) {
  return patterns.some((p) => patternToRegExp(p).test(path));
}

/** 그 경로가 그 묶음 것인지 봐요. */
export function isOwnedBy(bundle, path, { firstPr = false } = {}) {
  const entry = OWNERSHIP[bundle];
  if (!entry) return false;
  if (firstPr && matchesAny(path, entry.firstPrPlaceholders)) return true;
  return matchesAny(path, entry.paths) && !matchesAny(path, entry.except);
}

/** 그 경로의 주인 묶음 번호들. */
export function ownersOf(path) {
  return Object.keys(OWNERSHIP)
    .map(Number)
    .filter((bundle) => isOwnedBy(bundle, path));
}
