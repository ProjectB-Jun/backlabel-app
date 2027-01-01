import type { Metadata } from "next";
import { Section } from "@/components";
import { TrayStatus } from "@/components/pill";
import { PHONES_COPY } from "@/lib/copy";
import { answersCode, kindCounts, pillsCode } from "@/lib/pill";
import { SINGLE_PAGES, sharedMetadata } from "@/lib/seo";
import { homeTray } from "@/lib/snapshot";
import { openingOf, pillHref, pillItems } from "../tray-view";

export const revalidate = 600;
export const metadata: Metadata = sharedMetadata({ title: PHONES_COPY.title, description: PHONES_COPY.metaBody, path: "/phones", image: "/og/pills" });

/** 넘침을 보는 폭: 가장 좁은 아이폰, 흔한 안드로이드, 흔한 아이폰, 큰 아이폰. */
const WIDTHS = [320, 360, 390, 430] as const;

/** 같은 화면을 여러 휴대폰 폭의 틀 안에 열어요. 좁은 화면에서는 옆으로 밀어서 봐요. */
export default async function Phones() {
  const { tray } = await homeTray();
  const items = tray ? pillItems(tray) : [];
  const opening = openingOf(items, kindCounts(items));
  const sent = opening ? [opening.light, opening.heavy].filter((item) => item !== null) : [];
  const code = pillsCode(sent);
  const screens = [
    { key: "pills", path: SINGLE_PAGES.pills },
    ...(opening ? ([{ key: "pill", path: pillHref(opening.heavy) }] as const) : []),
    ...(code
      ? ([
          { key: "ask", path: `/ask/${code}` },
          { key: "answer", path: `/answer/${code}#${answersCode(sent.map((_, at) => at === 0))}` },
        ] as const)
      : []),
  ] as const;
  const copy = PHONES_COPY;
  return (
    <main>
      <header className="bl-intro">
        <h1>{copy.title}</h1>
        <p className="bl-intro__lead">{copy.lead}</p>
      </header>
      {screens.map(({ key, path }) => (
        <section key={key} className="bl-phones" aria-labelledby={`phones-${key}`}>
          <h2 id={`phones-${key}`}>{copy.screens[key]}</h2>
          <div className="bl-phones__row" tabIndex={0} role="group" aria-label={copy.screens[key]}>
            {WIDTHS.map((width) => (
              <figure key={width}>
                <figcaption>{copy.width(width)}</figcaption>
                <iframe src={path} title={`${copy.screens[key]}, ${copy.width(width)}`} width={width} height={720} loading="lazy" />
              </figure>
            ))}
          </div>
        </section>
      ))}
      <Section title={copy.states.title} description={copy.states.body}>
        {(["loading", "empty", "error"] as const).map((status) => (
          <TrayStatus key={status} status={status} level={3} />
        ))}
      </Section>
    </main>
  );
}
