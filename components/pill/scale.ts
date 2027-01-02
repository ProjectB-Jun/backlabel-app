import { browserStorageKey } from "@/lib/contracts/continuity";

/**
 * 1mm가 화면에서 몇 CSS 픽셀인지 정하는 규칙.
 *
 * 브라우저는 화면이 실제로 몇 mm인지 알려 주지 않아요. 그래서 화면 폭과 배율로 어느 휴대폰인지 어림하고, 카드로 맞춘
 * 값이 있으면 그것을 써요. 아래 값은 제조사가 알리는 화면 대각선과 픽셀 수로 셈한 어림값이에요.
 *
 * - 아이폰: 같은 폭이면 거의 같은 값이에요. 다만 12 mini와 13 mini는 X, XS, 11 Pro와 폭이 같아서(375x812) 8%쯤 작게 나와요.
 * - 안드로이드: 폭이 같아도 기기마다 달라요. 그래서 화면에서 카드로 맞추기를 권해요.
 */
export const SCALE_KEY = browserStorageKey("scale");

/** 카드의 짧은 쪽, mm(ISO/IEC 7810 ID-1). */
export const CARD_MM = 53.98;
/** 맞출 수 있는 폭. 아래쪽은 27인치 FHD 모니터(3.2)까지 맞출 수 있는 값이에요. */
export const SCALE_RANGE = { min: 3, max: 7.4, step: 0.01 } as const;
/** 스타일의 처음 값과 같아요. 스크립트가 돌지 않으면 이 값이에요. */
export const BASE_SCALE = 6.04;

const RULES = {
  /** 배율 2인 아이폰: 인치마다 163 픽셀. */
  phone2: 6.42,
  phone3: 6.04,
  tablet: 5.2,
  /** 안드로이드의 화면 폭마다. */
  android: { 360: 5.5, 384: 5.35, 393: 5.8, 411: 6.1, 412: 6.1 } as Readonly<Record<number, number>>,
  other: 5.9,
};

/**
 * 화면을 그리기 전에 도는 글. 문서의 맨 앞에 넣어서, 그림이 한 번 나온 뒤에 크기가 달라지지 않게 해요.
 * 처음 값은 `data-scale`에, 지금 값은 `--mm`에 적어요.
 */
export const SCALE_SCRIPT = `(function(d,n,s){try{var r=${JSON.stringify(RULES)},u=n.userAgent,w=Math.min(s.width,s.height),v=${BASE_SCALE};
if(/iPhone|iPod/.test(u))v=window.devicePixelRatio<3?r.phone2:r.phone3;
else if(/iPad/.test(u)||(/Macintosh/.test(u)&&n.maxTouchPoints>1))v=r.tablet;
else if(/Android/.test(u))v=w>=600?r.tablet:r.android[w]||r.other;
d.dataset.scale=v;var c=null;try{c=parseFloat(localStorage.getItem(${JSON.stringify(SCALE_KEY)}))}catch(e){}
if(c>=${SCALE_RANGE.min}&&c<=${SCALE_RANGE.max})v=c;
d.style.setProperty("--mm",v+"px")}catch(e){}})(document.documentElement,navigator,screen)`;
