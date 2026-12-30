/** 새 창으로 열리는 링크 옆에 붙는 작은 그림. 화면 읽기 도구에는 들리지 않아요. */
export function ExternalLinkIcon() {
  return (
    <svg className="bl-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path
        d="M9 2.5h4.5V7M13.5 2.5 7 9M11.5 9.5v3.5a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5h3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
