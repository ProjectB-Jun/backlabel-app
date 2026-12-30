/**
 * 이름을 가를 때 쓰는 흔한 말. 어느 회사의 제품에나 붙는 말만 넣어요. `nameKey`로 바꾼 꼴(소문자,
 * 띄어쓰기 없음)로 적어요.
 *
 * 빠진 말이 있으면 그 말이 든 이름은 "가릴 수 없음"이 되기 쉬워요. 반대로 브랜드 이름을 여기에 넣으면
 * 남의 기록이 붙을 수 있으니, 애매한 말은 넣지 않아요.
 */

/** 원료와 제품군. 이름 바로 뒤에 붙여 써도(`가나다비타민D`) 여기서 이름이 끝난 것으로 봐요. */
export const PRODUCT_WORDS = [
  "비타민", "비타민디", "비타민씨", "멀티비타민", "종합비타민", "미네랄", "멀티미네랄", "칼슘", "마그네슘", "마그네시움", "아연", "철분", "엽산", "셀레늄", "셀렌",
  "비오틴", "판토텐산", "나이아신", "리보플라빈", "티아민", "크롬", "망간", "구리", "요오드", "칼륨", "베타카로틴",
  "오메가", "알티지", "크릴", "크릴오일", "피쉬오일", "어유", "감마리놀렌산", "달맞이꽃종자유", "달맞이꽃", "아마씨", "들기름", "대마종자유", "보라지",
  "루테인", "지아잔틴", "아스타잔틴", "빌베리", "블루베리", "마리골드", "홍삼", "흑삼", "인삼", "산양삼", "녹용", "산삼", "침향", "공진단", "경옥고", "흑염소",
  "진액", "진과", "엑기스", "추출물", "농축액", "농축", "생유산균", "유산균", "모유유산균", "프로바이오틱스", "프리바이오틱스", "포스트바이오틱스", "신바이오틱스", "락토바실러스",
  "비피더스", "낙산균", "사균체", "프락토올리고당", "올리고당", "락토페린", "초유", "콜라겐", "콜라겐펩타이드", "펩타이드", "히알루론산", "엘라스틴", "세라마이드",
  "밀크씨슬", "밀크시슬", "실리마린", "코엔자임", "코큐텐", "글루코사민", "콘드로이친", "콘드로이틴", "엠에스엠", "식이유황", "보스웰리아", "초록입홍합", "우슬", "상어연골",
  "쏘팔메토", "소팔메토", "옥타코사놀", "가르시니아", "녹차", "카테킨", "잔티젠", "와일드망고", "시서스", "모로실", "프로폴리스", "로얄젤리", "로열젤리", "화분", "꿀",
  "알로에", "클로렐라", "스피루리나", "은행잎", "징코", "홍경천", "아쉬와간다", "아슈와간다", "테아닌", "멜라토닌", "트립토판", "가바", "락티움", "발레리안",
  "커큐민", "강황", "울금", "생강", "마늘", "흑마늘", "양파", "키토산", "폴리코사놀", "홍국", "나토", "나토키나제", "낫토", "낫토키나제", "레스베라트롤", "석류", "대두이소플라본",
  "이소플라본", "백수오", "회화나무", "크랜베리", "디만노스", "만노스", "크레아틴", "아르기닌", "카르니틴", "타우린", "류신", "아미노산", "비씨에이에이", "글루타치온",
  "포스파티딜세린", "레시틴", "단백질", "프로틴", "유청단백", "식이섬유", "차전자피", "난소화성말토덱스트린", "효소", "효모", "맥주효모", "베타글루칸", "상황버섯", "차가버섯",
  "영지버섯", "동충하초", "버섯", "스쿠알렌", "노니", "모링가", "헛개", "헛개나무", "엉겅퀴", "도라지", "쑥", "케르세틴", "퀘르세틴", "피크노제놀", "식초", "애플사이다비니거",
  "영양제", "건강기능식품", "보충제",
  "vitamin", "vitamins", "multivitamin", "multivitamins", "mineral", "minerals", "omega", "fish", "fishoil", "krill", "cod", "liver", "oil", "flaxseed", "lutein", "zeaxanthin",
  "astaxanthin", "bilberry", "probiotics", "probiotic", "prebiotic", "prebiotics", "lactobacillus", "collagen", "peptide", "peptides", "hyaluronic", "biotin", "folate", "folic", "acid",
  "calcium", "magnesium", "zinc", "iron", "selenium", "chromium", "potassium", "iodine", "niacin", "glycinate", "bisglycinate", "citrate", "oxide", "malate", "threonate", "picolinate",
  "gluconate", "protein", "whey", "creatine", "monohydrate", "arginine", "carnitine", "taurine", "glutathione", "glutamine", "bcaa", "coenzyme", "coq10", "ubiquinol", "glucosamine",
  "chondroitin", "turmeric", "curcumin", "ginseng", "ginkgo", "biloba", "ashwagandha", "rhodiola", "melatonin", "theanine", "gaba", "berberine", "quercetin", "resveratrol",
  "milk", "thistle", "saw", "palmetto", "propolis", "royaljelly", "spirulina", "chlorella", "elderberry", "cranberry", "fiber", "psyllium", "enzyme", "enzymes", "nattokinase",
] as const;

