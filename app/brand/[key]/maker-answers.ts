import type { MakerAnswer } from "@/components";
import type { ShelfMaker } from "@/lib/contracts";
import { BRAND_COPY, CHECK_COPY } from "@/lib/copy";
import { nameKey, onceEach } from "../../shelf-view";
import { firstRecordId } from "./MakerSteps";

/** 포장에는 띄어쓰기나 "(주)"가 다르게 적히기도 해서, 그것만 다른 곳은 한 줄로 묶어요. */
const labelKey = ({ name }: ShelfMaker) => nameKey(name);

/**
 * 이름이 같은 곳들에서 찾은 기록을 한 답으로 줄여요. 확인하지 않은 것을 없다고 적지 않고, 찾아본 곳이 여럿이면
 * 몇 곳의 기록인지 적어요.
 */
function answer(group: readonly ShelfMaker[]): Omit<MakerAnswer, "name"> {
  const { digest } = BRAND_COPY;
  const checked = group.filter((maker) => maker.confirmed);
  if (checked.length === 0) return { lines: [CHECK_COPY.waiting], targets: [] };
  const waiting = group.length - checked.length;
  const rest = waiting > 0 ? [CHECK_COPY.someWaiting(waiting)] : [];
  const complete = checked.every(({ recalls, penalties }) => recalls.complete && penalties.complete);
  const count = (kind: "recalls" | "penalties") =>
    onceEach(checked.flatMap((maker) => maker[kind].found.map(({ evidence }) => evidence.recordId)), (id) => id).length;
  const [recalls, penalties] = [count("recalls"), count("penalties")];
  if (recalls + penalties === 0) return { lines: [complete ? CHECK_COPY.none : CHECK_COPY.unknown, ...rest], targets: [] };
  const records = [...(recalls > 0 ? [digest.recalls(recalls)] : []), ...(penalties > 0 ? [digest.penalties(penalties)] : [])].join(", ");
  const targets = checked.flatMap((maker) => firstRecordId(maker) ?? []);
  const found = () => {
    if (checked.length > 1) return CHECK_COPY.foundAt(checked.length, targets.length, records);
    return waiting > 0 ? CHECK_COPY.foundOnly(group.length, records) : CHECK_COPY.found(records);
  };
  return {
    lines: [
      found(),
      CHECK_COPY.compare,
      ...(complete ? [] : [digest.unfinished]),
      ...rest,
    ],
    targets,
  };
}

/** 포장의 제조원 칸과 맞춰 볼 회사 목록. `makers`는 확인한 곳이 먼저예요. */
export function makerAnswers(makers: readonly ShelfMaker[]): MakerAnswer[] {
  return onceEach(makers, labelKey).map((first) => ({
    name: first.name,
    ...answer(makers.filter((maker) => labelKey(maker) === labelKey(first))),
  }));
}
