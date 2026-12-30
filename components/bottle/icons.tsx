/** 누르면 다른 화면으로 가는 곳에 붙는 꺾쇠. 화면 읽기 도구에는 들리지 않아요. */
export function ChevronIcon() {
  return (
    <svg className="bl-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 앞 화면으로 돌아가는 곳에 붙는 꺾쇠. */
export function BackIcon() {
  return (
    <svg className="bl-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 같은 화면의 아래로 내려가는 곳에 붙는 화살표. */
export function DownIcon() {
  return (
    <svg className="bl-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M8 3v10M4 9l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** 한 바퀴 도는 화살표. */
export function TurnIcon() {
  return (
    <svg className="bl-icon" width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M13 8a5 5 0 1 1-1.6-3.7M13 2v3h-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 스피커. 소리가 꺼져 있으면 물결 대신 가위표예요. */
export function SoundIcon({ on }: { on: boolean }) {
  return (
    <svg className="bl-icon" width="18" height="18" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M2 6h2.5L8 3v10L4.5 10H2z" fill="currentColor" stroke="currentColor" strokeWidth="1" strokeLinejoin="round" />
      <path
        d={on ? "M10.5 6a3 3 0 0 1 0 4M12.3 4a6 6 0 0 1 0 8" : "M10.8 6.2l3.6 3.6M14.4 6.2l-3.6 3.6"}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
