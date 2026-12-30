import { describe, expect, it } from "vitest";
import type { DispositionRecord, ProductReportRecord, RecallRecord } from "@/lib/external/foodsafety/records";
import { MAX_COMPANIES, linkRecords, matchNames, type MatchTarget, type MatchedCompany } from "./index";
import { baseName, distinctiveKey, isGenericName, mentionsName, nameAt, nameKey, nameWords, recordNumber, splitCompany } from "./names";

// 이름, 회사, 번호는 모두 지어낸 것이에요.
let next = 0;
function report(productName: string, businessName: string | null, licenseNo: string | null, more: Partial<ProductReportRecord["details"]> = {}) {
  next += 1;
  const reportNo = more.reportNo ?? `P${next}`;
  const permittedOn = more.permittedOn ?? "2026-01-02";
  return {
    source: "시험",
    recordId: reportNo,
    name: productName,
    maker: businessName,
    asOf: permittedOn,
    url: "https://example.com",
    urlKind: "dataset",
    service: "I0030",
    details: { reportNo, licenseNo, productName, businessName, permittedOn, functionalIngredients: null, ...more },
  } as ProductReportRecord;
}
const recall = (seq: string, reportNo: string | null, licenseNo: string | null, businessName = "아무 회사", productName = "다른 제품") =>
  ({ service: "I0490", recordId: seq, details: { seq, reportNo, licenseNo, businessName, productName } }) as RecallRecord;
const penalty = (seq: string, licenseNo: string | null, businessName = "아무 회사") =>
  ({ service: "I0470", recordId: seq, details: { seq, licenseNo, businessName } }) as DispositionRecord;

/** 이름 하나를 이은 결과: 회사마다 이름, 이은 까닭, 제품 수와, 가릴 수 없는 까닭. */
function match(name: string | MatchTarget, reports: readonly ProductReportRecord[], others: readonly string[] = []) {
  const target = typeof name === "string" ? { id: "x", name } : name;
  const found = matchNames([target, ...others.map((other) => ({ id: other, name: other }))], reports).get(target.id)!;
  return { companies: found.companies.map(({ name: company, by, products }) => [company, by, products.length]), unsure: found.unsure };
}
const nothing = { companies: [], unsure: null };

