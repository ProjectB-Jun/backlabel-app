import type { ReactNode } from "react";
import { cells, type Cells } from "./cells";

/** 약을 놓는 쟁반. 높이는 칸(mm)으로 정해요. 점은 1cm마다 하나예요. */
export function Tray({ height, label, children }: { height: number; label?: string; children: ReactNode }) {
  return (
    <div className="bl-tray" style={cells({ w: height })} {...(label ? { role: "img", "aria-label": label } : {})}>
      <div className="bl-tray__inner">{children}</div>
    </div>
  );
}

/** 쟁반 위의 한 자리. `drop`이면 처음 열 때 위에서 떨어져요. */
export function Spot({ drop = false, children, ...place }: Cells & { drop?: boolean; children: ReactNode }) {
  return (
    <span className={drop ? "bl-spot bl-drop" : "bl-spot"} data-side={place.r === undefined ? "left" : "right"} style={cells(place)}>
      {children}
    </span>
  );
}

/** 알 하나에 지금 드시는 알의 점선을 왼쪽 끝을 맞춰 겹쳐요. */
export function Over({ ghost, children }: { ghost: { length: number; width: number } | null; children: ReactNode }) {
  return (
    <span className="bl-over">
      {children}
      {ghost ? <Ghost {...ghost} /> : null}
    </span>
  );
}

/** 지금 드시는 알의 점선. 재서 넣은 크기 그대로라 칸에 맞추지 않고 매끈하게 그려요. */
export function Ghost({ length, width, filled = false }: { length: number; width: number; filled?: boolean }) {
  return <span className="bl-ghost" data-shape={length / width < 2.1 ? "oval" : "long"} data-filled={filled || undefined} aria-hidden="true" style={cells({ l: length, w: width })} />;
}
