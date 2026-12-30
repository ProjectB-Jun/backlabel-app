import type { ExternalRecord } from "@/lib/contracts";
import { toIsoDate } from "./dates";
import type { FoodSafetyRow } from "./response";
import {
  OPTIONAL_FIELDS,
  PUBLIC_UNTIL_FIELD,
  SERVICE_SPECS,
  expectedFields,
  sourceName,
  type FoodSafetyServiceId,
} from "./services";

/**
 * 식품안전나라 응답 줄을 외부 기록(`ExternalRecord`)으로 바꿔요.
 *
 * - 정해 둔 칸만 골라 옮겨요. 그래서 대표자명, 주소, 전화 같은 칸은 응답에 있어도 결과에 들어가지
 *   않아요. 회수 정보의 제품 사진 주소(IMG_FILE_PATH)도 옮기지 않아요.
 * - 행정처분결과(I0470)는 공개기한(PUBLIC_DT)이 지난 기록을 빼요. 공개기한 날까지는 보여 줘요.
 *   공개기한이 비었거나 읽을 수 없으면 지난 것일 수 있어서 빼요.
 * - 기록 ID나 기준일을 읽을 수 없는 줄은 빼고, 뺀 까닭별 건수를 함께 돌려줘요.
 * - 같은 기록 ID가 여러 번 나오면 뒤에 나온 줄을 남겨요(증분으로 받은 줄이 뒤에 붙으니까요).
 * - 칸 이름 자체가 응답 줄에 없는 것과 칸은 있는데 값이 빈 것을 나눠 `fieldCheck`에 적어요.
 *   기록의 값은 둘 다 null이지만, 받은 줄 어디에도 없는 칸 이름은 `fieldCheck.neverSeen`에 남아요.
 *   응답의 칸 이름이 여기서 짐작한 것과 다르면 그 서비스 결과에서 바로 보이게 하려는 거예요.
 *
 * 칸 이름과 날짜 꼴은 서비스 설명 페이지에서 읽었고, 실제 응답을 끝까지 받아 확인했어요
 * (2026-12-25). 원본 주소(`url`)는 기록 한 건의 화면 주소 모양을 몰라서 서비스 안내 화면 주소를 넣고
 * `urlKind: "dataset"`으로 표시해요.
 */

type Text = string | null;

/** 건강기능식품 품목제조 신고사항(I0030)에서 옮기는 칸. */
export interface ProductReportDetails {
  /** PRDLST_REPORT_NO 품목제조번호 */
  reportNo: string;
  /** LCNS_NO 인허가번호. 행정처분결과와 잇는 열쇠로 쓸 수 있어요. */
  licenseNo: Text;
  /** PRDLST_NM 품목명 */
  productName: string;
  /** BSSH_NM 업소명(신고한 업소) */
  businessName: Text;
  /** PRMS_DT 허가일자 */
  permittedOn: string;
  /** PRIMARY_FNCLTY 주된 기능성(신고 내용) */
  primaryFunction: Text;
  /** IFTKN_ATNT_MATR_CN 섭취 시 주의사항 */
  intakeCaution: Text;
  /** NTK_MTHD 섭취방법 */
  intakeMethod: Text;
  /** STDR_STND 기준규격. 성분마다의 표시량(함량)이 여기에 있어요. */
  standards: Text;
  /** PRODUCTION 생산종료여부(받은 값 그대로) */
  productionStatus: Text;
  /** INDUTY_CD_NM 업종 */
  industry: Text;
  /** INDIV_RAWMTRL_NM 기능성 원재료 */
  functionalIngredients: Text;
  /** LAST_UPDT_DTM 최종 수정 일시(받은 값 그대로) */
  lastUpdatedAt: Text;
}

/** 회수·판매중지 정보(I0490)에서 옮기는 칸. */
export interface RecallDetails {
  /** RTRVLDSUSE_SEQ 일련번호 */
  seq: string;
  /** PRDTNM 제품명 */
  productName: string;
  /** BSSHNM 제조업체명 */
  businessName: Text;
  /** PRDLST_REPORT_NO 품목제조보고번호. 품목제조 신고와 잇는 열쇠로 쓸 수 있어요. */
  reportNo: Text;
  /** LCNS_NO 업체 인허가번호 */
  licenseNo: Text;
  /** RTRVLPRVNS 회수 사유 */
  reason: Text;
  /** RTRVL_GRDCD_NM 회수 등급 */
  grade: Text;
  /** PRDLST_TYPE 식품 분류 */
  foodCategory: Text;
  /** PRDLST_CD_NM 품목 유형 */
  productType: Text;
  /** CRET_DTM 등록일 */
  registeredOn: string;
  /** BRCDNO 바코드 */
  barcode: Text;
}

