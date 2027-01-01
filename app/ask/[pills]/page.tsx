import type { Metadata } from "next";
import { ActionLink } from "@/components";
import { AskPills, CardFit } from "@/components/pill";
import { ASK_COPY, SITE_COPY, TRAY_COPY } from "@/lib/copy";
import { pillsCode, readPills } from "@/lib/pill";
import { SINGLE_PAGES, sharedMetadata } from "@/lib/seo";
import { trayIfReadable } from "@/lib/snapshot";
import { sentPills } from "../../tray-view";

/** 처음 열 때 그려 두고 10분마다 새로 그려요. 알은 주소에 담겨 있어서 자료가 바뀌어도 같은 그림이에요. */
export const revalidate = 600;
export const generateStaticParams = () => [];

interface Props {
  params: Promise<{ pills: string }>;
}

const read = async (params: Props["params"]) => readPills(decodeURIComponent((await params).pills));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pills = await read(params);
  const { metaTitle, metaBody } = ASK_COPY.ask;
  return pills
    ? sharedMetadata({ title: metaTitle(pills.length), description: metaBody, path: `/ask/${pillsCode(pills)}`, image: `/og/ask/${pillsCode(pills)}` })
    : { title: ASK_COPY.broken.title };
}

/** 부모님이 여는 화면. 글과 단추를 크게 두고, 다른 화면으로 가는 링크를 두지 않아요. */
export default async function Ask({ params }: Props) {
  const pills = await read(params);
  if (!pills) return <BrokenLink />;
  const sent = sentPills(pills, await trayIfReadable());
  const { pharmacy } = ASK_COPY;
  return (
    <main>
      <AskPills pills={sent} code={pillsCode(pills)} />
      <div className="bl-ask__foot">
        <p>{ASK_COPY.ask.scale}</p>
        <CardFit />
        <p>{TRAY_COPY.care}</p>
        {sent.some(({ name }) => name === null) ? <p className="bl-fine">{pharmacy.fromLink}</p> : null}
        <p className="bl-fine">
          {sent.some(({ name }) => name !== null) ? pharmacy.source : null} {SITE_COPY.footer.source}
        </p>
      </div>
    </main>
  );
}

function BrokenLink() {
  const { title, body, action } = ASK_COPY.broken;
  return (
    <main>
      <div className="bl-intro">
        <h1>{title}</h1>
        <p>{body}</p>
      </div>
      <p>
        <ActionLink href={SINGLE_PAGES.pills}>{action}</ActionLink>
      </p>
    </main>
  );
}
