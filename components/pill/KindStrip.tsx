"use client";

import Link from "next/link";
import { useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import { BackIcon, ChevronIcon } from "../bottle/icons";

export interface KindOption {
  href: string;
  text: string;
  chosen: boolean;
}

/**
 * 종류를 고르는 줄. 넓은 화면에서는 줄을 바꿔 모두 보여요. 좁은 화면에서는 한 줄이고, 더 있는 쪽에 화살표가 있어요. 손가락으로 밀거나
 * 화살표를 누르거나 탭 키로 옮겨 가면 끝까지 볼 수 있어요. 차례는 늘 같고, 열 때 고른 종류가 보이는 자리까지 밀어 둬요.
 */
export function KindStrip({ label, options }: { label: string; options: readonly KindOption[] }) {
  const row = useRef<HTMLDivElement>(null);
  // 서버는 폭을 몰라요. 좁은 화면이면 대개 오른쪽에 더 있어서 그렇게 그려 두고, 열리면 바로 재요.
  const [more, setMore] = useState({ before: false, after: true });
  const chosen = options.findIndex((option) => option.chosen);
  const opening = useRef(true);

  const look = () => {
    const box = row.current;
    if (!box) return;
    const before = box.scrollLeft > 1;
    const after = box.scrollLeft + box.clientWidth < box.scrollWidth - 1;
    setMore((now) => (now.before === before && now.after === after ? now : { before, after }));
  };
  useLayoutEffect(() => {
    const box = row.current;
    if (!box) return;
    // 화면이 다 준비되기 전에 이미 밀었으면 그 자리를, 탭 키로 옮겨 가 있으면 그 종류를 지켜요.
    const moved = opening.current && box.scrollLeft > 0;
    opening.current = false;
    const link = [...box.children].find((el) => el === document.activeElement) ?? box.children[chosen];
    // 열 때는 미끄러지지 않고 바로 그 자리에서 시작해요.
    if (!moved && link instanceof HTMLElement) box.scrollTo({ left: middleOf(box, link), behavior: "instant" });
    look();
    const observer = new ResizeObserver(look);
    observer.observe(box);
    return () => observer.disconnect();
  }, [chosen]);

  // 탭 키로 온 종류는 가운데로 밀어요. 눌러서 온 것은 그대로 둬서, 누르는 동안 자리가 바뀌지 않아요.
  const follow = ({ target }: FocusEvent<HTMLElement>) => {
    if (row.current && target.matches(":focus-visible")) row.current.scrollTo({ left: middleOf(row.current, target) });
  };
  // 화살표에 가려 잘려 있던 종류가 통째로 보이는 자리까지 밀어요. 글자를 아주 키워 한 칸이 줄보다 넓으면 반 줄씩 가요.
  const go = (way: 1 | -1) => {
    const box = row.current;
    if (!box) return;
    const links = [...box.querySelectorAll("a")];
    const startOf = (link: HTMLElement) => link.offsetLeft - EDGE;
    const endOf = (link: HTMLElement) => link.offsetLeft + link.offsetWidth - box.clientWidth + EDGE;
    const cut = way === 1 ? links.find((link) => endOf(link) > box.scrollLeft + 1) : links.reverse().find((link) => startOf(link) < box.scrollLeft - 1);
    const left = cut ? (way === 1 ? startOf(cut) : endOf(cut)) : box.scrollLeft;
    box.scrollTo({ left: way * (left - box.scrollLeft) > 1 ? left : box.scrollLeft + (way * box.clientWidth) / 2 });
  };
  return (
    <nav className="bl-kinds" aria-label={label}>
      <div ref={row} className="bl-kinds__row" onScroll={look} onFocus={follow}>
        {options.map(({ href, text, chosen: isChosen }) => (
          <Link key={href} className="bl-chip" href={href} aria-current={isChosen ? "page" : undefined}>
            {text}
          </Link>
        ))}
      </div>
      {/* 탭 키로는 링크를 차례로 지나가며 줄이 저절로 밀려서, 화살표는 손가락과 마우스만 써요. */}
      {more.before ? (
        <button type="button" className="bl-kinds__go" data-way="before" tabIndex={-1} aria-hidden="true" onClick={() => go(-1)}>
          <BackIcon />
        </button>
      ) : null}
      {more.after ? (
        <button type="button" className="bl-kinds__go" data-way="after" tabIndex={-1} aria-hidden="true" onClick={() => go(1)}>
          <ChevronIcon />
        </button>
      ) : null}
    </nav>
  );
}

/** 그 종류가 줄의 가운데에 오는 자리. */
const middleOf = (box: HTMLElement, link: HTMLElement) => link.offsetLeft - (box.clientWidth - link.offsetWidth) / 2;

/** 화살표의 폭 44px에 4px 틈. 스타일의 `scroll-padding-inline`과 같아요. */
const EDGE = 48;
