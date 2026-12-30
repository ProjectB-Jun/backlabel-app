import { describe, expect, expectTypeOf, it } from "vitest";
import type { ExternalRecord, FoodSafetyServiceId } from "@/lib/contracts";
import { toChangedSinceParam, toIsoDate } from "../dates";
import { canFetchTodaysChanges, isDaytimeLimitWindow, kstDate } from "../limits";
import { toRecords } from "../records";
import { FOODSAFETY_SERVICE_IDS, SERVICE_SPECS, expectedFields } from "../services";
import { dispositionRow, productRow, recallRow } from "./fake-responses";

const today = "2026-12-21";

/** 칸 이름 자체를 뺀 줄. */
function without(row: Record<string, unknown>, ...fields: string[]) {
  const copy = { ...row };
  for (const field of fields) delete copy[field];
  return copy;
}

/** 칸 이름을 모두 소문자로 바꾼 줄(실제 응답의 칸 이름이 짐작과 다른 경우). */
function lowercaseKeys(row: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key.toLowerCase(), value]));
}

describe("서비스 목록", () => {
  it("약속의 서비스 번호를 하나도 빠뜨리지 않아요", () => {
    // 배열에서 하나가 빠지거나 약속에 번호가 늘면 타입 검사가 실패해요.
    expectTypeOf<(typeof FOODSAFETY_SERVICE_IDS)[number]>().toEqualTypeOf<FoodSafetyServiceId>();
    expect([...FOODSAFETY_SERVICE_IDS].sort()).toEqual(Object.keys(SERVICE_SPECS).sort());
  });
});

describe("품목제조 신고(I0030)를 외부 기록으로", () => {
  it("품목제조번호가 기록 ID, 허가일자가 기준일, 품목명과 업소명이 이름과 만든 곳이에요", () => {
    const { records, skipped } = toRecords("I0030", [productRow(1)], { today });
    expect(skipped).toEqual({});
    expect(records.length).toBe(1);
    const record = records[0];
    const asContract: ExternalRecord = record;
    expect(asContract).toMatchObject({
      source: "식품안전나라 건강기능식품 품목제조 신고사항 현황",
      recordId: "20200010000001",
      name: "시험용 비타민 정 1",
      maker: "가상건강제조(주)",
      asOf: "2020-10-15",
      url: "https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=I0030",
    });
    expect(record.urlKind).toBe("dataset");
    expect(record.details).toEqual({
      reportNo: "20200010000001",
      licenseNo: "19900000001",
      productName: "시험용 비타민 정 1",
      businessName: "가상건강제조(주)",
      permittedOn: "2020-10-15",
      primaryFunction: "시험용 기능성 문구",
      intakeCaution: "시험용 주의사항",
      intakeMethod: "1일 1회, 1회 1정을 물과 함께 섭취",
      standards: "1) 성상: 시험용 정제\n2) 비타민C: 표시량(100 mg/ 1560 mg)의 80 ~ 150%",
      productionStatus: "아니오",
      industry: "건강기능식품전문제조업",
      functionalIngredients: "시험용 원재료",
      lastUpdatedAt: "2026-12-01 10:00:00",
    });
  });

  it("업소명이 비면 만든 곳은 null이에요", () => {
    const { records } = toRecords("I0030", [productRow(1, { BSSH_NM: "  " })], { today });
    expect(records[0].maker).toBeNull();
  });
});

describe("회수·판매중지(I0490)를 외부 기록으로", () => {
  it("일련번호가 기록 ID, 등록일이 기준일이에요", () => {
    const { records } = toRecords("I0490", [recallRow(1)], { today });
    expect(records[0]).toMatchObject({
      source: "식품안전나라 회수·판매중지 정보",
      recordId: "900001",
      name: "시험용 유산균 1",
      maker: "가상바이오식품",
      asOf: "2026-11-30",
      url: "https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=I0490",
    });
    expect(records[0].details).toMatchObject({
      reportNo: "20200010000001",
      reason: "시험용 회수 사유",
      grade: "3등급",
      foodCategory: "건강기능식품",
      registeredOn: "2026-11-30",
    });
  });

  it("제품 사진 주소, 주소, 전화는 옮기지 않아요", () => {
    const { records } = toRecords("I0490", [recallRow(1)], { today });
    const text = JSON.stringify(records);
    expect(text.includes("fake-product-photo")).toBe(false);
    expect(text.includes("지어낸로")).toBe(false);
    expect(text.includes("000-0000-0000")).toBe(false);
  });
});

