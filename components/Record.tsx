import Link from "next/link";
import type { ReactNode } from "react";
import type { CheckedSource, ExternalEvidence, ShelfConfirmation } from "@/lib/contracts";
import { BRAND_COPY, SOURCE_COPY, formatDate } from "@/lib/copy";
import { BackIcon, DownIcon } from "./bottle/icons";
import { ExternalLinkIcon } from "./ExternalLinkIcon";
import { assertExternalUrl } from "./SourceAttribution";

/**
 * 브랜드 화면의 기록 부품. 책상에서 내려온 나무 판 하나를 따라 찾은 기록의 요약, AI 추천 순위, 회사, 회수,
 * 행정처분, 같은 회사의 다른 이름을 위에서 아래로 읽어요(docs/design-rules.md 3절).
 */

type NameSize = "brand" | "company" | "lead" | "figure" | "record";
const SIZE_PX: Record<NameSize, number> = { brand: 44, company: 40, lead: 34, figure: 28, record: 24 };

/** 굵은 글자 한 자의 너비(글자 크기의 몇 배인지). 어림값이에요. */
function widthOf(text: string): number {
  return [...text].reduce((sum, ch) => sum + (/\s/.test(ch) ? 0.3 : /[\u0000-\u024f]/.test(ch) ? 0.66 : 0.98), 0);
}

/** 폭 360px 화면에서 한 줄에 들어가는 가장 큰 크기. 다 안 들어가면 가장 작은 크기로 두고 줄을 바꿔요. */
export function nameSize(text: string, room: number, sizes: readonly [NameSize, ...NameSize[]]): NameSize {
  return sizes.find((size) => widthOf(text) * SIZE_PX[size] <= room) ?? sizes[sizes.length - 1];
}

/** 브랜드 화면 맨 위: 돌아가는 링크, 제품 종류, 이름. 벽(`Wall`) 안에 둬요. */
export function BrandHeading({ name, topic, back }: { name: string; topic: string; back: { href: string; label: string } }) {
  return (
    <header>
      <div className="bl-trail">
        <Link href={back.href}>
          <BackIcon />
          {back.label}
        </Link>
        <span>{topic}</span>
      </div>
      <h1 className="bl-name" data-size={nameSize(name, 328, ["brand", "lead", "figure"])}>
        {name}
      </h1>
    </header>
  );
}

/** 나무 판에 놓이는 기록. 아래에 `NameForks`가 이어지면 `continues`를 켜요. */
export function RecordRoute({ continues = false, children }: { continues?: boolean; children: ReactNode }) {
  return (
    <ol className="bl-route" data-continues={continues ? "" : undefined}>
      {children}
    </ol>
  );
}

/** 나무 판에 놓이는 칸 하나. `none`은 찾아봤는데 없거나 확인하지 못한 것이에요. `id`를 주면 요약에서 바로 내려와요. */
export function RecordStep({ kind = "record", id, children }: { kind?: "record" | "maker" | "none"; id?: string; children: ReactNode }) {
  return (
    <li className="bl-route__step" data-kind={kind} id={id}>
      <i className="bl-route__mark" aria-hidden="true" />
      {children}
    </li>
  );
}

export function MakerName({ children }: { children: string }) {
  return (
    <h2 className="bl-name" data-size={nameSize(children, 280, ["company", "lead", "figure"])}>
      {children}
    </h2>
  );
}

export interface DigestLink {
  /** 아래에 있는 그 기록의 `RecordStep` `id`. */
  target: string;
  title: string;
  lines: readonly string[];
}

interface RecordDigestProps {
  /** 누구의 기록인지. 통의 이름과 회사 이름이 비슷하면 섞여 읽혀서, 제목 바로 위에 적어요. */
  who?: string;
  title: string;
  links: readonly DigestLink[];
  children: ReactNode;
}

