"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { BOTTLE_COPY, bottleLabelName } from "@/lib/copy";
import { SourceAttribution, type SourceProps } from "../SourceAttribution";
import type { BottleView } from "./engine";
import type { BottleFace } from "./label";
import { lookFor } from "./looks";
import { ChevronIcon } from "./icons";
import { companyText, familyOf, recordSummary, smallCompanyText, type BottleItem } from "./text";
import { fetchEngineEarly, prefersStill, useBottleView, useFlat } from "./useBottleView";

fetchEngineEarly();

/** 첫 화면을 처음 열었을 때 통이 저절로 돌기까지 기다리는 시간. 통이 다 들어와 서고(약 1.1초) 앞면 이름이 보인 다음이에요. */
const INTRO_DELAY_MS = 1250;

// 통이 들어오고 저절로 도는 것은 이 탭에서 한 번뿐이에요. 다른 화면에 다녀오면 돌아간 모습으로 바로 보여요.
let introduced = false;
const entersFirst = () => !introduced && !prefersStill();
const endIntro = () => {
  introduced = true;
};

export interface BottleShelfProps {
  /** 화면 읽기 도구가 읽는 선반 이름. */
  label: string;
  items: readonly [BottleItem, ...BottleItem[]];
  /** 처음에 고른 이름. 빼면 통이 가장 많은 회사의 첫 이름이에요. */
  initialId?: string;
  /** 선반 전체의 근거. 회수와 행정처분을 적었으면 `external`에 그 자료를 함께 넘겨요. */
  source: SourceProps;
}

/** 함께 도는 모습을 보여 주려고, 통이 가장 많은 회사의 첫 이름을 골라요. */
export function defaultPick(items: readonly BottleItem[]): string | null {
  const sizes = new Map<string, number>();
  for (const item of items) sizes.set(familyOf(item), (sizes.get(familyOf(item)) ?? 0) + 1);
  const most = Math.max(...sizes.values());
  return items.find((item) => sizes.get(familyOf(item)) === most)?.id ?? null;
}

/** 고른 이름과 함께 뒷면이 보이는 통들. 고른 것이 없으면 비어 있어요. */
export function turnedWith(items: readonly BottleItem[], picked: string | null): ReadonlySet<string> {
  const chosen = items.find((item) => item.id === picked);
  if (!chosen) return new Set();
  const family = familyOf(chosen);
  return new Set(items.filter((item) => familyOf(item) === family).map((item) => item.id));
}

/**
 * 약통 선반. 앞면에는 AI 답변에 나온 이름, 뒷면에는 신고한 회사와 기록을 적어요.
 * 하나를 누르면 같은 회사의 통이 함께 돌아요.
 *
 * 칸마다 이름, 회사, 기록이 글자로 들어 있는 링크예요. 스크립트나 3D가 없으면 그 글자가 보이고
 * 누르면 기록 화면으로 가요. 3D를 다 그리면 글자 위에 통이 놓이고, 누르면 통이 돌아요.
 * 벽(`Wall`) 안에, 한 쪽에 하나만 둬요.
 */
export function BottleShelf({ label, items, initialId, source }: BottleShelfProps) {
  const [picked, setPicked] = useState<string | null>(() => initialId ?? defaultPick(items));
  const [columns, setColumns] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const host = useRef<HTMLDivElement>(null);

  const faces = useMemo<BottleFace[]>(
    () =>
      items.map((item) => ({
        id: item.id,
        look: lookFor(item.id, item.name),
        name: bottleLabelName(item.name),
        company: smallCompanyText(item),
        summary: recordSummary(item, true),
      })),
    [items],
  );

  // 한 줄에 몇 개인지는 스타일(.bl-shelf__list)이 정하고, 그 값을 읽어 와요.
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setColumns(getComputedStyle(element).gridTemplateColumns.split(" ").length);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const view = useBottleView(host, faces, columns, false, entersFirst);
  const flat = useFlat();
  const pickedItem = items.find((item) => item.id === picked) ?? null;
  const turned = useMemo(() => turnedWith(items, picked), [items, picked]);

  const shownBy = useRef<BottleView | null>(null);
  useEffect(() => {
    if (!view) return;
    const first = shownBy.current !== view;
    shownBy.current = view;
    if (!first || introduced || prefersStill()) {
      introduced = true;
      view.show(turned, !first && !prefersStill());
      return;
    }
    const timer = setTimeout(() => {
      introduced = true;
      view.show(turned, true, true);
    }, INTRO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [view, turned]);

  const press = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (!view || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!introduced) {
      // 저절로 돌기 전에는 고른 통도 아직 앞면이에요. 그 통을 눌러도 고른 것을 풀지 않고 바로 돌려요.
      endIntro();
      setPicked(id);
      view.show(turnedWith(items, id), !prefersStill());
      return;
    }
    setPicked((now) => (now === id ? null : id));
  };
  // 통이 놓인 칸은 단추처럼 움직여요. 링크는 스페이스 키로 눌리지 않아서 따로 받아요.
  const pressSpace = (event: KeyboardEvent<HTMLAnchorElement>) => {
    if (!view || event.key !== " ") return;
    event.preventDefault();
    event.currentTarget.click();
  };

  return (
    <div className="bl-shelf" data-ready={view ? "" : undefined} data-flat={flat ? "" : undefined}>
      <div className="bl-shelf__hold">
        <div className="bl-shelf__rack">
          <div ref={host} className="bl-shelf__view" />
          <ul ref={list} className="bl-shelf__list" aria-label={label}>
            {items.map((item) => (
              <li key={item.id}>
                <Link
                  className="bl-shelf__cell"
                  href={item.href}
                  prefetch={false}
                  role={view ? "button" : undefined}
                  aria-pressed={view ? turned.has(item.id) : undefined}
                  onClick={(event) => press(event, item.id)}
                  onKeyDown={pressSpace}
                >
                  <span className="bl-shelf__name">{item.name}</span>
                  <span>{companyText(item)}</span>
                  <span>{recordSummary(item)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="bl-bar" aria-live="polite">
          <div className="bl-bar__inner">
            {pickedItem ? (
              <>
                <p className="bl-bar__text">
                  <span className="bl-bar__name">{pickedItem.name}</span>
                  <span>{companyText(pickedItem)}</span>
                  {pickedItem.unsure ? null : (
                    <span className="bl-bar__record">{pickedItem.company ? recordSummary(pickedItem) : BOTTLE_COPY.noCompanyHint}</span>
                  )}
                </p>
                <span className="bl-bar__do">
                  <Link className="bl-bar__action" href={pickedItem.href}>
                    {BOTTLE_COPY.openRecord}
                    <ChevronIcon />
                  </Link>
                  {pickedItem.pillHref ? (
                    <Link className="bl-bar__action" href={pickedItem.pillHref}>
                      {BOTTLE_COPY.openPill}
                      <ChevronIcon />
                    </Link>
                  ) : null}
                </span>
              </>
            ) : (
              <p className="bl-bar__text">{flat ? BOTTLE_COPY.pickHintFlat : BOTTLE_COPY.pickHint}</p>
            )}
          </div>
        </div>
      </div>
      <div className="bl-shelf__note">
        <SourceAttribution {...source} folded />
      </div>
    </div>
  );
}
