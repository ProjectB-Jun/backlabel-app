import "server-only";
import { z } from "zod";
import { UNSURE_REASONS, isWeekStart, type HomeTopic, type Shelf, type SnapshotKey, type SourceUrlBuilder } from "@/lib/contracts";
import { SERVICE_SPECS, sourceName, type FoodSafetyServiceId } from "@/lib/external/foodsafety/services";
import type { FoodSafetyRecordByService } from "@/lib/external/foodsafety/records";
import { buildShelf, type RankingInput, type RecordInput } from "@/lib/match/shelf";
import type { JsonBlobStore } from "./blob-store";
import { readFoodSafetyRecords } from "./foodsafety/read";
import { readFoodSafetyState } from "./foodsafety/state";
import { bodyHash, snapshotKeyId } from "./keys";
import { safeErrorSummary } from "./safe-log";
import { readCollectorState } from "./state";
import { createSnapshotStore } from "./store";
import { kstDate } from "./time";
import { readTray, writeTray, type TrayRunSummary } from "./tray";

/**
 * 선반(이름마다 회사와 기록을 이어 둔 파일)을 만들고 읽어요.
 *
 * 품목제조 신고는 수만 건이라 화면을 열 때마다 읽으면 느리고, 저장 공간의 한 달 읽기 한도도 금방
 * 넘어요. 그래서 예약 실행이 한 번 이어서 이 파일 하나로 저장하고, 화면은 이 파일만 읽어요.
 * 재료(순위, 신고, 회수, 처분, 잇는 코드)가 앞서 만들 때와 같으면 큰 자료를 읽지 않고 끝내요.
 */
export const SHELF_PATH = "shelf/v1/home.json";

const text = z.string().nullable();
const count = z.number().int().nonnegative();
const evidence = z.object({ source: z.string(), recordId: z.string(), asOf: z.string(), url: z.url() });
const checked = z.object({ source: z.string(), url: z.url(), asOf: z.string() });
const lookup = <T extends z.ZodType>(record: T) => z.object({ found: z.array(record), complete: z.boolean() });
const weekStart = z.string().refine(isWeekStart, "측정 주가 아니에요");

const shelfSchema = z.object({
  version: z.literal(1),
  builtAt: z.string(),
  inputs: z.string(),
  weekStart,
  fetchedAt: z.string(),
  category: z.object({ key: z.string(), name: z.string(), sourceUrl: z.url() }),
  topicName: z.string(),
  checked: z.object({ reports: checked, recalls: checked.nullable(), penalties: checked.nullable() }),
  entries: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      rank: count,
      previousRank: count.nullable(),
      sourceUrl: z.url(),
      kind: z.enum(["name", "mark"]),
      makers: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          by: z.enum(["company", "product"]),
          productCount: count,
          products: z
            .array(
              z.object({
                name: z.string(),
                functions: text,
                ingredients: text,
                caution: text,
                // 이 세 칸이 없던 때의 선반 파일도 읽어요.
                intake: text.default(null),
                amounts: z.array(z.object({ name: z.string(), amount: z.string(), per: text })).nullable().default(null),
                standards: text.default(null),
                evidence,
              }),
            )
            .min(1),
          confirmed: z
            .object({ by: z.enum(["ai", "person"]), product: text.default(null), checkedOn: z.string() })
            .nullable(),
          recalls: lookup(
            z.object({ about: z.enum(["name", "other", "unsure"]), reportNo: text.optional(), productName: z.string(), reason: text, grade: text, evidence }),
          ),
          penalties: lookup(z.object({ type: text, violation: text, agency: text, publicUntil: z.string(), evidence })),
        }),
      ),
      unsure: z.enum(UNSURE_REASONS).nullable(),
    }),
  ),
});

/** 선반을 읽어요. 아직 만들지 않았으면 null. 모양이 틀리면 오류를 던져요. */
export async function readShelf(blob: JsonBlobStore, options: { fresh?: boolean } = {}): Promise<Shelf | null> {
  const stored = await blob.read<unknown>(SHELF_PATH, options);
  if (!stored) return null;
  const parsed = shelfSchema.safeParse(stored.value);
  if (!parsed.success) throw new Error("선반 파일의 모양이 맞지 않아요. 파일을 확인해 주세요.");
  return parsed.data as unknown as Shelf;
}

/** 공개기한이 지난 처분을 뺀 선반. 만든 뒤에 날이 지나 기한이 끝난 것이 있을 수 있어요. */
export function withoutExpired(shelf: Shelf, today: string): Shelf {
  return {
    ...shelf,
    entries: shelf.entries.map((entry) => ({
      ...entry,
      makers: entry.makers.map((maker) => ({
        ...maker,
        penalties: {
          ...maker.penalties,
          found: maker.penalties.found.filter((penalty) => penalty.publicUntil >= today),
        },
      })),
    })),
  };
}

/** 순위 응답에서 쓰는 칸만 봐요. */
const rankingBody = z.object({
  category: z.object({ key: z.string(), name_ko: z.string() }),
  rankings: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      rank: z.number().int().positive(),
      previous_rank: z.number().int().positive().nullable(),
    }),
  ),
});