describe("이름 견주기", () => {
  it("띄어쓰기, 대소문자, 전각, 법인 표시가 달라도 같은 이름이에요", () => {
    expect(nameKey("㈜ 가나다-바이탈")).toBe(nameKey("가나다 바이탈 주식회사"));
    expect(nameKey("ＭoonBrook")).toBe("moonbrook");
  });

  it("이름 뒤에 원료, 제형, 꾸미는 말만 이어질 때 그 이름이 끝난 것으로 봐요", () => {
    const at = (text: string, name: string, start = 0) => nameAt(nameWords(text), start, nameKey(name))?.kind ?? null;
    for (const text of ["가온트리", "가온트리 루테인", "가온 트리 루테인", "[가온트리] 골드 루테인 해피", "가온트리 고함량비타민D3 4000IU", "가온트리 D3", "가온트리 골드 90정"]) {
      expect(at(text, "가온트리"), text).toBe("clear");
    }
    for (const text of ["가온트리루테인", "가온트리정", "가온트리500mg", "가온트리비타민B군 맥스", "가온트리철분제"]) expect(at(text, "가온트리"), text).toBe("clear");
    expect(at("프리미엄 가온트리 루테인", "가온트리", 1)).toBe("clear");
    expect(at("가온트리 비타민C 1000 해피", "가온트리 비타민C")).toBe("clear");
  });

  it("이름 뒤에 모르는 말이 오면 더 긴 다른 이름일 수 있어요", () => {
    const at = (text: string, name: string) => nameAt(nameWords(text), 0, nameKey(name))?.kind ?? null;
    for (const text of ["가온트리 디데이 오메가3", "가온트리 초이스 루테인", "가온트리 골드 디데이 오메가3", "가온트리 건강 유산균", "가온트리 코리아 루테인", "가온트리 365 루테인", "가온트리 A"]) {
      expect(at(text, "가온트리"), text).toBe("whole");
    }
    for (const text of ["가온트리원 루테인", "가온트리정원 루테인", "가온트리365 루테인", "가온트리프로틴랩 콜라겐", "가온트리프로틴 랩 콜라겐", "가온트리골드 루테인", "가온트리D 루테인"]) {
      expect(at(text, "가온트리"), text).toBe("part");
    }
    // 짧은 이름은 원료가 붙어 있어도 다른 낱말일 수 있어요.
    expect(at("달비타민", "달")).toBe("part");
    expect(at("새가온트리 루테인", "가온트리")).toBeNull();
  });

  it("글 어딘가에 붙여 쓴 이름도 알아봐요. 짧은 이름은 낱말의 처음에서만 봐요", () => {
    expect(mentionsName(nameWords("새벽건강노을핏골드"), "노을핏")).toBe(true);
    expect(mentionsName(nameWords("보름달 비타민"), "달")).toBe(false);
    expect(mentionsName(nameWords("보름 달비타민"), "달")).toBe(true);
  });

  it("이름에서 흔한 말을 뺀 나머지를 찾아요", () => {
    expect(distinctiveKey("모락핏 골드")).toBe("모락핏");
    expect(distinctiveKey("초롱쿠 식물성 퓨어 알티지 오메가3")).toBe("초롱쿠");
    expect(distinctiveKey("새벽 비타민C")).toBe("새벽비타민c");
  });

  it("원료, 제형, 나라, 인증 표시만으로 된 이름을 가려내요", () => {
    for (const name of ["비타민C 1000", "루테인", "오메가3", "고함량 비타민D3 5000IU", "프리미엄 홍삼정", "미국 종합비타민", "USP Verified Mark", "GMP 인증마크", "NSF Certified for Sport", "()",
      "콘드로이친", "로얄젤리", "멜라토닌", "나토키나제", "감마리놀렌산", "비타민디", "비타민B군", "멀티비타민 앤 미네랄", "철분제", "침향환", "흑염소 진액", "유산균 100억",
      "Fish Oil", "Magnesium Glycinate"]) {
      expect(isGenericName(name), name).toBe(true);
    }
    for (const name of ["끄덕담", "끄덕담 비타민C", "Moonrum", "한국봄눈제약", "비타민가게"]) expect(isGenericName(name), name).toBe(false);
  });

  it("괄호 안의 말과 끝에 붙은 설명은 빼요. 괄호 안에서 다른 이름을 짐작하지 않아요", () => {
    expect(baseName("끄덕담 (봄눈재팜 브랜드)")).toBe("끄덕담");
    expect(baseName("끄덕담 오메가3 (듀얼 / 트리플)")).toBe("끄덕담 오메가3");
    expect(baseName("Moonrum (종합비타민)")).toBe("Moonrum");
    expect(baseName("모락핏 골드 시리즈")).toBe("모락핏 골드");
    expect(baseName("(느루핀)")).toBe("(느루핀)");
  });

  it("앞이 회사 이름이면 회사와 제품 이름으로 나눠요", () => {
    const isCompany = (key: string) => key === "두메찬식품";
    expect(splitCompany("두메찬식품 모락핏 골드", isCompany)).toEqual({ company: "두메찬식품", product: "모락핏 골드" });
    expect(splitCompany("두메찬식품", isCompany)).toBeNull();
    expect(splitCompany("느루핀 골드", isCompany)).toBeNull();
  });

  it("번호가 아니거나 자리만 채운 값은 번호로 쓰지 않아요", () => {
    expect(recordNumber("2004-0020 001")).toBe("20040020001");
    for (const value of [null, "", "0", "-", "0000000", "해당없음", "N/A"]) expect(recordNumber(value), String(value)).toBeNull();
  });
});

