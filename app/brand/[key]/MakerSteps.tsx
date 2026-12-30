import type { ReactNode } from "react";
import {
  Confirmed,
  MakerName,
  OfficialLookups,
  RecordDigest,
  RecordFacts,
  RecordSource,
  RecordStep,
  type DigestLink,
} from "@/components";
import type { CheckedSource, ExternalEvidence, Shelf, ShelfMaker, ShelfProduct, UnsureReason } from "@/lib/contracts";
import { BRAND_COPY, formatDate } from "@/lib/copy";
import { countNamed, isOtherProduct, onceEach } from "../../shelf-view";

/**
 * 나무 판에 놓는 회사와 기록. 맨 위에 찾은 기록의 요약을 두고, 그 아래 회사마다 신고한 제품, 회수, 행정처분
 * 순서예요. 찾아보고 없는 것과 확인하지 못한 것은 다른 문장으로 적고, 어느 자료를 언제까지 찾아봤는지
 * 함께 적어요.
 */

/** 회사마다 펼쳐 두는 기록의 수. 나머지는 접어 둬요. */
const OPEN_RECORDS = 2;
/** 요약에 적는 기록의 수. 나머지는 몇 건인지만 적어요. */
const DIGEST_RECORDS = 3;
/** 요약에 함께 적는 까닭의 글자 수. 이보다 길면 요약이 길어져요. */
const SHORT_REASON = 40;
/** 펼쳐 두는 회사의 수. 찾은 기록이 있는 회사는 이보다 많아도 펼쳐요. */
const OPEN_MAKERS = 3;

type Checked = Shelf["checked"];

/**
 * 펼칠 회사와 접을 회사. 확인한 곳이 있으면 확인하기 전인 곳은 접고, 찾은 기록이 있는 곳은 언제나 펼쳐요.
 * `makers`는 확인한 곳이 먼저예요.
 */
export function splitMakers(makers: readonly ShelfMaker[]): [open: ShelfMaker[], folded: ShelfMaker[]] {
  const waitingOnly = makers.every((maker) => !maker.confirmed);
  const isOpen = (maker: ShelfMaker, index: number) =>
    index < OPEN_MAKERS ? waitingOnly || maker.confirmed !== null : maker.recalls.found.length + maker.penalties.found.length > 0;
  return [makers.filter(isOpen), makers.filter((maker, index) => !isOpen(maker, index))];
}

/**
 * 통 바로 아래의 답. 사기 전에 가장 궁금한 회수와 처분을 먼저 적고, 찾은 기록마다 아래의 그 자리로
 * 내려가는 링크를 둬요. 몇 곳만 찾아봤거나 끝까지 확인하지 못했으면 그렇게 적어요.
 */
