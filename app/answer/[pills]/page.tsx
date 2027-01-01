import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SourceAttribution } from "@/components";
import { AnswerCard } from "@/components/pill";
import { ASK_COPY } from "@/lib/copy";
import { pillsCode, readPills } from "@/lib/pill";
import { sharedMetadata } from "@/lib/seo";
import { shelfIfReadable, trayIfReadable } from "@/lib/snapshot";
import { checkedSources } from "../../shelf-view";
import { sentPills } from "../../tray-view";

/** 답은 주소의 `#` 뒤에 있어서 서버는 알 수 없어요. 서버가 그리는 것은 알까지예요. */
export const revalidate = 600;
export const generateStaticParams = () => [];

interface Props {
  params: Promise<{ pills: string }>;
}

const read = async (params: Props["params"]) => readPills(decodeURIComponent((await params).pills));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pills = await read(params);
  const { metaTitle, metaBody } = ASK_COPY.answer;
  return pills
    ? sharedMetadata({ title: metaTitle, description: metaBody, path: `/answer/${pillsCode(pills)}`, image: `/og/ask/${pillsCode(pills)}` })
    : { title: ASK_COPY.broken.title };
}

export default async function Answer({ params }: Props) {
  const pills = await read(params);
  if (!pills) notFound();
  const [tray, shelf] = await Promise.all([trayIfReadable(), shelfIfReadable()]);
  const sent = sentPills(pills, tray, shelf);
  return (
    <main>
      <AnswerCard pills={sent} code={pillsCode(pills)} />
      {shelf && sent.some(({ name }) => name !== null) ? <SourceAttribution weekStart={shelf.weekStart} sourceUrl={shelf.category.sourceUrl} kind="category" external={checkedSources(shelf)} folded /> : null}
    </main>
  );
}