describe("제품 이름으로 잇기", () => {
  it("앞부분만 같은 다른 이름의 회사에 잇지 않고, 가릴 수 없다고 해요", () => {
    const reports = [report("가온트리원 루테인", "라마제약", "L1"), report("가온트리코어 D", "바사식품", "L2")];
    expect(match("가온트리", reports)).toEqual({ companies: [], unsure: "similar" });
    expect(match("가온트리", [...reports, report("가온트리 아연", "봄눈재팜", "L3")])).toEqual({ companies: [["봄눈재팜", "product", 1]], unsure: null });
  });

  it("띄어 쓴 더 긴 브랜드나, 붙여 쓴 더 긴 브랜드의 제품에 잇지 않아요", () => {
    for (const product of ["가온트리 디데이 오메가3", "가온트리 초이스 루테인", "가온트리프로틴랩 콜라겐"]) {
      expect(match("가온트리", [report(product, "라마제약", "L1")]), product).toEqual({ companies: [], unsure: "similar" });
    }
  });

  it("품목명에 붙여 쓴 이름이 있으면 찾지 못했다고 하지 않아요", () => {
    expect(match("노을핏", [report("새벽건강노을핏골드", "새벽건강", "L1")])).toEqual({ companies: [], unsure: "similar" });
    expect(match("노을핏", [report("새벽건강 도라지차", "새벽건강", "L1")])).toEqual(nothing);
  });

  it("띄어 쓴 더 긴 회사 이름의 앞부분에도 잇지 않아요", () => {
    const reports = [report("홍삼정", "가온트리건강", "L1"), report("가온트리 건강 유산균", "라마제약", "L2")];
    expect(match("가온트리", reports)).toEqual({ companies: [], unsure: "similar" });
  });

  it("원료나 제품군 이름은 그 말이 든 제품에 잇지 않아요", () => {
    const reports = [report("비타민C 1000", "봄눈재팜", "L1"), report("루테인 지아잔틴", "라마제약", "L2")];
    expect(match("비타민C 1000", reports)).toEqual({ companies: [], unsure: "generic" });
    expect(match("루테인", reports)).toEqual({ companies: [], unsure: "generic" });
    expect(match("종합비타민 (Multivitamin)", reports)).toEqual({ companies: [], unsure: "generic" });
  });

  it("낱말 목록에 없어도, 여러 회사가 기능성 원재료로 적은 말이면 원료로 봐요", () => {
    const filed = (count: number) =>
      Array.from({ length: count }, (_, i) => report("봄가루풀 정", `회사${i}`, `L${i + 10}`, { functionalIngredients: "봄가루풀추출물, 아연" }));
    expect(match("봄가루풀", filed(3))).toEqual({ companies: [], unsure: "generic" });
    expect(match("봄가루풀", filed(2)).companies).toHaveLength(2);
  });

  it("이름은 품목명 맨 앞이나 회사 이름 바로 뒤에 있을 때만 이어요", () => {
    expect(match("노을핏", [report("프리미엄 노을핏 골드", "라마제약", "L1")])).toEqual({ companies: [], unsure: "similar" });
    const reports = [report("홍삼정", "새벽건강", "L1"), report("새벽건강 노을핏 골드", "라마제약", "L2")];
    expect(match("노을핏", reports)).toEqual({ companies: [["라마제약", "product", 1]], unsure: null });
  });

  it("회사 이름과 브랜드가 함께 적힌 제품은 두 이름 모두에 이어요", () => {
    const reports = [report("새벽건강 노을핏 골드", "새벽건강", "L1")];
    expect(match("노을핏", reports, ["새벽건강"])).toEqual({ companies: [["새벽건강", "product", 1]], unsure: null });
    expect(match("새벽건강", reports, ["노을핏"])).toEqual({ companies: [["새벽건강", "company", 1]], unsure: null });
    // 더 긴 이름이 함께 순위에 있어도 짧은 이름을 "찾지 못함"으로 두지 않아요.
    expect(match("노을핏", [report("노을핏 키즈 비타민D", "라마제약", "L2")], ["노을핏 키즈"]).companies).toHaveLength(1);
  });

  it("괄호 안이 제품군이나 회사 이름이어도 그것으로 찾지 않아요", () => {
    const reports = [report("종합비타민 미네랄", "라마제약", "L1"), report("홍삼정", "봄눈재팜", "L2")];
    expect(match("Moonrum (종합비타민)", reports)).toEqual(nothing);
    expect(match("Moonrum (봄눈재팜)", reports)).toEqual(nothing);
    expect(match("문브룩 (Moonbrook)", [report("MOONBROOK D3", "라마제약", "L1")])).toEqual(nothing);
  });

  it("사람이 확인한 다른 이름과 하위 제품으로는 찾아요", () => {
    const core = [report("느루핀 코어", "라마제약", "L1")];
    expect(match("느루핀", core)).toEqual({ companies: [], unsure: "similar" });
    expect(match({ id: "x", name: "느루핀", aliases: ["느루핀 코어"] }, core).companies).toEqual([["라마제약", "product", 1]]);
    const target = { id: "x", name: "문브룩", aliases: ["Moonbrook"] };
    expect(match(target, [report("MOONBROOK D3", "라마제약", "L1")]).companies).toEqual([["라마제약", "product", 1]]);
  });

  it("품목명이 흔한 말뿐인 제품은 잇지 않고, 신고가 있으면 가릴 수 없다고 해요", () => {
    const reports = [report("식물성 오메가3", "라마제약", "L1"), report("식물성 오메가3 골드", "봄눈재팜", "L2")];
    const target = { id: "x", name: "느루핀 식물성 오메가3" };
    // "느루핀"이 회사 이름인 줄 모르면 흔한 말만 떼어 볼 수 없어요.
    expect(match(target, reports)).toEqual(nothing);
    const withCompany = [...reports, report("느루핀 아연", "느루핀", "L9")];
    expect(match(target, withCompany)).toEqual({ companies: [], unsure: "similar" });
    expect(match(target, withCompany.slice(1))).toEqual(nothing);
    // 바로 그 회사가 신고했으면 이어요.
    expect(match(target, [...withCompany, report("식물성 오메가3", "느루핀", "L9")]).companies).toEqual([["느루핀", "product", 1]]);
    // 흔한 말뿐인 다른 이름으로는 잇지 않아요.
    expect(match({ ...target, aliases: ["식물성 오메가3"] }, reports)).toEqual(nothing);
  });

  it("이어진 회사가 너무 많으면 한 이름으로 보지 않아요", () => {
    const reports = Array.from({ length: MAX_COMPANIES + 1 }, (_, i) => report("느루핀 아연", `회사${i}`, `L${i + 10}`));
    expect(match("느루핀", reports)).toEqual({ companies: [], unsure: "many" });
    expect(match("느루핀", reports.slice(1)).companies).toHaveLength(MAX_COMPANIES);
    // 이름이 같은 회사가 있어도 마찬가지예요.
    expect(match("느루핀", [...reports, report("느루핀 칼슘", "느루핀", "L99")])).toEqual({ companies: [], unsure: "many" });
  });

  it("사람이 뺀 회사에는 잇지 않아요", () => {
    const reports = [report("느루핀 아연", "라마제약", "L-1"), report("느루핀 칼슘", "봄눈재팜", "L2")];
    expect(match({ id: "x", name: "느루핀", blocked: ["L1"] }, reports)).toEqual({ companies: [["봄눈재팜", "product", 1]], unsure: null });
    expect(match({ id: "x", name: "느루핀", blocked: ["L1", "L2"] }, reports)).toEqual({ companies: [], unsure: "blocked" });
    expect(match({ id: "x", name: "느루핀", blocked: "all" }, reports)).toEqual({ companies: [], unsure: "blocked" });
  });

  it("신고한 회사를 제품이 많은 순서로 묶고, 종류를 정하면 다른 종류의 제품은 보지 않아요", () => {
    const matches = matchNames(
      [{ id: "a", name: "느루핀" }, { id: "z", name: "온새미로" }],
      [
        report("느루핀 비타민D", "두메찬식품", "L2"),
        report("느루핀 비타민 D3 플러스", "(주)서릿골바이오", "L1"),
        report("느루핀 데일리", "(주)서릿골바이오", "L1", { functionalIngredients: "비타민 D, 아연" }),
        report("느루핀 오메가3", "봄눈재팜", "L3"),
      ],
      { topic: ["비타민D", "비타민디"] },
    );
    expect(matches.get("a")?.companies.map(({ name }) => name)).toEqual(["(주)서릿골바이오", "두메찬식품"]);
    expect(matches.get("z")).toMatchObject(nothing);
  });

  it("상호를 바꾼 회사는 하나로 묶고 최근 이름을 써요. 번호가 자리만 채운 값이면 이름으로 나눠요", () => {
    const renamed = [
      report("느루핀 비타민D", "옛 상호", "L1", { permittedOn: "2020-01-01" }),
      report("느루핀 비타민D 골드", "새 상호", "L1", { permittedOn: "2026-01-01" }),
    ];
    expect(match("느루핀", renamed).companies).toEqual([["새 상호", "product", 2]]);
    expect(match("느루핀", [report("느루핀 아연", "라마제약", "0"), report("느루핀 칼슘", "봄눈재팜", "0")]).companies).toHaveLength(2);
  });
});

