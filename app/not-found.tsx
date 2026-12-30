import { ActionLink } from "@/components";
import { SITE_COPY } from "@/lib/copy";

export default function NotFound() {
  const { title, body, action } = SITE_COPY.notFound;
  return (
    <main>
      <div className="bl-intro">
        <h1>{title}</h1>
        <p>{body}</p>
      </div>
      <p>
        <ActionLink href="/">{action}</ActionLink>
      </p>
    </main>
  );
}
