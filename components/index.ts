/**
 * 화면 공통 부품. 화면은 이 부품과 lib/copy/의 문구로 만들어요.
 * 데이터를 보여 주는 부품은 모두 출처(측정 주와 원본 주소)를 받아야 그려져요.
 */
export { ExternalLinkIcon } from "./ExternalLinkIcon";
export { FactSource, orderEvidence } from "./FactSource";
export { BottleIntro } from "./bottle/BottleIntro";
export { BottleShelf, type BottleShelfProps } from "./bottle/BottleShelf";
export { BottleStage } from "./bottle/BottleStage";
export { companyText, recordSummary, type BottleItem, type BottleRecords, type CompanyCount } from "./bottle/text";
export { MakerCheck, type MakerAnswer } from "./MakerCheck";
export { OfficialLookups } from "./OfficialLookups";
export { ActionLink, PageIntro, Panel, SampleNote, Section, SiteFooter, SiteHeader, Wall } from "./Layout";
export {
  BrandHeading,
  Confirmed,
  MakerName,
  NameForks,
  RecordDigest,
  RecordFacts,
  RecordRoute,
  RecordSource,
  RecordStep,
  type DigestLink,
  type NameLink,
} from "./Record";
export { RankedList, type RankedItem, type RankedListProps } from "./RankedList";
export { LoadingState, ScreenNotice, ScreenStatus, type ScreenNoticeProps, type ScreenStatusProps } from "./ScreenStatus";
export { SourceAttribution, assertExternalUrl, assertSourcePageUrl, type SourceProps } from "./SourceAttribution";
export { SourcedFigure, type SourcedFigureProps } from "./SourcedFigure";
export { THEME_COLOR } from "./tokens";
export { WeekChange, describeWeekChange, type ChangeDirection, type WeekChangeProps } from "./WeekChange";
export { WeekLabel } from "./WeekLabel";
export { recordKey, type WatchRecord } from "./watch/saved";
export { WatchButton } from "./watch/WatchButton";
export { WatchList, type Lookup, type WatchItem } from "./watch/WatchList";