export function Digest({ makers }: { makers: readonly ShelfMaker[] }) {
  const { digest, words } = BRAND_COPY;
  const confirmed = makers.filter((maker) => maker.confirmed);
  // 회사 차례가 아니라, 이 이름의 제품이 회수된 것부터 적어요. 두 회사에 함께 이어진 회수는 한 번만 세요.
  const recalls = onceEach(
    confirmed
      .flatMap((maker) => recallViews(maker).map((record, index) => ({ maker, record, index })))
      .sort((a, b) => RECALL_ORDER.indexOf(a.record.about) - RECALL_ORDER.indexOf(b.record.about)),
    ({ record }) => record.evidence.recordId,
  );
  const penalties = confirmed.flatMap((maker) => penaltyViews(maker).map((record, index) => ({ maker, record, index })));
  const all = [...recalls, ...penalties];
  // 접어 둔 기록으로는 바로 내려갈 수 없어서, 펼쳐 둔 것만 링크로 적어요.
  const shown = all.filter(({ index }) => index < OPEN_RECORDS).slice(0, DIGEST_RECORDS);
  const unfinished = confirmed.filter((maker) => !maker.recalls.complete || !maker.penalties.complete).length;
  const complete = confirmed.length > 0 && unfinished === 0;
  const own = recalls.length === 1 && penalties.length === 0 && recalls[0].record.about === "name";

  const title = () => {
    if (all.length > 0) {
      const counts = [
        ...(recalls.length > 0 ? [digest.recalls(recalls.length)] : []),
        ...(penalties.length > 0 ? [digest.penalties(penalties.length)] : []),
      ].join(", ");
      return digest.found(counts);
    }
    if (confirmed.length === 0) return digest.waiting;
    if (!complete) return digest.unknown;
    return confirmed.length < makers.length ? digest.noneAt(confirmed.length) : digest.none;
  };
  const scope = () => {
    if (confirmed.length === 0) return digest.waitingBody;
    const left = makers.length - confirmed.length;
    const gap = () => {
      if (complete) return [];
      if (unfinished < confirmed.length) return [digest.someUnfinished(unfinished)];
      return all.length > 0 ? [digest.unfinished] : [digest.notNone, BRAND_COPY.unknownBody];
    };
    if (left > 0) return [digest.partly(makers.length, confirmed.length), ...gap(), digest.left(left)].join(" ");
    if (complete) return makers.length > 1 ? digest.all(makers.length) : digest.one(makers[0].name);
    return [...(makers.length > 1 ? [digest.tried(makers.length)] : []), ...gap()].join(" ");
  };
  // 누구의 기록인지를 제목 바로 위에 적어요. 거기에 적은 회사 이름은 줄마다 되풀이하지 않아요.
  // 이름이 같은 곳이 여럿이면 한 회사로 세지 않아요.
  const places = new Set(all.map(({ maker }) => maker.id));
  const who = () => {
    if (own) return digest.ownProduct;
    if (places.size !== 1) return places.size > 1 ? digest.places(places.size) : undefined;
    const { name } = all[0].maker;
    const same = countNamed(makers, name);
    return same > 1 ? digest.oneOfSame(name, same) : name;
  };
  const links = shown.map(({ maker, record }): DigestLink => ({
    target: record.id,
    title: places.size === 1 ? (record.brief ?? record.title) : maker.name,
    lines: [
      ...(own ? [maker.name] : []),
      ...(places.size > 1 && record.brief ? [record.brief] : []),
      ...(record.detail ? [record.detail] : []),
      formatDate(record.evidence.asOf),
      digest.scope[record.about],
    ],
  }));
  return (
    <RecordDigest who={who()} title={title()} links={links}>
      {all.length > shown.length ? <p>{digest.rest(all.length - shown.length)}</p> : null}
      {complete && recalls.length > 0 && penalties.length === 0 ? <p>{digest.noPenalty}</p> : null}
      {complete && recalls.length === 0 && penalties.length > 0 ? <p>{digest.noRecall}</p> : null}
      <p>{scope()}</p>
      <details className="bl-evidence">
        <summary>{words.title}</summary>
        <dl className="bl-words">
          {words.items.map(({ word, meaning }) => (
            <div key={word}>
              <dt>{word}</dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      </details>
    </RecordDigest>
  );
}

/** 회사를 찾지 못했거나 가릴 수 없을 때. 까닭과 이어서 할 일을 적어요. */
export function NoMaker({ name, topic, unsure, checked }: { name: string; topic: string; unsure: UnsureReason | null; checked: Checked }) {
  const { makers: copy } = BRAND_COPY;
  return (
    <>
      <RecordStep kind="none">
        <h2 className="bl-digest__title">{unsure ? copy.unsure : copy.none}</h2>
        <p>{unsure ? copy.unsureBody[unsure] : copy.noneBody(name, topic)}</p>
        <RecordSource from={checked.reports} />
      </RecordStep>
      <RecordStep>
        <h2>{copy.next.title}</h2>
        <ol className="bl-next">
          {copy.next.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </RecordStep>
      <RecordStep>
        <h2>{BRAND_COPY.lookup.title}</h2>
        <OfficialLookups importedFirst />
      </RecordStep>
    </>
  );
}

interface MakerStepsProps {
  name: string;
  topic: string;
  makers: readonly ShelfMaker[];
  more: readonly ShelfMaker[];
  checked: Checked;
}

export function MakerSteps({ name, topic, makers, more, checked }: MakerStepsProps) {
  const { makers: copy } = BRAND_COPY;
  return (
    <>
      {makers.length + more.length > 1 ? (
        <RecordStep>
          <h2>{copy.many(makers.length + more.length)}</h2>
          <p>{copy.manyBody}</p>
        </RecordStep>
      ) : null}
      {makers.map((maker) => (
        <MakerRecords key={maker.id} name={name} topic={topic} maker={maker} checked={checked} />
      ))}
      {more.length > 0 ? (
        <RecordStep>
          <details className="bl-evidence">
            <summary>{copy.more(more.length)}</summary>
            <ul className="bl-products">
              {more.map((maker) => (
                <li key={maker.id}>
                  <b>{maker.name}</b>
                  <span>{makerText(topic, maker)}</span>
                  {maker.confirmed ? <Confirmed {...maker.confirmed} /> : null}
                  {maker.confirmed ? (
                    <span>{maker.recalls.complete && maker.penalties.complete ? copy.moreNone : copy.morePartial}</span>
                  ) : null}
                </li>
              ))}
            </ul>
            {more.some((maker) => !maker.confirmed) ? <p>{copy.moreWaiting}</p> : null}
          </details>
          {[checked.reports, ...(more.some((maker) => maker.confirmed) ? [checked.recalls, checked.penalties] : [])].map((source) =>
            source ? <RecordSource key={source.source} from={source} /> : null,
          )}
        </RecordStep>
      ) : null}
    </>
  );
}

function makerText(topic: string, { by, productCount, confirmed }: ShelfMaker): string {
  const { makers: copy } = BRAND_COPY;
  if (!confirmed) return copy.waiting[by](topic, productCount);
  return by === "company" ? copy.sameName(topic, productCount) : copy.body(topic, productCount);
}

function MakerRecords({ name, topic, maker, checked }: { name: string; topic: string; maker: ShelfMaker; checked: Checked }) {
  const { makers: copy, recall, penalty, clear } = BRAND_COPY;
  const { recalls, penalties } = maker;
  const nothing =
    recalls.found.length + penalties.found.length === 0 &&
    recalls.complete &&
    penalties.complete &&
    checked.recalls !== null &&
    checked.penalties !== null;
  return (
    <>
      <RecordStep kind="maker">
        <MakerName>{maker.name}</MakerName>
        <p>{makerText(topic, maker)}</p>
        {maker.confirmed ? <Confirmed {...maker.confirmed} /> : null}
        <details className="bl-evidence">
          <summary>{productsText(maker)}</summary>
          {maker.products.some(hasAmounts) ? (
            <p>{copy.amountsHint}</p>
          ) : maker.products.some((product) => productFacts(product).length > 0) ? (
            <p>{copy.factsHint}</p>
          ) : null}
          <ul className="bl-products">
            {maker.products.map((product, index) => (
              <ProductItem key={product.evidence.recordId} product={product} open={index === 0 && hasAmounts(product)} />
            ))}
          </ul>
        </details>
        <details className="bl-evidence">
          <summary>{copy.how}</summary>
          <p>{maker.by === "company" ? copy.howSameName(name) : copy.howBody(name)}</p>
        </details>
        <RecordSource from={checked.reports} />
      </RecordStep>
      {!maker.confirmed ? null : nothing && checked.recalls && checked.penalties ? (
        <RecordStep kind="none">
          <h2>{clear.title}</h2>
          <p>{clear.body}</p>
          <RecordSource from={checked.recalls} />
          <RecordSource from={checked.penalties} />
        </RecordStep>
      ) : (
        <>
          <RecordSteps records={recallViews(maker)} complete={recalls.complete} checked={checked.recalls} copy={recall} />
          <RecordSteps records={penaltyViews(maker)} complete={penalties.complete} checked={checked.penalties} copy={penalty} />
        </>
      )}
    </>
  );
}

/** 함량이나 먹는 방법이 있는지. 두 칸을 받기 전의 자료에는 없어요. */
const hasAmounts = ({ intake, amounts }: ShelfProduct) => intake !== null || amounts !== null;

function productsText({ productCount, products }: ShelfMaker): string {
  const { makers: copy } = BRAND_COPY;
  const [all, recent] = products.some(hasAmounts)
    ? [copy.productsWithAmounts, copy.recentWithAmounts]
    : [copy.products, copy.recentProducts];
  return productCount > products.length ? recent(productCount, products.length) : all(products.length);
}

/** 신고된 내용 가운데 비어 있지 않은 것. */
function productFacts({ functions, ingredients, caution }: ShelfProduct): Array<{ label: string; text: string }> {
  const { makers: copy } = BRAND_COPY;
  return [
    { label: copy.functions, text: functions },
    { label: copy.ingredients, text: ingredients },
    { label: copy.caution, text: caution },
  ].flatMap(({ label, text }) => (text ? [{ label, text }] : []));
}

/** 성분마다 신고한 함량과, 옮기기 전의 신고한 글. 모두 같은 무게를 기준으로 하면 그 무게를 한 번만 적어요. */
function Amounts({ amounts: found, standards }: Pick<ShelfProduct, "amounts" | "standards">) {
  const { makers: copy } = BRAND_COPY;
  const amounts = found ?? [];
  const weight = amounts[0]?.per;
  const shared = weight && amounts.every(({ per }) => per === weight) ? weight : null;
  const names = new Set(amounts.map(({ name }) => name));
  const repeated = names.size < new Set(amounts.map(({ name, amount }) => `${name} ${amount}`)).size;
  return (
    <div>
      <dt>{shared ? copy.amountsPer(shared) : copy.amounts}</dt>
      <dd>
        {amounts.length === 0 ? (
          copy.noAmounts
        ) : (
          <ul className="bl-amounts">
            {amounts.map(({ name, amount, per }, index) => (
              <li key={index}>
                <span>{name}</span> <b>{per && !shared ? `${amount} / ${per}` : amount}</b>
              </li>
            ))}
          </ul>
        )}
        {repeated ? <p>{copy.repeatedAmounts}</p> : null}
        {standards ? (
          <details className="bl-evidence">
            <summary>{copy.standards}</summary>
            <p>{standards}</p>
          </details>
        ) : null}
      </dd>
    </div>
  );
}

/** 신고한 제품 하나. 신고된 내용이 있으면 이름을 눌러 펼쳐요. */
function ProductItem({ product, open }: { product: ShelfProduct; open: boolean }) {
  const facts = productFacts(product);
  const reported = BRAND_COPY.makers.reported(formatDate(product.evidence.asOf));
  if (facts.length === 0 && !hasAmounts(product)) {
    return (
      <li>
        {product.name}
        <span>{reported}</span>
      </li>
    );
  }
  return (
    <li>
      <details className="bl-evidence bl-product" open={open}>
        <summary>
          <span>
            {product.name}
            <span>{reported}</span>
          </span>
        </summary>
        <dl>
          {product.intake ? (
            <div>
              <dt>{BRAND_COPY.makers.intake}</dt>
              <dd>{product.intake}</dd>
            </div>
          ) : null}
          {hasAmounts(product) ? <Amounts {...product} /> : null}
          {facts.map(({ label, text }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}

interface RecordView {
  /** 이 기록이 놓인 칸의 `id`. 요약의 링크가 여기로 와요. */
  id: string;
  title: string;
  /** 누구의 기록인지. `company`는 회사가 받은 처분이에요. */
  about: keyof typeof BRAND_COPY.digest.scope;
  /** 요약에 날짜와 함께 적는 것: 회수된 제품, 처분의 종류. */
  brief: string | null;
  /** 요약에 적는 까닭과 등급. 까닭이 길면 아래 기록에만 적어요. */
  detail: string | null;
  facts: ReadonlyArray<{ label: string; text: string }>;
  note: string | null;
  evidence: ExternalEvidence;
}

type Fact = readonly [label: string, text: string | null];
const present = (facts: readonly Fact[]) => facts.flatMap(([label, text]) => (text ? [{ label, text }] : []));
/** 같은 기록이 두 회사에 이어져도 칸의 `id`가 겹치지 않게 회사를 함께 적어요. */
const anchor = (kind: string, maker: ShelfMaker, { recordId }: ExternalEvidence) =>
  [kind, maker.id, recordId].join("-").replace(/[^\p{L}\p{N}]+/gu, "-");

/** 이 이름의 제품이 회수된 것을 먼저, 가릴 수 없는 것, 같은 회사의 다른 제품 순서로 둬요. */
const RECALL_ORDER: ReadonlyArray<"name" | "unsure" | "other"> = ["name", "unsure", "other"];

function recallViews(maker: ShelfMaker): Array<RecordView & { about: "name" | "unsure" | "other" }> {
  const { recalls } = maker;
  const { recall, facts } = BRAND_COPY;
  // 회사 이름으로 이은 것이면, 그 회사의 다른 제품이라고도 이 이름의 제품이라고도 할 수 없어요.
  const other =
    isOtherProduct(maker, { about: "other" })
      ? { title: recall.company, note: recall.companyScope, about: "other" as const }
      : { title: recall.maker, note: recall.makerScope, about: "unsure" as const };
  const views = {
    name: { title: recall.product, note: null, about: "name" as const },
    unsure: { title: recall.unsure, note: recall.unsureScope, about: "unsure" as const },
    other,
  };
  return RECALL_ORDER.flatMap((kind) =>
    recalls.found
      .filter((record) => record.about === kind)
      .map(({ productName, reason, grade, evidence }) => ({
        ...views[kind],
        id: anchor("recall", maker, evidence),
        brief: productName,
        detail: [reason && reason.length <= SHORT_REASON ? reason : null, grade].filter(Boolean).join(", ") || null,
        facts: present([
          [facts.product, productName],
          [facts.reason, reason],
          [facts.registered, formatDate(evidence.asOf)],
          [facts.grade, grade],
        ]),
        evidence,
      })),
  );
}

function penaltyViews(maker: ShelfMaker): RecordView[] {
  const { penalty, facts } = BRAND_COPY;
  return maker.penalties.found.map(({ type, violation, agency, publicUntil, evidence }) => ({
    id: anchor("penalty", maker, evidence),
    title: penalty.title,
    about: "company" as const,
    brief: type,
    detail: null,
    facts: present([
      [facts.type, type],
      [facts.violation, violation],
      [facts.decided, formatDate(evidence.asOf)],
      [facts.agency, agency],
      [facts.publicUntil, facts.until(formatDate(publicUntil))],
    ]),
    note: penalty.scope,
    evidence,
  }));
}

/** 이 회사의 맨 앞 기록이 놓인 칸의 `id`. 찾은 기록이 있는 회사는 접지 않아서 바로 내려갈 수 있어요. */
export const firstRecordId = (maker: ShelfMaker): string | null => (recallViews(maker)[0] ?? penaltyViews(maker)[0])?.id ?? null;

/** 접어 둔 목록에 적는 기록 하나. */
function BriefRecord({ record }: { record: RecordView }) {
  return (
    <>
      <b>{record.title}</b>
      {record.note ? <span>{record.note}</span> : null}
      <RecordFacts facts={record.facts} />
    </>
  );
}

interface RecordStepsProps {
  records: readonly RecordView[];
  /** 자료를 끝까지 찾아봤는지. 아니면 "없음"이라고 적지 않아요. */
  complete: boolean;
  checked: CheckedSource | null;
  copy: { none: string; noneBody: string; unknown: string; more: (count: number) => string };
}

function RecordSteps({ records, complete, checked, copy }: RecordStepsProps) {
  if (records.length === 0) {
    const found = complete && checked !== null;
    return (
      <RecordStep kind="none">
        <h2>{found ? copy.none : copy.unknown}</h2>
        <p>{found ? copy.noneBody : BRAND_COPY.unknownBody}</p>
        {checked ? <RecordSource from={checked} /> : null}
      </RecordStep>
    );
  }
  const body = (record: RecordView): ReactNode => (
    <>
      <h2>{record.title}</h2>
      {record.note ? <p className="bl-route__note">{record.note}</p> : null}
      <RecordFacts facts={record.facts} />
      <RecordSource from={record.evidence} />
    </>
  );
  const rest = records.slice(OPEN_RECORDS);
  return (
    <>
      {records.slice(0, OPEN_RECORDS).map((record) => (
        <RecordStep key={record.id} id={record.id}>
          {body(record)}
        </RecordStep>
      ))}
      {rest.length > 0 ? (
        <RecordStep>
          <details className="bl-evidence">
            <summary>{copy.more(rest.length)}</summary>
            <ul className="bl-products">
              {rest.map((record) => (
                <li key={record.id}>
                  <BriefRecord record={record} />
                </li>
              ))}
            </ul>
          </details>
          {checked ? <RecordSource from={checked} /> : null}
        </RecordStep>
      ) : null}
      {complete ? null : (
        <RecordStep kind="none">
          <h2>{BRAND_COPY.partial}</h2>
          <p>{BRAND_COPY.unknownBody}</p>
        </RecordStep>
      )}
    </>
  );
}