/** 행정처분결과(I0470)에서 옮기는 칸. 대표자명, 주소, 전화는 옮기지 않아요. */
export interface DispositionDetails {
  /** DSPSDTLS_SEQ 전산키 */
  seq: string;
  /** PRCSCITYPOINT_BSSHNM 처분받은 업소명 */
  businessName: string;
  /** INDUTY_CD_NM 업종 */
  industry: Text;
  /** LCNS_NO 인허가번호 */
  licenseNo: Text;
  /** DSPS_DCSNDT 처분 확정일 */
  decidedOn: string;
  /** DSPS_TYPECD_NM 처분 유형 */
  dispositionType: Text;
  /** DSPSCN 처분 내용 */
  dispositionContent: Text;
  /** VILTCN 위반 일자와 내용 */
  violation: Text;
  /** LAWORD_CD_NM 위반 법령 */
  law: Text;
  /** PUBLIC_DT 공개기한 */
  publicUntil: string;
  /** DSPS_INSTTCD_NM 처분 기관 */
  agency: Text;
}

interface FoodSafetyRecordBase extends ExternalRecord {
  service: FoodSafetyServiceId;
  /**
   * `url`이 무엇을 여는지. "dataset"은 기록 한 건이 아니라 그 자료의 서비스 안내 화면이에요.
   * 기록 화면 주소 모양을 확인하면 "record"를 더해요.
   */
  urlKind: "dataset";
}

export interface ProductReportRecord extends FoodSafetyRecordBase {
  service: "I0030";
  details: ProductReportDetails;
}

export interface RecallRecord extends FoodSafetyRecordBase {
  service: "I0490";
  details: RecallDetails;
}

export interface DispositionRecord extends FoodSafetyRecordBase {
  service: "I0470";
  details: DispositionDetails;
}

export type FoodSafetyRecord = ProductReportRecord | RecallRecord | DispositionRecord;

export interface FoodSafetyRecordByService {
  I0030: ProductReportRecord;
  I0490: RecallRecord;
  I0470: DispositionRecord;
}

export type SkipReason =
  /** 기록 ID 칸이 비었어요. */
  | "missing_id"
  /** 이름 칸이 비었어요. */
  | "missing_name"
  /** 기준일을 읽을 수 없어요. */
  | "bad_date"
  /** 공개기한이 지났어요(I0470). */
  | "public_period_ended"
  /** 공개기한이 비었거나 읽을 수 없어요(I0470). */
  | "public_period_unknown"
  /** 같은 기록 ID가 뒤에 다시 나와 앞의 줄을 버렸어요. */
  | "duplicate";

/** 응답 칸 이름 맞춤 검사. 값이 빈 칸은 세지 않고, 칸 이름 자체가 없는 경우만 세요. */
export interface FieldCheck {
  /** 살펴본 줄 수(뺀 줄 포함). */
  rows: number;
  /** 칸 이름별로, 칸 이름 자체가 없던 줄 수. 없던 적이 없는 칸은 적지 않아요. */
  absent: Partial<Record<string, number>>;
  /** 줄이 하나 이상 있는데 어느 줄에도 없던 칸 이름. 비어 있지 않으면 칸 이름이 실제 응답과 다를 수 있어요. */
  neverSeen: string[];
}

export interface ToRecordsResult<R> {
  records: R[];
  skipped: Partial<Record<SkipReason, number>>;
  fieldCheck: FieldCheck;
}

export interface ToRecordsOptions {
  /** 오늘 한국 날짜 `YYYY-MM-DD`. 공개기한을 견줄 때 써요. */
  today: string;
}

