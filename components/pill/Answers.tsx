import { TRAY_COPY } from "@/lib/copy";
import type { MissingItem } from "./types";
import { PixelArt } from "./PixelArt";
import { PACKET_COLORS, PACKET_SPRITES } from "@/lib/pill";

export interface CountedQuestion {
  slug: string;
  label: string;
  sourceUrl: string;
  total: number;
  size: number;
  count: number;
  quotes: readonly { model: string; text: string }[];
}

/** AI의 답에서 알 크기와 하루 알 수를 말한 답을 센 표. 센 답마다 원본 질문으로 이어요. */
export function CountedAnswers({ questions }: { questions: readonly CountedQuestion[] }) {
  const copy = TRAY_COPY.counted;
  return (
    <ul className="bl-counted">
      {questions.map(({ slug, label, sourceUrl, total, size, count, quotes }) => (
        <li key={slug}>
          <a href={sourceUrl} target="_blank" rel="noopener">
            {TRAY_COPY.list.question(label)}
          </a>
          <span>{copy.row(size, count, total)}</span>
          {quotes.length > 0 ? (
            <details className="bl-fold">
              <summary>{copy.quotes}</summary>
              {quotes.map(({ model, text }) => (
                <p key={`${model} ${text}`}>{copy.quote(model, text)}</p>
              ))}
            </details>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** 알을 그리지 못한 이름과 까닭. */
export function MissingPills({ items }: { items: readonly MissingItem[] }) {
  const copy = TRAY_COPY.missing;
  const packet = (["powder", "liquid"] as const).filter((form) => items.some(({ reason }) => reason === form));
  if (items.length === 0) return null;
  return (
    <details className="bl-fold">
      <summary>{copy.title(items.length)}</summary>
      {packet.length > 0 ? (
        <div className="bl-packets">
          {packet.map((form) => (
            <PixelArt key={form} sprite={PACKET_SPRITES[form]} colors={PACKET_COLORS[form]} />
          ))}
          <p className="bl-fine">{copy.packet}</p>
        </div>
      ) : null}
      <ul className="bl-missing">
        {items.map(({ id, said, entityUrl, reason }) => (
          <li key={id}>
            <a href={entityUrl} target="_blank" rel="noopener">
              {said}
            </a>
            <span>{reason === null ? copy.noFiling : copy.reasons[reason]}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
