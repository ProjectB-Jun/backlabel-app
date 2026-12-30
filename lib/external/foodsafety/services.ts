import type { FoodSafetyServiceId } from "@/lib/contracts";

/**
 * 식품의약품안전처 식품안전나라 데이터활용서비스(Open API)에서 쓰는 서비스 세 개의 정의.
 *
 * 서비스 ID, 칸 이름, 검색 인자 이름은 식품안전나라의 서비스 설명 페이지
 * (`/api/openApiInfo.do?svc_no=...`)에서 읽은 것이에요. 칸 이름은 실제 응답을 끝까지 받아 확인했어요
 * (2026-12-25, 상태 경로의 `fieldCheck`). 칸이 바뀌면 거기에 먼저 나타나요.
 */

export type { FoodSafetyServiceId };

export const FOODSAFETY_SERVICE_IDS = ["I0030", "I0490", "I0470"] as const satisfies readonly FoodSafetyServiceId[];

/** 서비스마다 쓸 수 있는 검색 인자. 여기에 없는 인자는 보내지 않아요. */
export interface FoodSafetyFilters {
  I0030: {
    /** 이 날짜 이후 바뀐 것만. `YYYY-MM-DD`로 받아 `YYYYMMDD`로 보내요(보내는 꼴은 확인 전). */
    changedSince?: string;
    /** 업소명 */
    businessName?: string;
    /** 품목명 */
    productName?: string;
    /** 품목제조번호 */
    reportNo?: string;
  };
  I0490: {
    changedSince?: string;
    /** 품목제조보고번호 */
    reportNo?: string;
  };
  I0470: {
    changedSince?: string;
    /** 인허가번호 */
    licenseNo?: string;
  };
}

/** 검색 인자를 API의 변수 이름으로. */
export const FILTER_PARAM_NAMES: {
  [S in FoodSafetyServiceId]: { [K in keyof Required<FoodSafetyFilters[S]>]: string };
} = {
  I0030: {
    changedSince: "CHNG_DT",
    businessName: "BSSH_NM",
    productName: "PRDLST_NM",
    reportNo: "PRDLST_REPORT_NO",
  },
  I0490: {
    changedSince: "CHNG_DT",
    reportNo: "PRDLST_REPORT_NO",
  },
  I0470: {
    changedSince: "CHNG_DT",
    licenseNo: "LCNS_NO",
  },
};

export interface ServiceSpec {
  id: FoodSafetyServiceId;
  /** 출처 표기에 쓰는 서비스 이름. */
  title: string;
  /** 기록 한 건을 가리키는 칸. */
  idField: string;
  /** 기록의 기준일 칸. */
  dateField: string;
  /** 제품이나 대상의 이름 칸. */
  nameField: string;
  /** 만든 곳(업소) 칸. */
  makerField: string;
  /**
   * 사람이 열어 볼 수 있는 서비스 안내 화면. 기록 한 건의 상세 화면 주소 모양은 확인하지 못해서
   * 지금은 이 주소를 원본 주소로 써요. 그래서 기록마다 `urlKind: "dataset"`을 붙여요.
   */
  datasetPage: string;
}

const INFO_PAGE = "https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=";

export const SERVICE_SPECS: { [S in FoodSafetyServiceId]: ServiceSpec } = {
  I0030: {
    id: "I0030",
    title: "건강기능식품 품목제조 신고사항 현황",
    idField: "PRDLST_REPORT_NO",
    dateField: "PRMS_DT",
    nameField: "PRDLST_NM",
    makerField: "BSSH_NM",
    datasetPage: `${INFO_PAGE}I0030`,
  },
  I0490: {
    id: "I0490",
    title: "회수·판매중지 정보",
    idField: "RTRVLDSUSE_SEQ",
    dateField: "CRET_DTM",
    nameField: "PRDTNM",
    makerField: "BSSHNM",
    datasetPage: `${INFO_PAGE}I0490`,
  },
  I0470: {
    id: "I0470",
    title: "행정처분결과",
    idField: "DSPSDTLS_SEQ",
    dateField: "DSPS_DCSNDT",
    // 행정처분은 업소에 대한 기록이라 이름과 만든 곳 모두 처분받은 업소명이에요.
    nameField: "PRCSCITYPOINT_BSSHNM",
    makerField: "PRCSCITYPOINT_BSSHNM",
    datasetPage: `${INFO_PAGE}I0470`,
  },
};