/** 통 바로 아래의 답. 누구에게서 무엇을 찾았는지 크게 적고, 찾은 기록마다 아래의 그 자리로 내려가요. */
export function RecordDigest({ who, title, links, children }: RecordDigestProps) {
  return (
    <RecordStep kind={links.length > 0 ? "record" : "none"}>
      <h2 className="bl-digest__title">
        {who ? <span className="bl-digest__who">{who} </span> : null}
        {title}
      </h2>
      {links.length > 0 ? (
        <ul className="bl-digest">
          {links.map((link) => (
            <li key={link.target}>
              <a href={`#${link.target}`}>
                <span>
                  <b>{link.title}</b>
                  {link.lines.map((line) => (
                    <span key={line}>{line}</span>
                  ))}
                </span>
                <span className="bl-digest__go">
                  {BRAND_COPY.digest.go}
                  <DownIcon />
                </span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      {children}
    </RecordStep>
  );
}

/** 기록 하나의 이름과 값. 날짜도 온전하게 적어서 건수로 읽히지 않게 해요. */
export function RecordFacts({ facts }: { facts: ReadonlyArray<{ label: string; text: string }> }) {
  return (
    <dl className="bl-facts">
      {facts.map(({ label, text }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 외부 기록의 출처 줄. GenRank.com의 값이 아니라서 `SourceAttribution`과 따로 둬요. 기록 하나면 그
 * 기록의 날짜를, 찾아봤는데 없으면 어느 날까지의 자료를 찾아봤는지를 적어요.
 */
export function RecordSource({ from }: { from: ExternalEvidence | CheckedSource }) {
  assertExternalUrl(from.url);
  const date = formatDate(from.asOf);
  return (
    <p className="bl-source" data-source="external">
      <span>{BRAND_COPY.source(from.source)}</span>
      <span>{"recordId" in from ? BRAND_COPY.recordDate(date) : BRAND_COPY.checkedDate(date)}</span>
      <a className="bl-source__link" href={from.url} target="_blank" rel="noopener" data-external-link="">
        {BRAND_COPY.openDataset}
        <span className="bl-visually-hidden">{SOURCE_COPY.externalOpensInNewTab}</span>
        <ExternalLinkIcon />
      </a>
    </p>
  );
}

/** 어느 신고를 보고, 누가 언제 확인했는지. 신고 자료의 출처는 회사 아래의 제품 목록에 있어요. */
export function Confirmed({ by, product, checkedOn }: ShelfConfirmation) {
  const { confirmed, filed, checkedBy } = BRAND_COPY.makers;
  const date = formatDate(checkedOn);
  return <p>{product ? `${filed(product)} ${checkedBy[by](date)}` : confirmed[by](date)}</p>;
}

export interface NameLink {
  id: string;
  name: string;
  href: string;
}

/** 나무 판이 갈라져 닿는 이름의 수. 폭 360px에서 이름이 읽히는 만큼이에요. */
const FORKS = 3;
/** 갈래 그림의 좌표를 잡는 폭. 다른 폭에서도 갈래 끝이 이름 칸 안에 들어와요. */
const FORK_WIDTH = 343;
const BAND_CENTER = 14;
/** 갈래 하나에 겹쳐 그리는 선의 수. 굵기와 색은 스타일(.bl-forks__lines)에서 정해요. */
const GRAIN = 6;

/** 같은 곳이 신고한 다른 이름. 나무 판이 이름마다 갈라져요. */
export function NameForks({ names }: { names: readonly [NameLink, ...NameLink[]] }) {
  const shown = names.slice(0, FORKS);
  const rest = names.slice(FORKS);
  const end = (index: number) =>
    ((((index + 0.5) / shown.length) * FORK_WIDTH - BAND_CENTER) / (FORK_WIDTH - BAND_CENTER)) * 100;
  return (
    <section className="bl-forks">
      <h2>{BRAND_COPY.siblings.title}</h2>
      <svg className="bl-forks__lines" viewBox="0 0 100 72" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        {shown.map((item, index) => (
          <g key={item.id}>
            {Array.from({ length: GRAIN }, (_, line) => (
              <path key={line} d={`M0 0C0 42 ${end(index).toFixed(2)} 30 ${end(index).toFixed(2)} 72`} />
            ))}
          </g>
        ))}
      </svg>
      <ul className="bl-forks__names">
        {shown.map((item) => (
          <li key={item.id}>
            <Link href={item.href}>{item.name}</Link>
          </li>
        ))}
      </ul>
      {rest.length > 0 ? (
        <details className="bl-evidence">
          <summary>{BRAND_COPY.siblings.more(rest.length)}</summary>
          <ul className="bl-evidence__list">
            {rest.map((item) => (
              <li key={item.id}>
                <Link className="bl-source__link" href={item.href}>
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
