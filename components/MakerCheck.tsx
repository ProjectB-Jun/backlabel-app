import { useId } from "react";
import { CHECK_COPY } from "@/lib/copy";
import { ChevronIcon } from "./bottle/icons";
import { JumpLink } from "./JumpLink";
import { LOOKUPS_ID } from "./OfficialLookups";

/** 회사 하나를 골랐을 때의 답. */
export interface MakerAnswer {
  name: string;
  lines: readonly string[];
  /** 기록이 있는 곳마다 첫 기록이 놓인 칸의 `id`. 비었으면 식약처 화면 목록으로 내려가요. */
  targets: readonly string[];
}

/**
 * 포장에 적힌 제조원을 골라 그 회사의 답만 펼쳐 봐요. 답이 모두 첫 HTML에 있고 여닫는 것은 브라우저가 해서,
 * 스크립트가 없어도 돼요. 같은 `name`의 `details`는 하나를 열면 앞의 것이 닫혀요.
 */
export function MakerCheck({ answers }: { answers: readonly MakerAnswer[] }) {
  const group = useId();
  const rows = [
    ...answers,
    ...[CHECK_COPY.other, CHECK_COPY.noLabel].map(({ title, body }): MakerAnswer => ({ name: title, lines: [body], targets: [] })),
  ];
  return (
    <ul className="bl-check">
      {rows.map(({ name, lines, targets }) => (
        <li key={name}>
          <details name={group}>
            <summary>
              {name}
              <ChevronIcon />
            </summary>
            <div>
              {lines.map((line) => (
                <p key={line}>{line}</p>
              ))}
              {targets.map((target, index) => (
                <JumpLink key={target} target={target}>
                  {targets.length > 1 ? CHECK_COPY.openAt(index + 1) : CHECK_COPY.open}
                </JumpLink>
              ))}
              {targets.length === 0 ? <JumpLink target={LOOKUPS_ID}>{CHECK_COPY.lookup}</JumpLink> : null}
            </div>
          </details>
        </li>
      ))}
    </ul>
  );
}