describe("회사 이름으로 잇기", () => {
  const reports = [
    report("모락핏 골드 스틱", "두메찬식품(주)", "L2"),
    report("모락핏 골드", "너울목헬스", "L4"),
    report("두메찬식품 종합비타민", "두메찬식품(주)", "L2"),
    report("두메찬식품 홍삼정", "봄눈재팜", "L3"),
  ];

  it("이름이 같은 회사가 이 이름의 제품도 신고했으면 맨 앞에 두고, 그 회사가 신고한 제품을 모두 담아요", () => {
    expect(match("두메찬식품", reports).companies).toEqual([
      ["두메찬식품(주)", "company", 2],
      ["봄눈재팜", "product", 1],
    ]);
    // 자기 회사 이름을 앞에 적은 제품은 뒤에 어떤 이름이 와도 그 회사의 것이에요. 남이 신고한 것은 아니에요.
    expect(match("두메찬식품", [report("두메찬식품 모락핏", "두메찬식품", "L2")]).companies).toEqual([["두메찬식품", "company", 1]]);
    expect(match("두메찬식품", [report("두메찬식품 모락핏", "봄눈재팜", "L3")])).toEqual({ companies: [], unsure: "similar" });
    expect(match("두메찬", [report("종합비타민", "두메찬식품", "L2")])).toEqual(nothing);
  });

  it("회사 이름만 같고 이 이름의 제품이 없으면 신고한 회사로 보지 않아요", () => {
    const stranger = report("홍삼정", "주식회사 새벽스", "L1");
    expect(match("새벽스", [stranger])).toEqual({ companies: [], unsure: "same-name" });
    // 이름으로 확인한 회사가 따로 있으면 그 회사만이에요.
    expect(match("새벽스", [stranger, report("새벽스 비타민C", "라마제약", "L2")])).toEqual({ companies: [["라마제약", "product", 1]], unsure: null });
  });

  it("이름이 같은 회사가 둘 이상이면 품목명으로 확인한 것만 이어요", () => {
    const twins = [report("홍삼정", "새벽스", "L1"), report("칼슘", "(주)새벽스", "L2")];
    expect(match("새벽스", twins)).toEqual({ companies: [], unsure: "same-name" });
    expect(match("새벽스", [...twins, report("새벽스 아연", "(주)새벽스", "L2")]).companies).toEqual([["(주)새벽스", "product", 1]]);
  });

  it("앞이 회사 이름인 제품은 바로 그 회사가 신고한 것만 이어요", () => {
    expect(match("두메찬식품 모락핏 골드 시리즈", reports).companies).toEqual([["두메찬식품(주)", "product", 1]]);
  });

  it("회사 이름을 뺀 나머지가 흔한 말이면, 품목명 전체가 그 말일 때만 이어요", () => {
    expect(match("새벽스 베스트", [report("홍삼 베스트", "(주)새벽스", "L1")])).toMatchObject({ companies: [] });
    expect(match("새벽스 베스트", [report("베스트 홍삼", "(주)새벽스", "L1")])).toMatchObject({ companies: [] });
    expect(match("새벽스 베스트", [report("베스트", "(주)새벽스", "L1")]).companies).toEqual([["(주)새벽스", "product", 1]]);
    expect(match("새벽스 베스트", [report("칼슘", "(주)새벽스", "L1"), report("새벽스 베스트 홍삼", "라마제약", "L2")]).companies).toEqual([
      ["라마제약", "product", 1],
    ]);
  });
});

