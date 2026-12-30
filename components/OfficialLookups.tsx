import { BRAND_COPY, SOURCE_COPY } from "@/lib/copy";
import { ExternalLinkIcon } from "./ExternalLinkIcon";
import { assertExternalUrl } from "./SourceAttribution";

/**
 * 소비자가 직접 찾아보는 식약처 화면. 2026년 12월 24일에 열어 본 주소예요. 로그인 없이 열려요.
 * 검색한 결과로 바로 가는 주소는 쓰지 않아요. 새로 열면 빈 결과가 나와, 기록이 없는 것처럼 보이는 곳이 있어요.
 */
const LOOKUPS = [
  { key: "recalls", url: "https://www.foodsafetykorea.go.kr/portal/fooddanger/suspension.do?menu_no=4408&menu_grp=MENU_NEW02" },
  { key: "penalties", url: "https://www.foodsafetykorea.go.kr/portal/fooddanger/administMeasureList.do?menu_no=2714&menu_grp=MENU_NEW02" },
  { key: "imported", url: "https://impfood.mfds.go.kr/CFCFF01F01" },
] as const;

/** 화면 안에서 이 목록으로 내려오는 링크가 써요. 한 화면에 하나만 둬요. */
export const LOOKUPS_ID = "official-lookups";

/** `importedFirst`는 회사를 찾지 못했을 때 켜요. 국내 신고 자료에 없는 수입 제품일 때가 많아서예요. */
export function OfficialLookups({ importedFirst = false }: { importedFirst?: boolean }) {
  const lookups = importedFirst ? [...LOOKUPS].sort((a, b) => Number(b.key === "imported") - Number(a.key === "imported")) : LOOKUPS;
  return (
    <ul className="bl-lookups" id={LOOKUPS_ID}>
      {lookups.map(({ key, url }) => {
        assertExternalUrl(url);
        const { name, note } = BRAND_COPY.lookup[key];
        return (
          <li key={key}>
            <a className="bl-source__link" href={url} target="_blank" rel="noopener" data-external-link="">
              {name}
              <span className="bl-visually-hidden">{SOURCE_COPY.externalOpensInNewTab}</span>
              <ExternalLinkIcon />
            </a>
            <span>{note}</span>
          </li>
        );
      })}
    </ul>
  );
}