/** 브랜드 화면의 주소로 쓸 수 있는 슬러그(lib/seo의 `isValidKey`와 같은 규칙). */
const isAddress = (slug: string) => slug.length > 0 && slug.length <= 120 && !/[\s/\\?#%]/.test(slug) && !/^\.+$/.test(slug);

export type ShelfRunSummary =
  | { outcome: "built"; entries: number; withMaker: number; skippedRows: number; tray?: TrayOutcome }
  /** 선반은 그대로이고 쟁반만 다시 만들었어요. */
  | { outcome: "tray"; tray: TrayOutcome }
  /** 재료가 그대로라 다시 만들지 않았어요. */
  | { outcome: "unchanged" }
  /** 재료가 아직 없어요. 앞서 만든 선반이 있으면 그대로 둬요. */
  | { outcome: "waiting"; missing: "category" | "ranking" | "reports" };

/** 쟁반을 만든 결과. 만들지 못해도 선반은 그대로 저장해요. */
export type TrayOutcome = TrayRunSummary | "failed";

export interface ShelfRunDeps {
  blob: JsonBlobStore;
  topic: HomeTopic;
  /** 순위 저장본의 열쇠. 카테고리를 정하지 않았으면 null. */
  rankingKey: SnapshotKey | null;
  /** 질문의 답 저장본의 열쇠. 넘기면 같은 신고 자료로 쟁반도 함께 만들어요. */
  questionKeys?: readonly SnapshotKey[];
  sourceUrl: SourceUrlBuilder;
  /** 잇는 코드의 판. 배포가 바뀌면 다시 이어요. */
  codeVersion: string;
  now?: () => Date;
}

export async function runShelfBuilder(deps: ShelfRunDeps): Promise<ShelfRunSummary> {
  const { blob, topic, rankingKey, questionKeys, sourceUrl, codeVersion } = deps;
  const now = (deps.now ?? (() => new Date()))();
  if (!rankingKey) return { outcome: "waiting", missing: "category" };

  const { current } = await createSnapshotStore(blob).readLatestPair(rankingKey);
  if (!current) return { outcome: "waiting", missing: "ranking" };

  // 신고 자료를 다 받기 전에는 만들지 않아요. 받지 못한 것뿐인데 모든 이름이 "회사를 찾지 못함"이 돼요.
  const services = (await readFoodSafetyState(blob, { fresh: true }))?.value.services;
  if (!services?.I0030.published) return { outcome: "waiting", missing: "reports" };

  const generations = (["I0030", "I0490", "I0470"] as const).map((id) => {
    const published = services[id].published;
    return published && [published.id, published.shards.length, published.changesSince, published.endConfirmed];
  });
  const inputs = bodyHash([codeVersion, topic, current.weekStart, current.body, generations]);
  const before = await readShelf(blob, { fresh: true }).catch(() => null);
  const shelfIsCurrent = before?.inputs === inputs;
  const trayInputs = questionKeys && (await trayInputsOf(blob, inputs, questionKeys));
  const trayIsCurrent = !trayInputs || (await readTray(blob, { fresh: true }).catch(() => null))?.inputs === trayInputs;
  if (shelfIsCurrent && trayIsCurrent) return { outcome: "unchanged" };

  const body = rankingBody.parse(current.body);
  const rows = body.rankings.filter((row) => isAddress(row.slug));
  const ranking: RankingInput = {
    weekStart: current.weekStart,
    fetchedAt: current.fetchedAt,
    category: { key: body.category.key, name: body.category.name_ko },
    rows: rows.map(({ previous_rank, ...row }) => ({ ...row, previousRank: previous_rank })),
  };

  const today = kstDate(now);
  const load = async <S extends FoodSafetyServiceId>(service: S): Promise<RecordInput<FoodSafetyRecordByService[S]> | null> => {
    const set = await readFoodSafetyRecords(blob, service, { today });
    return (
      set && {
        records: set.records,
        complete: set.endConfirmed,
        checked: { source: sourceName(service), url: SERVICE_SPECS[service].datasetPage, asOf: set.changesSince },
      }
    );
  };
  const reports = await load("I0030");
  if (!reports) return { outcome: "waiting", missing: "reports" };
  /** 쟁반을 만들다 실패해도 선반을 만든 일은 남겨요. 다음 실행이 다시 만들어 봐요. */
  const makeTray = async (): Promise<TrayOutcome> => {
    try {
      return await writeTray({ blob, topic, ranking, questionKeys: questionKeys ?? [], reports, sourceUrl, builtAt: now.toISOString(), inputs: trayInputs ?? inputs });
    } catch (error) {
      console.error(`tray builder failed: ${safeErrorSummary(error)}`);
      return "failed";
    }
  };
  if (shelfIsCurrent) return { outcome: "tray", tray: await makeTray() };
  const shelf = buildShelf({
    topic,
    ranking,
    reports,
    recalls: await load("I0490"),
    penalties: await load("I0470"),
    sourceUrl,
    builtAt: now.toISOString(),
    inputs,
  });
  await blob.write(SHELF_PATH, shelf);
  return {
    outcome: "built",
    entries: shelf.entries.length,
    withMaker: shelf.entries.filter((entry) => entry.makers.length > 0).length,
    skippedRows: body.rankings.length - rows.length,
    ...(trayIsCurrent ? {} : { tray: await makeTray() }),
  };
}

/** 쟁반의 재료: 선반의 재료에 질문마다 받은 답의 해시를 더한 것. 답을 다 읽지 않고 수집기 상태에 적힌 해시를 봐요. */
async function trayInputsOf(blob: JsonBlobStore, shelfInputs: string, keys: readonly SnapshotKey[]): Promise<string> {
  const bodies = (await readCollectorState(blob, { fresh: true }).catch(() => null))?.value.bodies ?? {};
  return bodyHash([shelfInputs, keys.map((key) => bodies[snapshotKeyId(key)] ?? null)]);
}