describe("행정처분결과(I0470)를 외부 기록으로", () => {
  it("전산키가 기록 ID, 처분 확정일이 기준일, 업소명이 이름과 만든 곳이에요", () => {
    const { records } = toRecords("I0470", [dispositionRow(1)], { today });
    expect(records[0]).toMatchObject({
      source: "식품안전나라 행정처분결과",
      recordId: "700001",
      name: "가상건강제조(주)",
      maker: "가상건강제조(주)",
      asOf: "2026-03-01",
      url: "https://www.foodsafetykorea.go.kr/api/openApiInfo.do?svc_no=I0470",
    });
    expect(records[0].details).toMatchObject({
      dispositionType: "시정명령",
      law: "시험용 법령",
      publicUntil: "2027-03-01",
      agency: "가상시청",
    });
  });

  it("대표자명, 주소, 전화는 옮기지 않아요", () => {
    const { records } = toRecords("I0470", [dispositionRow(1)], { today });
    const text = JSON.stringify(records);
    expect(text.includes("홍가상")).toBe(false);
    expect(text.includes("지어낸로")).toBe(false);
    expect(text.includes("000-1111-2222")).toBe(false);
  });

  it("공개기한이 지난 기록은 빼고, 공개기한 날까지는 남겨요", () => {
    const { records, skipped } = toRecords(
      "I0470",
      [
        dispositionRow(1, { PUBLIC_DT: "20261220" }),
        dispositionRow(2, { PUBLIC_DT: "20261221" }),
        dispositionRow(3, { PUBLIC_DT: "2027-01-31" }),
      ],
      { today },
    );
    expect(records.map((r) => r.recordId)).toEqual(["700002", "700003"]);
    expect(skipped).toEqual({ public_period_ended: 1 });
  });

  it("공개기한이 비었거나 읽을 수 없으면 빼요", () => {
    const { records, skipped } = toRecords(
      "I0470",
      [dispositionRow(1, { PUBLIC_DT: "" }), dispositionRow(2, { PUBLIC_DT: "상시" }), dispositionRow(3, { PUBLIC_DT: null })],
      { today },
    );
    expect(records).toEqual([]);
    expect(skipped).toEqual({ public_period_unknown: 3 });
  });
});

describe("빼는 줄", () => {
  it("기록 ID, 이름, 기준일을 읽을 수 없는 줄은 까닭별로 세고 빼요", () => {
    const { records, skipped } = toRecords(
      "I0030",
      [
        productRow(1, { PRDLST_REPORT_NO: "" }),
        productRow(2, { PRDLST_NM: null }),
        productRow(3, { PRMS_DT: "미상" }),
        productRow(4),
      ],
      { today },
    );
    expect(records.map((r) => r.recordId)).toEqual(["20200010000004"]);
    expect(skipped).toEqual({ missing_id: 1, missing_name: 1, bad_date: 1 });
  });

  it("같은 기록 ID가 다시 나오면 뒤의 줄을 남겨요", () => {
    const { records, skipped } = toRecords(
      "I0490",
      [recallRow(1, { RTRVLPRVNS: "먼저 받은 사유" }), recallRow(2), recallRow(1, { RTRVLPRVNS: "나중에 받은 사유" })],
      { today },
    );
    expect(records.map((r) => r.recordId)).toEqual(["900002", "900001"]);
    expect(records[1].details.reason).toBe("나중에 받은 사유");
    expect(skipped).toEqual({ duplicate: 1 });
  });

  it("숫자로 온 칸도 글로 읽어요", () => {
    const { records } = toRecords("I0490", [recallRow(1, { RTRVLDSUSE_SEQ: 900001, CRET_DTM: 20261130 })], {
      today,
    });
    expect(records[0].recordId).toBe("900001");
    expect(records[0].asOf).toBe("2026-11-30");
  });

  it("오늘 날짜가 YYYY-MM-DD가 아니면 바로 알려요", () => {
    expect(() => toRecords("I0470", [], { today: "20261221" })).toThrow();
  });
});