/** 칸 값을 글로. 빈 값과 공백뿐인 값은 null. */
function text(row: FoodSafetyRow, field: string): Text {
  const value = row[field];
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** 표에 적힌 칸들을 글로 골라 옮겨요. */
function pickText<T extends Readonly<Record<string, string>>>(row: FoodSafetyRow, table: T): { [K in keyof T]: Text } {
  const out = {} as { [K in keyof T]: Text };
  for (const key of Object.keys(table) as Array<keyof T>) {
    out[key] = text(row, table[key]);
  }
  return out;
}

type Mapped<R> = { ok: true; record: R } | { ok: false; reason: SkipReason };

function base(service: FoodSafetyServiceId, recordId: string, name: string, maker: Text, asOf: string) {
  return {
    source: sourceName(service),
    recordId,
    name,
    maker,
    asOf,
    url: SERVICE_SPECS[service].datasetPage,
    urlKind: "dataset" as const,
  };
}

function common(service: FoodSafetyServiceId, row: FoodSafetyRow) {
  const spec = SERVICE_SPECS[service];
  const recordId = text(row, spec.idField);
  if (recordId === null) return { ok: false as const, reason: "missing_id" as const };
  const name = text(row, spec.nameField);
  if (name === null) return { ok: false as const, reason: "missing_name" as const };
  const asOf = toIsoDate(row[spec.dateField]);
  if (asOf === null) return { ok: false as const, reason: "bad_date" as const };
  return { ok: true as const, recordId, name, maker: text(row, spec.makerField), asOf };
}

function toProductReport(row: FoodSafetyRow): Mapped<ProductReportRecord> {
  const c = common("I0030", row);
  if (!c.ok) return c;
  return {
    ok: true,
    record: {
      ...base("I0030", c.recordId, c.name, c.maker, c.asOf),
      service: "I0030",
      details: {
        reportNo: c.recordId,
        productName: c.name,
        businessName: c.maker,
        permittedOn: c.asOf,
        ...pickText(row, OPTIONAL_FIELDS.I0030),
      },
    },
  };
}

function toRecall(row: FoodSafetyRow): Mapped<RecallRecord> {
  const c = common("I0490", row);
  if (!c.ok) return c;
  return {
    ok: true,
    record: {
      ...base("I0490", c.recordId, c.name, c.maker, c.asOf),
      service: "I0490",
      details: {
        seq: c.recordId,
        productName: c.name,
        businessName: c.maker,
        registeredOn: c.asOf,
        ...pickText(row, OPTIONAL_FIELDS.I0490),
      },
    },
  };
}

function toDisposition(row: FoodSafetyRow, today: string): Mapped<DispositionRecord> {
  const c = common("I0470", row);
  if (!c.ok) return c;
  const publicUntil = toIsoDate(row[PUBLIC_UNTIL_FIELD]);
  if (publicUntil === null) return { ok: false, reason: "public_period_unknown" };
  // 둘 다 YYYY-MM-DD라 글자 순서가 날짜 순서예요.
  if (publicUntil < today) return { ok: false, reason: "public_period_ended" };
  return {
    ok: true,
    record: {
      ...base("I0470", c.recordId, c.name, c.maker, c.asOf),
      service: "I0470",
      details: {
        seq: c.recordId,
        businessName: c.name,
        decidedOn: c.asOf,
        publicUntil,
        ...pickText(row, OPTIONAL_FIELDS.I0470),
      },
    },
  };
}

function checkFields(service: FoodSafetyServiceId, rows: readonly FoodSafetyRow[]): FieldCheck {
  const absent: Partial<Record<string, number>> = {};
  const fields = expectedFields(service);
  for (const row of rows) {
    for (const field of fields) {
      if (!Object.prototype.hasOwnProperty.call(row, field)) absent[field] = (absent[field] ?? 0) + 1;
    }
  }
  const neverSeen = rows.length === 0 ? [] : fields.filter((field) => absent[field] === rows.length);
  return { rows: rows.length, absent, neverSeen };
}

function mapRow<S extends FoodSafetyServiceId>(
  service: S,
  row: FoodSafetyRow,
  today: string,
): Mapped<FoodSafetyRecordByService[S]> {
  switch (service) {
    case "I0030":
      return toProductReport(row) as Mapped<FoodSafetyRecordByService[S]>;
    case "I0490":
      return toRecall(row) as Mapped<FoodSafetyRecordByService[S]>;
    default:
      return toDisposition(row, today) as Mapped<FoodSafetyRecordByService[S]>;
  }
}

export function toRecords<S extends FoodSafetyServiceId>(
  service: S,
  rows: readonly FoodSafetyRow[],
  options: ToRecordsOptions,
): ToRecordsResult<FoodSafetyRecordByService[S]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(options.today)) {
    throw new Error("today는 YYYY-MM-DD 꼴이어야 해요");
  }
  const skipped: Partial<Record<SkipReason, number>> = {};
  const count = (reason: SkipReason) => {
    skipped[reason] = (skipped[reason] ?? 0) + 1;
  };
  const byId = new Map<string, FoodSafetyRecordByService[S]>();
  for (const row of rows) {
    const mapped = mapRow(service, row, options.today);
    if (!mapped.ok) {
      count(mapped.reason);
      continue;
    }
    if (byId.has(mapped.record.recordId)) {
      count("duplicate");
      byId.delete(mapped.record.recordId);
    }
    byId.set(mapped.record.recordId, mapped.record);
  }
  return { records: [...byId.values()], skipped, fieldCheck: checkFields(service, rows) };
}
