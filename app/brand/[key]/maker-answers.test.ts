import { describe, expect, it } from "vitest";
import type { ShelfMaker } from "@/lib/contracts";
import { BRAND_COPY, CHECK_COPY } from "@/lib/copy";
import { sampleShelf } from "../../../tests/e2e/data/make-shelf";
import { makerAnswers } from "./maker-answers";

const shelf = sampleShelf();
const [maker] = shelf.entries.find(({ name }) => name === "오보록")!.makers;
const blank = { found: [], complete: true };
const make = (name: string, change: Partial<ShelfMaker> = {}): ShelfMaker => ({ ...maker, id: name, name, recalls: blank, penalties: blank, ...change });
const { digest } = BRAND_COPY;

describe("포장의 제조원과 맞춰 보기", () => {
  it("찾은 기록, 없음, 확인하지 못함, 확인하기 전을 다른 말로 적고, 기록이 있을 때만 그 자리로 보내요", () => {
    const unfinished = { found: [], complete: false };
    const answers = makerAnswers([
      make("가온", { recalls: maker.recalls }),
      make("나래"),
      make("다솜", { recalls: unfinished }),
      make("라온", { confirmed: null, recalls: unfinished, penalties: unfinished }),
    ]);
    expect(answers.map(({ lines }) => lines)).toEqual([
      [CHECK_COPY.found(digest.recalls(1)), CHECK_COPY.compare],
      [CHECK_COPY.none],
      [CHECK_COPY.unknown],
      [CHECK_COPY.waiting],
    ]);
    expect(answers.map(({ targets }) => targets.length)).toEqual([1, 0, 0, 0]);
  });

  it("띄어쓰기와 (주)만 다른 곳은 한 회사로 묶고, 찾아보지 않은 곳이 있으면 함께 적어요", () => {
    const waiting = { confirmed: null, recalls: { found: [], complete: false }, penalties: { found: [], complete: false } };
    const answers = makerAnswers([
      make("가온 헬스(주)", { recalls: maker.recalls }),
      make("㈜가온헬스", { recalls: maker.recalls }),
      make("가온헬스", waiting),
      make("가온"),
    ]);
    // 두 곳에 함께 이어진 회수는 한 번만 세요.
    expect(answers).toHaveLength(2);
    expect(answers[0]).toMatchObject({ name: "가온 헬스(주)", lines: [CHECK_COPY.foundAt(2, 2, digest.recalls(1)), CHECK_COPY.compare, CHECK_COPY.someWaiting(1)] });
    expect(makerAnswers([make("가온"), make("(주)가온", waiting)])[0].lines).toEqual([CHECK_COPY.none, CHECK_COPY.someWaiting(1)]);
  });

  it("끝까지 확인하지 못했으면 찾은 기록이 있어도 더 있을 수 있다고 적어요", () => {
    const [{ lines }] = makerAnswers([make("가온", { recalls: { ...maker.recalls, complete: false } })]);
    expect(lines).toContain(digest.unfinished);
    // 회수와 처분 가운데 하나만 덜 찾아봐도 없다고 하지 않아요.
    expect(makerAnswers([make("가온", { penalties: { found: [], complete: false } })])[0].lines).toEqual([CHECK_COPY.unknown]);
    expect(makerAnswers([make("가온"), make("가온 ", { recalls: { found: [], complete: false } })])[0].lines).toEqual([CHECK_COPY.unknown]);
  });

  it("이름이 같은 다른 업소의 기록을 한 회사의 기록처럼 적지 않고, 기록이 있는 곳마다 그 자리로 보내요", () => {
    const [{ name, lines, targets }] = makerAnswers([make("가온헬스(주)"), make("가온헬스", { recalls: maker.recalls })]);
    expect([name, lines[0], targets.length]).toEqual(["가온헬스(주)", CHECK_COPY.foundAt(2, 1, digest.recalls(1)), 1]);
    expect(targets[0]).toContain("가온헬스");
    expect(makerAnswers([make("가온", { recalls: maker.recalls }), make("(주)가온", { recalls: maker.recalls })])[0].targets).toHaveLength(2);
    const waiting = { confirmed: null, recalls: { found: [], complete: false }, penalties: { found: [], complete: false } };
    expect(makerAnswers([make("가온", { recalls: maker.recalls }), make("(주)가온", waiting)])[0].lines[0]).toBe(CHECK_COPY.foundOnly(2, digest.recalls(1)));
  });

  it("행정처분만 있는 회사도 그 기록으로 보내요", () => {
    const punished = shelf.entries.flatMap(({ makers }) => makers).find(({ recalls, penalties }) => recalls.found.length === 0 && penalties.found.length > 0)!;
    const [{ lines, targets }] = makerAnswers([punished]);
    expect(lines[0]).toBe(CHECK_COPY.found(digest.penalties(punished.penalties.found.length)));
    expect(targets).toHaveLength(1);
  });
});