describe("칸 이름 맞춤 검사", () => {
  it("칸 이름이 모두 맞으면 없는 칸도, 한 번도 못 본 칸도 없어요", () => {
    for (const [service, row] of [
      ["I0030", productRow(1)],
      ["I0490", recallRow(1)],
      ["I0470", dispositionRow(1)],
    ] as const) {
      const { fieldCheck } = toRecords(service, [row], { today });
      expect(fieldCheck).toEqual({ rows: 1, absent: {}, neverSeen: [] });
    }
  });

  it("칸 이름이 없는 줄과 값이 빈 줄을 나눠 세요", () => {
    const { records, fieldCheck } = toRecords(
      "I0030",
      [without(productRow(1), "LCNS_NO"), productRow(2, { LCNS_NO: "" }), productRow(3)],
      { today },
    );
    // 기록의 값은 둘 다 null이에요.
    expect(records.map((r) => r.details.licenseNo)).toEqual([null, null, "19900000003"]);
    // 칸 이름이 없던 줄만 세요.
    expect(fieldCheck.absent).toEqual({ LCNS_NO: 1 });
    expect(fieldCheck.neverSeen).toEqual([]);
  });

  it("어느 줄에도 없는 선택 칸은 neverSeen에 남고 기록은 그대로 만들어요", () => {
    const { records, fieldCheck } = toRecords(
      "I0490",
      [without(recallRow(1), "LCNS_NO"), without(recallRow(2), "LCNS_NO")],
      { today },
    );
    expect(records.length).toBe(2);
    expect(fieldCheck.absent).toEqual({ LCNS_NO: 2 });
    expect(fieldCheck.neverSeen).toEqual(["LCNS_NO"]);
  });

  it("칸 이름이 하나도 안 맞으면 모든 칸이 neverSeen에 남아요", () => {
    const { records, skipped, fieldCheck } = toRecords(
      "I0470",
      [lowercaseKeys(dispositionRow(1)), lowercaseKeys(dispositionRow(2))],
      { today },
    );
    expect(records).toEqual([]);
    expect(skipped).toEqual({ missing_id: 2 });
    expect(fieldCheck.neverSeen).toEqual(expectedFields("I0470"));
    expect(fieldCheck.neverSeen.includes("PUBLIC_DT")).toBe(true);
  });

  it("줄이 없으면 neverSeen도 비어요", () => {
    expect(toRecords("I0030", [], { today }).fieldCheck).toEqual({ rows: 0, absent: {}, neverSeen: [] });
  });

  it("행정처분결과는 업소명 칸을 한 번만 세요", () => {
    const fields = expectedFields("I0470");
    expect(fields.filter((f) => f === "PRCSCITYPOINT_BSSHNM").length).toBe(1);
  });
});

describe("원본 주소", () => {
  it("모든 서비스의 원본 주소가 https예요", () => {
    for (const spec of Object.values(SERVICE_SPECS)) {
      expect(new URL(spec.datasetPage).protocol).toBe("https:");
    }
  });
});

describe("날짜", () => {
  it("흔한 날짜 꼴을 YYYY-MM-DD로 읽어요", () => {
    expect(toIsoDate("20231215")).toBe("2023-12-15");
    expect(toIsoDate("2023-12-15")).toBe("2023-12-15");
    expect(toIsoDate("2023.12.5")).toBe("2023-12-05");
    expect(toIsoDate("2023/12/15")).toBe("2023-12-15");
    expect(toIsoDate("2023-12-15 10:00:00.0")).toBe("2023-12-15");
    expect(toIsoDate("20231215103000")).toBe("2023-12-15");
    expect(toIsoDate("202312151030")).toBe("2023-12-15");
    expect(toIsoDate("202312151")).toBeNull();
    expect(toIsoDate(20231215)).toBe("2023-12-15");
  });

  it("없는 날짜와 읽을 수 없는 값은 null이에요", () => {
    expect(toIsoDate("20230230")).toBeNull();
    expect(toIsoDate("2023-13-01")).toBeNull();
    expect(toIsoDate("")).toBeNull();
    expect(toIsoDate(null)).toBeNull();
    expect(toIsoDate(undefined)).toBeNull();
    expect(toIsoDate("상시")).toBeNull();
  });

  it("증분 인자는 YYYY-MM-DD만 받아 YYYYMMDD로 바꿔요", () => {
    expect(toChangedSinceParam("2026-12-20")).toBe("20261220");
    expect(toChangedSinceParam("2026-2-1")).toBeNull();
    expect(toChangedSinceParam("2026-02-30")).toBeNull();
  });

  it("한국 날짜와 낮 시간 한도 창을 한국 시간으로 셈해요", () => {
    // UTC 15:30은 한국 시간 다음 날 00:30이에요.
    expect(kstDate(Date.parse("2026-12-21T15:30:00Z"))).toBe("2026-12-22");
    // 한국 시간 05:59와 06:00, 18:59와 19:00
    expect(isDaytimeLimitWindow(Date.parse("2026-12-21T20:59:00Z"))).toBe(false);
    expect(isDaytimeLimitWindow(Date.parse("2026-12-21T21:00:00Z"))).toBe(true);
    expect(isDaytimeLimitWindow(Date.parse("2026-12-22T09:59:00Z"))).toBe(true);
    expect(isDaytimeLimitWindow(Date.parse("2026-12-22T10:00:00Z"))).toBe(false);
    // 오늘 바뀐 자료는 19시부터. 새벽 3시에도 아직이에요.
    const ready = ["2026-12-22T09:59:00Z", "2026-12-22T10:00:00Z", "2026-12-22T18:00:00Z"].map((at) => canFetchTodaysChanges(Date.parse(at)));
    expect(ready).toEqual([false, true, false]);
  });
});
