import Link from "next/link";
import { ActionLink, PageIntro, ScreenNotice, SourceAttribution, Wall } from "@/components";
import { PickBar, PillTray, TrayStatus } from "@/components/pill";
import type { Tray } from "@/lib/contracts";
import { TRAY_COPY, TRAY_STATUS_COPY } from "@/lib/copy";
import { kindCounts } from "@/lib/pill";
import { SINGLE_PAGES } from "@/lib/seo/routes";
import type { TrayView } from "@/lib/snapshot";
import { PER_TRAY, countedQuestions, openingOf, pillItems, toSpot, trayHref, trayOrder, type Opening, type TrayAt } from "../tray-view";

/** 쟁반 맨 위의 제목과 설명. 배수는 이름이 똑같은 두 알을 찾았을 때, 그 두 알이 놓인 첫 쪽에서만 말해요. */
function introOf(opening: Opening, { kind, page }: TrayAt, count: number): { title: string; lead: string } {
  const copy = TRAY_COPY.board;
  if (kind !== null) return { title: copy.kindTitle(TRAY_COPY.kinds[kind], count), lead: copy.kindLead };
  if (page > 1) return { title: copy.restTitle(count), lead: copy.lead };
  if (opening.kind === "pair") {
    const { amount, ratio } = opening.pair;
    const name = amount.key === "omega3" ? TRAY_COPY.kinds.omega3 : amount.name;
    return { title: copy.pairTitle(ratio), lead: copy.pairLead(name, amount.mg, opening.light, opening.heavy) };
  }
  const topic = opening.topic === null ? copy.anyKind : TRAY_COPY.kinds[opening.topic];
  return { title: opening.loose ? copy.looseTitle(topic) : copy.title(topic), lead: copy.lead };
}

/** 이 화면의 값이 나온 측정과 신고 자료. */
export const sourceOf = (tray: Tray) => ({
  weekStart: tray.weekStart,
  sourceUrl: tray.category.sourceUrl,
  kind: "category" as const,
  external: [{ ...tray.reports, recordId: "dataset" }],
});

/** 쟁반 한 화면. 알은 여섯 개까지 놓고, 나머지는 다음 쪽에 있어요. 없는 쪽이면 null이에요. */
export function trayScreen({ status, tray }: TrayView, { kind, page }: TrayAt) {
  const items = tray ? pillItems(tray) : [];
  const kinds = kindCounts(items);
  const opening = openingOf(items, kinds);
  if (!tray || !opening) {
    return (
      <main>
        <TrayStatus status={tray ? "empty" : status === "error" ? "error" : "collecting"}>
          <p>
            <ActionLink href={tray ? SINGLE_PAGES.home : SINGLE_PAGES.pills}>{tray ? TRAY_STATUS_COPY.companies : TRAY_STATUS_COPY.retry}</ActionLink>
          </p>
        </TrayStatus>
      </main>
    );
  }

  const copy = TRAY_COPY.board;
  const ordered = trayOrder(items, kind, opening);
  const shown = ordered.slice((page - 1) * PER_TRAY, page * PER_TRAY);
  if (shown.length === 0) return null;
  const pages = Math.ceil(ordered.length / PER_TRAY);
  const counted = countedQuestions(tray);
  const sum = (pick: (question: (typeof counted)[number]) => number) => counted.reduce((total, question) => total + pick(question), 0);
  // 고른 종류를 앞에 둬서, 한 줄에 다 들어가지 않아도 무엇을 골랐는지 보여요.
  const chosenFirst = [...kinds.filter((option) => option.kind === kind), ...kinds.filter((option) => option.kind !== kind)];
  const options = [{ kind: null, label: copy.all, count: items.length }, ...chosenFirst.map((option) => ({ ...option, label: TRAY_COPY.kinds[option.kind] }))];
  return (
    <main>
      <Wall>
        <PageIntro {...introOf(opening, { kind, page }, ordered.length)} hint={copy.hint} />
        {status === "stale" ? <ScreenNotice status="stale" weekStart={tray.weekStart} /> : null}
        {kinds.length > 1 ? (
          <nav className="bl-kinds" aria-label={copy.kindLabel}>
            {options.map((option) => (
              <Link key={option.label} className="bl-chip" href={trayHref({ kind: option.kind, page: 1 })} aria-current={option.kind === kind ? "page" : undefined}>
                {option.label} {option.count}
              </Link>
            ))}
          </nav>
        ) : null}
        <PillTray items={shown.map(toSpot)} />
      </Wall>
      {pages > 1 ? (
        <nav className="bl-pager" aria-label={copy.pages}>
          {page > 1 ? <ActionLink href={trayHref({ kind, page: page - 1 })} variant="plain">{copy.prev}</ActionLink> : <span />}
          <span>{copy.page(page, pages)}</span>
          {page < pages ? <ActionLink href={trayHref({ kind, page: page + 1 })}>{copy.next}</ActionLink> : <span />}
        </nav>
      ) : null}
      <div className="bl-foot">
        <p>
          {copy.estimate} <Link href={SINGLE_PAGES.how}>{copy.how}</Link>
        </p>
        <p className="bl-desk-only">{copy.desk}</p>
        <p>
          {copy.missing} <Link href={SINGLE_PAGES.draw}>{copy.draw}</Link>
        </p>
        {counted.length > 0 ? (
          <p>
            {TRAY_COPY.counted.title(sum(({ size }) => size), sum(({ total }) => total))}. <Link href={`${SINGLE_PAGES.how}#counted`}>{copy.counted}</Link>
          </p>
        ) : null}
        <p>{TRAY_COPY.care}</p>
        <SourceAttribution {...sourceOf(tray)} folded />
      </div>
      <PickBar />
    </main>
  );
}
