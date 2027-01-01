"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";

/**
 * 같은 화면의 자리로 내려가는 링크. 보통 `<a>`로 내려가면, 다른 화면에 갔다가 뒤로 올 때 주소만 바뀌고 화면은
 * 그대로라서 `Link`를 써요. `Link`는 주소의 `#` 뒤가 달라질 때만 내려가서, 이미 그 주소면 직접 내려가요.
 */
export function JumpLink({ target, children }: { target: string; children: ReactNode }) {
  const again = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (event.currentTarget.hash !== window.location.hash) return;
    event.preventDefault();
    document.getElementById(target)?.scrollIntoView();
  };
  return (
    <Link href={`#${target}`} prefetch={false} onClick={again}>
      {children}
    </Link>
  );
}
