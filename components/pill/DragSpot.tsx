"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";

/**
 * 손가락으로 끌어 옮겨 보는 알. 동전이나 다른 알 위에 겹쳐 볼 수 있어요. 놓은 자리는 남기지 않아요.
 * 위아래로 쓸면 알이 아니라 화면이 움직여요. 그때는 브라우저가 손가락을 가져가고(`cancel`), 알은 제자리로 돌아와요.
 */
export function DragSpot({ children }: { children: ReactNode }) {
  const from = useRef<{ x: number; y: number } | null>(null);
  const placed = useRef({ x: 0, y: 0 });
  const before = useRef({ x: 0, y: 0 });
  const put = (spot: HTMLSpanElement, x: number, y: number) => {
    placed.current = { x, y };
    spot.style.translate = `${x}px ${y}px`;
  };
  const down = (event: PointerEvent<HTMLSpanElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    before.current = placed.current;
    from.current = { x: event.clientX - placed.current.x, y: event.clientY - placed.current.y };
  };
  const move = (event: PointerEvent<HTMLSpanElement>) => {
    if (!from.current) return;
    put(event.currentTarget, event.clientX - from.current.x, event.clientY - from.current.y);
  };
  const up = () => {
    from.current = null;
  };
  const cancel = (event: PointerEvent<HTMLSpanElement>) => {
    from.current = null;
    put(event.currentTarget, before.current.x, before.current.y);
  };
  return (
    <span className="bl-drag" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}>
      {children}
    </span>
  );
}
