import type { ExternalEvidence, SourceAttributionProps, SourcePageKind } from "@/lib/contracts";
import { SOURCE_COPY } from "@/lib/copy";
import { ExternalLinkIcon } from "./ExternalLinkIcon";
import { WeekLabel } from "./WeekLabel";

export interface SourceProps extends SourceAttributionProps {
  /** 원본이 어떤 페이지인지. 주면 링크 글이 "카테고리 원본 보기"처럼 구체적이 돼요. */
  kind?: SourcePageKind;
  /** 함께 쓴 외부 기록. 이름과 기준일을 같은 근거 줄에 이어 적어요. */
  external?: readonly ExternalEvidence[];
  /** 링크를 접어 두고 한 줄만 보여요. 화면의 처음처럼 글이 많으면 안 되는 곳에 써요. */
  folded?: boolean;
}

/** GenRank.com 주소인지 봐요. www가 붙든 안 붙든 받아요. */
function isGenRankHost(host: string): boolean {
  return host === "genrank.com" || host.endsWith(".genrank.com");
}

/**
 * 원본 주소가 GenRank.com의 데이터 페이지(카테고리, 브랜드, 질문)가 아니면 오류를 던져요.
 * 사이트 첫 화면 주소로는 데이터가 어디서 나왔는지 확인할 수 없어서예요.
 * 타입(SourceUrl)이 먼저 막고, 이 검사는 타입을 우회해 들어온 값을 화면을 그릴 때 막아요.
 *
 * 주소 모양은 `/언어/종류/키`(예: /ko-kr/c/키)로 봐요. 이 모양은 사이트에서 본 것이라, 바뀌면
 * 이 검사와 시험을 함께 고쳐요.
 */
export function assertSourcePageUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`원본 주소를 읽을 수 없어요: ${url}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`원본 주소는 https여야 해요: ${url}`);
  }
  if (!isGenRankHost(parsed.hostname)) {
    throw new Error(`원본 주소가 GenRank.com이 아니에요: ${url}`);
  }
  const parts = parsed.pathname.replace(/\/+$/, "").split("/").slice(1);
  if (parts.length < 3 || parts.some((part) => decodeURIComponent(part).trim() === "")) {
    throw new Error(`원본 주소가 데이터 페이지가 아니거나 키가 비어 있어요: ${url}`);
  }
}

/** 외부 기록 주소는 https만 받아요. */
export function assertExternalUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`외부 기록 주소를 읽을 수 없어요: ${url}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`외부 기록 주소는 https여야 해요: ${url}`);
  }
}

/**
 * 근거 줄(출처 표시 부품).
 * 모양: 출처: GenRank.com  2026년 12월 20일 주  원본 보기
 * 좁은 화면에서 줄이 바뀌어도 줄 끝에 점이 남지 않게, 사이는 간격으로만 나눠요.
 * `folded`면 출처와 측정 주만 한 줄로 보이고, 누르면 원본 링크가 펼쳐져요. 링크는 첫 HTML에 들어 있어요.
 * 측정 주와 원본 주소는 반드시 받아요. 둘 중 하나가 빠지면 타입 검사에서 걸려 빌드가 실패해요.
 */
export function SourceAttribution({ weekStart, sourceUrl, kind, external = [], folded = false }: SourceProps) {
  assertSourcePageUrl(sourceUrl);
  for (const record of external) assertExternalUrl(record.url);
  const links = (
    <>
      <a className="bl-source__link" href={sourceUrl} target="_blank" rel="noopener" data-source-link="">
        {kind ? SOURCE_COPY.originalLink[kind] : SOURCE_COPY.originalLinkDefault}
        <span className="bl-visually-hidden">{SOURCE_COPY.opensInNewTab}</span>
        <ExternalLinkIcon />
      </a>
      {external.map((record) => (
        <a
          key={`${record.source} ${record.recordId}`}
          className="bl-source__link"
          href={record.url}
          target="_blank"
          rel="noopener"
          data-external-link=""
        >
          {SOURCE_COPY.external(record.source, record.asOf)}
          <span className="bl-visually-hidden">{SOURCE_COPY.externalOpensInNewTab}</span>
          <ExternalLinkIcon />
        </a>
      ))}
    </>
  );
  if (folded) {
    return (
      <details className="bl-source-fold" data-source="genrank">
        <summary>
          <span>{SOURCE_COPY.label}</span> <WeekLabel weekStart={weekStart} />{" "}
          {external.length > 0 ? <span>{SOURCE_COPY.publicRecords}</span> : null}
        </summary>
        <div className="bl-source">{links}</div>
      </details>
    );
  }
  return (
    <p className="bl-source" data-source="genrank">
      <span>{SOURCE_COPY.label}</span> <WeekLabel weekStart={weekStart} /> {links}
    </p>
  );
}