/**
 * 기록마다 옮기는 선택 칸(비어도 기록은 남는 칸). 왼쪽은 결과의 이름, 오른쪽은 응답의 칸 이름이에요.
 * 여기에 없는 칸(대표자명, 주소, 전화, 제품 사진 주소 같은 것)은 옮기지 않아요.
 */
export const OPTIONAL_FIELDS = {
  I0030: {
    licenseNo: "LCNS_NO",
    primaryFunction: "PRIMARY_FNCLTY",
    intakeCaution: "IFTKN_ATNT_MATR_CN",
    intakeMethod: "NTK_MTHD",
    standards: "STDR_STND",
    productionStatus: "PRODUCTION",
    industry: "INDUTY_CD_NM",
    functionalIngredients: "INDIV_RAWMTRL_NM",
    lastUpdatedAt: "LAST_UPDT_DTM",
  },
  I0490: {
    reportNo: "PRDLST_REPORT_NO",
    licenseNo: "LCNS_NO",
    reason: "RTRVLPRVNS",
    grade: "RTRVL_GRDCD_NM",
    foodCategory: "PRDLST_TYPE",
    productType: "PRDLST_CD_NM",
    barcode: "BRCDNO",
  },
  I0470: {
    industry: "INDUTY_CD_NM",
    licenseNo: "LCNS_NO",
    dispositionType: "DSPS_TYPECD_NM",
    dispositionContent: "DSPSCN",
    violation: "VILTCN",
    law: "LAWORD_CD_NM",
    agency: "DSPS_INSTTCD_NM",
  },
} as const satisfies { [S in FoodSafetyServiceId]: Readonly<Record<string, string>> };

/**
 * 서비스마다 옮기는 칸의 판. `OPTIONAL_FIELDS`에 칸을 더하면 그 서비스의 수를 올려요. 그러면 수집기가 앞 판으로 받아 둔
 * 자료를 처음부터 다시 받아요. 다 받을 때까지 화면은 앞 자료를 그대로 읽어요.
 */
export const FIELDS_VERSION: Readonly<Record<FoodSafetyServiceId, number>> = { I0030: 2, I0490: 1, I0470: 1 };

/** 행정처분결과의 공개기한 칸. */
export const PUBLIC_UNTIL_FIELD = "PUBLIC_DT";

/** 그 서비스에서 읽는 응답 칸 이름 전부(겹친 것은 한 번). 칸 이름 맞춤 검사에 써요. */
export function expectedFields(service: FoodSafetyServiceId): string[] {
  const spec = SERVICE_SPECS[service];
  const fields = [
    spec.idField,
    spec.nameField,
    spec.makerField,
    spec.dateField,
    ...Object.values(OPTIONAL_FIELDS[service]),
    ...(service === "I0470" ? [PUBLIC_UNTIL_FIELD] : []),
  ];
  return [...new Set<string>(fields)];
}

/** 출처 표기에 쓰는 자료 이름. 예: "식품안전나라 회수·판매중지 정보" */
export function sourceName(service: FoodSafetyServiceId): string {
  return `식품안전나라 ${SERVICE_SPECS[service].title}`;
}

export function isFoodSafetyServiceId(value: unknown): value is FoodSafetyServiceId {
  return typeof value === "string" && (FOODSAFETY_SERVICE_IDS as readonly string[]).includes(value);
}