/** 제형. 짧은 말이 많아서, 이름 뒤에 남은 말이 흔한 말로만 되어 있을 때 이름이 끝난 것으로 봐요. */
export const FORM_WORDS = [
  "정", "환", "액", "분말", "캡슐", "스틱", "젤리", "구미", "츄어블", "츄어블정", "시럽", "드링크", "앰플", "파우더", "과립", "필름", "소프트젤", "연질캡슐", "샷", "액상", "음료", "가루",
  "tablet", "tablets", "capsule", "capsules", "caps", "gummy", "gummies", "softgel", "softgels", "powder", "liquid", "drops", "chewable",
] as const;

/** 꾸미는 말. 이름과 원료 사이에 와도(`가나다 골드 비타민D`) 같은 이름으로 봐요. */
export const MODIFIER_WORDS = [
  "프리미엄", "골드", "베스트", "플러스", "맥스", "데일리", "슈퍼", "울트라", "퓨어", "내추럴", "내츄럴", "액티브", "밸런스", "컴플렉스", "콤플렉스", "포뮬러",
  "고함량", "고농축", "저분자", "식물성", "동물성", "활성", "활성형", "천연", "유기농", "종합", "복합", "수용성", "지용성", "리포좀", "리포조말", "듀얼", "트리플", "더블", "초임계", "발효", "생",
  "어린이", "키즈", "아이", "유아", "청소년", "여성", "남성", "임산부", "시니어", "성인", "우먼", "맨", "하루", "한알", "한포", "매일",
  "면역", "활력", "눈", "간", "뼈", "관절", "장", "혈행", "피부", "기억력",
  "daily", "premium", "gold", "plus", "max", "best", "super", "ultra", "pure", "natural", "active", "complex", "formula", "kids", "women", "womens", "men", "mens", "adult", "adults",
  "high", "potency", "strength", "triple", "double", "liposomal", "organic",
] as const;

/**
 * 이것만으로 된 이름은 어느 회사의 것인지 가릴 수 없지만, 이름 뒤에 오면 더 긴 회사 이름이나 브랜드일
 * 수 있는 말(`가나다 건강`, `가나다 코리아`). 이름 뒤에서는 흔한 말로 보지 않아요.
 */
const OTHER_WORDS = [
  "건강", "건강식품", "식품", "가족", "온가족", "프로그램", "선물세트", "선물", "세트", "제품", "브랜드", "추천", "앤", "및", "와", "과", "제", "군", "유래",
  "한국", "코리아", "국산", "국내", "미국", "캐나다", "독일", "호주", "뉴질랜드", "일본", "영국", "프랑스", "스위스", "노르웨이", "덴마크", "이탈리아",
  "korea", "korean", "usa", "american", "canada", "canadian", "german", "germany", "australia", "australian", "japan", "japanese", "norway", "norwegian",
  "usp", "nsf", "gmp", "cgmp", "haccp", "ifos", "iso", "fda", "인증", "마크", "인증마크", "표시", "verified", "certified", "certification", "mark", "seal", "quality",
  "rtg", "epa", "dha", "msm", "coq", "nmn", "nad", "sport", "sports", "health", "supplement", "supplements", "the", "for", "and", "with", "of", "in",
] as const;

export const GENERIC_WORDS: readonly string[] = [...PRODUCT_WORDS, ...FORM_WORDS, ...MODIFIER_WORDS, ...OTHER_WORDS];

/** 낱말의 처음이 아닌 자리에서만 흔한 말로 보는 것. `비타민b군`, `철분제`의 끝이에요. */
export const SUFFIX_WORDS = ["제", "군"] as const;
