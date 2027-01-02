import "server-only";
import { z } from "zod";
import { TRAY_LINKS, isWeekStart, type HomeTopic, type SnapshotKey, type SourceUrl, type SourceUrlBuilder, type Tray } from "@/lib/contracts";
import type { ProductReportRecord } from "@/lib/external/foodsafety/records";
import type { RankingInput, RecordInput } from "@/lib/match/shelf";
import { buildTray, type QuestionInput } from "@/lib/match/tray";
import type { JsonBlobStore } from "./blob-store";
import { createSnapshotStore } from "./store";

/** 쟁반(이름마다 이어진 신고를 모은 파일)을 만들고 읽어요. 선반을 만드는 예약 실행이 같은 신고 자료로 함께 만들어요. */
export const TRAY_PATH = "tray/v1/home.json";

const text = z.string().nullable();
const count = z.number().int().nonnegative();
const weekStart = z.string().refine(isWeekStart, "측정 주가 아니에요");

const traySchema = z.object({
  version: z.literal(1),
  builtAt: z.string(),
  inputs: z.string(),
  weekStart,
  fetchedAt: z.string(),
  category: z.object({ key: z.string(), name: z.string(), sourceUrl: z.url() }),
  reports: z.object({ source: z.string(), url: z.url(), asOf: z.string() }),
  questions: z.array(
    z.object({
      slug: z.string(),
      text: z.string(),
      sourceUrl: z.url(),
      weekStart,
      answers: z.array(z.object({ model: z.string(), modelName: z.string(), names: count, size: text, count: text, length: text.optional(), swallow: text.optional(), record: text.optional() })),
    }),
  ),
  names: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      sourceUrl: z.url(),
      rank: count.nullable(),
      said: z.array(z.object({ question: z.string(), models: z.array(z.string()) })),
      filings: z.array(
        z.object({
          reportNo: z.string(),
          name: z.string(),
          company: text,
          filedOn: z.string(),
          link: z.enum(TRAY_LINKS),
          intake: text,
          standards: text,
        }),
      ),
    }),
  ),
  unreadQuestions: count.nullable(),
  coverage: z.object({ total: count, read: count, matched: count, label: z.object({ daily: count, other: count }).optional(), unread: z.record(z.string(), count) }).nullable(),
});

/** 쟁반을 읽어요. 아직 만들지 않았으면 null. 모양이 틀리면 오류를 던져요. */
export async function readTray(blob: JsonBlobStore, options: { fresh?: boolean } = {}): Promise<Tray | null> {
  const stored = await blob.read<unknown>(TRAY_PATH, options);
  if (!stored) return null;
  const parsed = traySchema.safeParse(stored.value);
  if (!parsed.success) throw new Error("쟁반 파일의 모양이 맞지 않아요. 파일을 확인해 주세요.");
  return parsed.data as unknown as Tray;
}

/** 질문의 답에서 쓰는 칸만 봐요. 문서로만 읽은 모양이라, 없을 수 있는 칸은 비어 있어도 받아요. */
const resultsBody = z.object({
  question: z.object({ slug: z.string(), text: z.string() }),
  models: z.array(z.object({ model_id: z.string(), name: z.string() })).default([]),
  responses: z.array(
    z.object({
      model_id: z.string(),
      status: z.string().nullish(),
      response_text: z.string().nullish(),
      entities: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })).nullish(),
    }),
  ),
});

/** 브랜드 화면의 주소로 쓸 수 있는 슬러그. */
const isAddress = (slug: string) => slug.length > 0 && slug.length <= 120 && !/[\s/\\?#%]/.test(slug) && !/^\.+$/.test(slug);

export function toQuestionInput(body: unknown, week: QuestionInput["weekStart"], sourceUrl: SourceUrl): QuestionInput | null {
  const parsed = resultsBody.safeParse(body);
  if (!parsed.success) return null;
  const { question, models, responses } = parsed.data;
  return {
    weekStart: week,
    sourceUrl,
    slug: question.slug,
    text: question.text,
    models: models.map(({ model_id, name }) => ({ id: model_id, name })),
    // 답이 비었거나 받지 못한 것은 세지 않아요.
    answers: responses
      .filter(({ status, response_text }) => (status ?? "ok") === "ok" && Boolean(response_text?.trim()))
      .map(({ model_id, response_text, entities }) => ({
        model: model_id,
        text: response_text ?? "",
        names: (entities ?? []).filter(({ slug }) => isAddress(slug)),
      })),
  };
}

/** 저장해 둔 질문의 답. 순위와 같은 측정 주의 것만 써요. 받지 못했거나 모양이 다른 질문은 빠져요. */
export async function loadQuestions(blob: JsonBlobStore, keys: readonly SnapshotKey[], week: QuestionInput["weekStart"]): Promise<QuestionInput[]> {
  const store = createSnapshotStore(blob);
  const questions: QuestionInput[] = [];
  for (const key of keys) {
    const record = await store.read(key, week);
    if (!record?.sourceUrl) continue;
    const question = toQuestionInput(record.body, record.weekStart, record.sourceUrl);
    if (question) questions.push(question);
  }
  return questions;
}

export interface TrayRunDeps {
  blob: JsonBlobStore;
  topic: HomeTopic;
  ranking: RankingInput;
  questionKeys: readonly SnapshotKey[];
  reports: RecordInput<ProductReportRecord>;
  sourceUrl: SourceUrlBuilder;
  builtAt: string;
  inputs: string;
}

export interface TrayRunSummary {
  names: number;
  withFiling: number;
  questions: number;
  /** 이번 주 답을 읽지 못한 질문의 수. */
  unreadQuestions: number;
}

export async function writeTray(deps: TrayRunDeps): Promise<TrayRunSummary> {
  const { blob, questionKeys, ranking } = deps;
  const questions = await loadQuestions(blob, questionKeys, ranking.weekStart);
  const unreadQuestions = questionKeys.length - questions.length;
  const tray = buildTray({ ...deps, questions, unreadQuestions });
  await blob.write(TRAY_PATH, tray, { gzip: true });
  return {
    names: tray.names.length,
    withFiling: tray.names.filter(({ filings }) => filings.length > 0).length,
    questions: questions.length,
    unreadQuestions,
  };
}