describe("회수와 행정처분 잇기", () => {
  const product = report("느루핀 비타민D", "서릿골바이오", "L1", { reportNo: "R1" });
  const company: MatchedCompany = { licenseNo: "L1", name: "서릿골바이오", by: "product", products: [product], named: [product] };
  const link = (recalls: RecallRecord[], from = company) =>
    linkRecords(from, ["느루핀"], recalls, []).recalls.map(({ record, about }) => [record.recordId, about]);

  it("번호가 같은 기록만 잇고, 이 제품과 회사의 다른 제품을 나눠요", () => {
    const linked = linkRecords(
      company,
      ["느루핀"],
      [recall("1", "R1", "L1"), recall("2", "R9", "L1"), recall("3", null, "L1"), recall("4", null, null, "서릿골바이오"), recall("5", "R8", "L2")],
      [penalty("6", "L1"), penalty("7", "L2"), penalty("8", null, "서릿골바이오")],
    );
    expect(linked.recalls.map(({ record, about }) => [record.recordId, about])).toEqual([["1", "name"], ["2", "other"], ["3", "other"]]);
    expect(linked.penalties.map((r) => r.recordId)).toEqual(["6"]);
    expect(linked.searched).toBe(true);
  });

  it("신고번호가 없거나 신고 자료에 없는 회수에 이 이름이 있으면, 다른 제품이라고 하지 않아요", () => {
    expect(
      link([
        recall("1", null, "L1", "서릿골바이오", "느루핀 비타민 D"),
        recall("2", null, "L1", "서릿골바이오", "느루핀 아연"),
        recall("3", "R9", "L1", "서릿골바이오", "프리미엄 느루핀 칼슘"),
        recall("4", null, "L1", "서릿골바이오", "도라지차"),
        recall("5", null, "L2", "남의 회사", "느루핀 비타민D"),
      ]),
    ).toEqual([["1", "name"], ["2", "unsure"], ["3", "unsure"], ["4", "other"]]);
  });

  it("회사 이름으로 이은 것이면, 그 회사의 회수를 이 이름의 것으로 세지 않아요", () => {
    const other = report("종합비타민", "느루핀", "L1", { reportNo: "R2" });
    const byName: MatchedCompany = { ...company, name: "느루핀", by: "company", products: [product, other] };
    expect(link([recall("1", "R1", "L1"), recall("2", "R2", "L1", "느루핀", "종합비타민")], byName)).toEqual([["1", "name"], ["2", "other"]]);
  });

  it("브랜드 이름으로 시작하는 회사면, 브랜드 이름 없이 적힌 회수를 다른 제품이라고 하지 않아요", () => {
    const records = [recall("1", "R9", "L1", "느루핀헬스", "멀티비타민 올인원")];
    for (const name of ["느루핀 헬스(주)", "(주)느루핀헬스"]) expect(link(records, { ...company, name }), name).toEqual([["1", "unsure"]]);
    // 여러 브랜드의 제품을 만드는 회사면 그대로 다른 제품이에요.
    expect(link(records, { ...company, name: "서릿골바이오" })).toEqual([["1", "other"]]);
  });

  it("회사와 제품 이름이 함께인 이름은, 제품 이름만 적힌 회수도 이 이름일 수 있다고 봐요", () => {
    const filed = report("모락핏 골드 스틱", "두메찬식품", "L2", { reportNo: "R1" });
    const { companies, keys } = matchNames([{ id: "x", name: "두메찬식품 모락핏 골드 시리즈" }], [filed]).get("x")!;
    const records = [
      recall("1", null, "L2", "두메찬식품", "모락핏 골드 90포"),
      recall("2", "R9", "L2", "두메찬식품", "두메찬모락핏스틱"),
      recall("3", "R9", "L2", "두메찬식품", "모락핏 골드 스틱"),
      recall("4", "R8", "L2", "두메찬식품", "도라지차"),
    ];
    expect(linkRecords(companies[0], keys, records, []).recalls.map(({ about }) => about)).toEqual(["unsure", "unsure", "unsure", "other"]);
  });

  it("회사의 번호가 없으면 찾아보지 못한 것이에요", () => {
    const linked = linkRecords({ ...company, licenseNo: null }, ["느루핀"], [recall("1", "R1", null), recall("2", null, null)], [penalty("3", null)]);
    expect(linked.recalls.map(({ record }) => record.recordId)).toEqual(["1"]);
    expect(linked.penalties).toEqual([]);
    expect(linked.searched).toBe(false);
  });
});
