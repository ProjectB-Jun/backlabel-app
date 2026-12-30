// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

/** 시작한 소리를 적어 두는 가짜 소리 장치. */
interface Started {
  at: number;
  seconds: number;
}
const started: Started[] = [];
let blocked = false;
let opened: FakeContext[] = [];

class FakeNode {
  gain = { value: 1, setTargetAtTime: vi.fn() };
  pan = { value: 0 };
  connect<T>(next: T): T {
    return next;
  }
}
class FakeContext {
  state = "suspended";
  sampleRate = 8000;
  currentTime = 10;
  destination = new FakeNode();
  private unlock: Array<() => void> = [];
  constructor() {
    opened.push(this);
  }
  createGain = () => new FakeNode();
  createStereoPanner = () => new FakeNode();
  createConvolver = () => new FakeNode();
  createBuffer = (_channels: number, length: number, rate: number) => {
    const data = new Float32Array(length);
    return { duration: length / rate, data, copyToChannel: (wave: Float32Array) => data.set(wave) };
  };
  createBufferSource = () => {
    const node = Object.assign(new FakeNode(), {
      buffer: null as null | { duration: number },
      start: (at: number) => started.push({ at, seconds: node.buffer!.duration }),
    });
    return node;
  };
  resume = () =>
    new Promise<void>((resolve) => {
      this.unlock.push(() => {
        this.state = "running";
        resolve();
      });
      if (!blocked) this.release();
    });
  release() {
    for (const open of this.unlock.splice(0)) open();
  }
  suspend = () => {
    this.state = "suspended";
    return Promise.resolve();
  };
}

const load = async () => {
  vi.resetModules();
  return import("./sound");
};
const one = [{ wait: 0, pan: 0 }];
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  started.length = 0;
  opened = [];
  blocked = false;
  localStorage.clear();
  vi.stubGlobal("AudioContext", FakeContext);
});

describe("약통 소리", () => {
  it("처음에는 켜져 있고, 통이 저절로 도는 동안 소리가 나고 1초 안에 끝나요", async () => {
    const sound = await load();
    expect(sound.soundOn()).toBe(true);
    sound.prepareSound();
    sound.playTurn(one, 0.76);
    await settle();
    expect(started.length).toBeGreaterThan(20);
    expect(Math.min(...started.map(({ at }) => at))).toBeGreaterThanOrEqual(10);
    expect(Math.max(...started.map(({ at }) => at))).toBeLessThan(11);
  });

  it("여러 통이 함께 돌아도 소리가 끝없이 늘지 않아요", async () => {
    const sound = await load();
    sound.prepareSound();
    sound.playTurn(Array.from({ length: 9 }, (_, i) => ({ wait: i * 0.07, pan: 0 })), 0.76);
    await settle();
    expect(started.length).toBeLessThan(110);
  });

  it("통을 누르면 짧게 여섯 번만 나고, 장치가 조금 늦게 깨어나도 다 나요. 통이 선 뒤에는 내지 않아요", async () => {
    const sound = await load();
    sound.prepareSound();
    sound.playPress(0);
    await settle();
    expect(started).toHaveLength(6);
    expect(Math.max(...started.map(({ at }) => at))).toBeLessThan(10.3);

    for (const [late, count] of [
      [400, 6],
      [1200, 0],
    ]) {
      started.length = 0;
      blocked = true;
      const again = await load();
      again.prepareSound();
      again.playPress(0);
      const now = performance.now();
      const clock = vi.spyOn(performance, "now").mockReturnValue(now + late);
      opened.at(-1)!.release();
      await settle();
      clock.mockRestore();
      expect(started).toHaveLength(count);
    }
  });

  it("브라우저가 막은 소리는 나중에 풀려도 내지 않아요", async () => {
    const sound = await load();
    blocked = true;
    sound.prepareSound();
    sound.playEnter([{ wait: 0, pan: 0, side: 1 }], 0.76);
    const now = performance.now();
    const clock = vi.spyOn(performance, "now").mockReturnValue(now + 3000);
    opened[0].release();
    await settle();
    clock.mockRestore();
    expect(started).toHaveLength(0);

    // 풀린 다음의 움직임에는 소리가 나요.
    sound.playTurn(one, 0.76);
    expect(started.length).toBeGreaterThan(20);
  });

  it("소리 장치가 늦게 깨어나면 움직임의 남은 만큼만 소리가 나요", async () => {
    const sound = await load();
    blocked = true;
    sound.prepareSound();
    sound.playTurn(one, 0.76);
    const now = performance.now();
    const clock = vi.spyOn(performance, "now").mockReturnValue(now + 380);
    opened[0].release();
    await settle();
    clock.mockRestore();
    expect(started.length).toBeGreaterThan(5);
    expect(started.length).toBeLessThan(37);
    expect(Math.min(...started.map(({ at }) => at))).toBeGreaterThanOrEqual(10);
    expect(Math.max(...started.map(({ at }) => at))).toBeLessThan(10.6);
  });

  it("끄면 소리가 나지 않고, 다시 열어도 꺼져 있어요. 켜면 짧게 들려줘요", async () => {
    const sound = await load();
    const watcher = vi.fn();
    sound.watchSound(watcher);
    sound.setSoundOn(false);
    sound.prepareSound();
    sound.playTurn(one, 0.76);
    await settle();
    expect([started.length, opened.length, watcher.mock.calls.length]).toEqual([0, 0, 1]);

    const again = await load();
    expect(again.soundOn()).toBe(false);
    again.setSoundOn(true);
    await settle();
    expect(started.length).toBeGreaterThan(3);
    expect((await load()).soundOn()).toBe(true);
  });

  it("소리 장치나 저장소를 쓸 수 없어도 멈추지 않아요", async () => {
    vi.stubGlobal("AudioContext", undefined);
    const sound = await load();
    const blockedStore = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(sound.soundOn()).toBe(true);
    blockedStore.mockRestore();
    sound.prepareSound();
    expect(() => sound.playTurn(one, 0.76)).not.toThrow();

    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal(
      "AudioContext",
      class {
        constructor() {
          throw new Error("no audio");
        }
      },
    );
    sound.prepareSound();
    expect(() => sound.playTurn(one, 0.76)).not.toThrow();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
