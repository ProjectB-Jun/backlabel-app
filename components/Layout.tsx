import Link from "next/link";
import { useId, type ReactNode } from "react";
import { SAMPLE_COPY, SITE_COPY } from "@/lib/copy";
import { SoundToggle } from "./bottle/SoundToggle";
import { PickedLink } from "./pill/PickBar";
import { SiteSwitch } from "./SiteSwitch";

/** 모든 화면 맨 위. 사이트 이름과 뒷면, 꿀꺽을 고르는 두 칸을 두고, 오른쪽에는 약통이 있으면 소리 단추를, 꿀꺽에는 담은 알의 수를 둬요. */
export function SiteHeader() {
  return (
    <header className="bl-header">
      <div className="bl-header__inner">
        <Link className="bl-header__name" href="/" aria-label={SITE_COPY.homeLinkLabel}>
          {SITE_COPY.name}
        </Link>
        <PickedLink />
        <SoundToggle />
      </div>
      <SiteSwitch />
    </header>
  );
}

/** 지어낸 자료로 보는 화면이라는 표시. 배포에서는 쓰지 않아요. */
export function SampleNote() {
  return (
    <p className="bl-sample" data-sample="">
      <b>{SAMPLE_COPY.label}</b> {SAMPLE_COPY.body}
    </p>
  );
}

/** 모든 화면 맨 아래. 출처 표기와 순위의 뜻, 보증받지 않았다는 안내. */
export function SiteFooter() {
  return (
    <footer className="bl-footer">
      <div className="bl-footer__inner">
        <p className="bl-footer__source">{SITE_COPY.footer.source}</p>
        <p>{SITE_COPY.footer.rankMeaning}</p>
        <p>{SITE_COPY.footer.notEndorsed}</p>
      </div>
    </footer>
  );
}

/**
 * 첫 화면 맨 위: 제목과 무엇을 하는 서비스인지 알리는 한 줄.
 * 그 한 줄은 lib/copy/에 두고 넘겨요.
 */
export function PageIntro({ title, lead, hint }: { title: string; lead: string; hint?: string }) {
  return (
    <header className="bl-intro">
      <h1>{title}</h1>
      <p className="bl-intro__lead" data-lead="">
        {lead}
        {hint ? <strong> {hint}</strong> : null}
      </p>
    </header>
  );
}

/**
 * 옅은 회색 벽. 머리와 이어져 화면 끝까지 닿고, 제목과 약통이 놓여요.
 * 화면의 맨 앞에, `main` 바로 아래에 둬요.
 */
export function Wall({ children }: { children: ReactNode }) {
  return <div className="bl-wall">{children}</div>;
}

/**
 * 화면 끝까지 닿는 색 칸. 본문 사이에 둬요. `mint`는 이번 주에 달라진 것, `wall`은 다음에 할 일에
 * 써요(docs/design-rules.md 4절).
 */
export function Panel({ tone, title, children }: { tone: "mint" | "wall"; title: string; children: ReactNode }) {
  const headingId = useId();
  return (
    <section className="bl-wall bl-panel" data-tone={tone} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {children}
    </section>
  );
}

/** 큰 구획. 위에 굵은 가로줄을 두고 그 아래 제목을 적어요(docs/design-rules.md). */
export function Section({
  id,
  title,
  description,
  children,
}: {
  /** 다른 화면에서 이 구획으로 바로 올 때 쓰는 자리 이름. */
  id?: string;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section className="bl-section" id={id} aria-labelledby={headingId}>
      <h2 id={headingId}>{title}</h2>
      {description ? <p className="bl-section__desc">{description}</p> : null}
      {children}
    </section>
  );
}

/** 결과 다음에 할 일로 가는 이 사이트 안의 링크. 누르기 쉬운 크기(44px)를 지켜요. */
export function ActionLink({
  href,
  children,
  variant = "solid",
}: {
  href: string;
  children: ReactNode;
  variant?: "solid" | "plain";
}) {
  return (
    <Link className="bl-action" href={href} data-variant={variant}>
      {children}
    </Link>
  );
}
