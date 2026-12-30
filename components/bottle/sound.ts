/**
 * 약통 소리. 책상을 미끄러지는 소리, 통이 서는 소리, 알약이 달그락거리는 소리를 계산으로 만들어요. 처음에
 * 저절로 움직일 때는 길게 달그락거리고, 통을 눌러 돌릴 때는 짧게 "따라락"만 나요.
 * 받아 오는 소리 파일은 없어요.
 *
 * 처음에는 켜져 있고, 끄면 이 기기에 적어 둬요. 브라우저는 화면을 한 번 누르기 전까지 소리를 막아서,
 * 처음 열 때의 움직임은 대개 소리 없이 지나가요. 막힌 소리를 나중에 몰아서 내지 않아요.
 */
import { browserStorageKey } from "@/lib/contracts";

const STORE_KEY = browserStorageKey("sound");
/** 전체 크기. 가장 큰 순간이 0.45를 넘지 않게 맞췄어요. */
const VOLUME = 2;
/**
 * 마지막 소리가 끝나고 이만큼 지나면 소리 장치를 쉬게 해서 배터리를 아껴요. 다시 깨우는 데 0.2~0.4초가 걸려서,
 * 통을 이어서 눌러 보는 동안에는 쉬지 않게 해요.
 */
const REST_MS = 30_000;
/** 처음에 통 하나가 도는 동안 부딪히는 알약 소리의 수. 여럿이 함께 돌면 나눠 가져요. */
const PILLS = 34;
/** 통을 눌렀을 때의 "따라락". [누른 뒤 나는 때(초), 크기]이고, 마지막을 가장 또렷하게 해서 끊어요. */
const PRESS = [
  [0, 0.14],
  [0.05, 0.09],
  [0.095, 0.11],
  [0.14, 0.09],
  [0.185, 0.12],
  [0.24, 0.17],
] as const;
/** 소리 장치가 이만큼 늦게 깨어나도 통은 아직 돌고 있어서, "따라락"을 처음부터 내요. */
const PRESS_LATE = 0.45;

/* ── 켜고 끄기 ── */

const watchers = new Set<() => void>();
let chosen: boolean | null = null;

export function soundOn(): boolean {
  if (chosen === null) {
    try {
      chosen = window.localStorage.getItem(STORE_KEY) !== "off";
    } catch {
      // 저장소를 막아 둔 브라우저. 이 탭에서만 기억해요.
      chosen = true;
    }
  }
  return chosen;
}

export function setSoundOn(next: boolean) {
  chosen = next;
  try {
    if (next) window.localStorage.removeItem(STORE_KEY);
    else window.localStorage.setItem(STORE_KEY, "off");
  } catch {
    // 적어 두지 못해도 이 탭에서는 고른 대로예요.
  }
  if (next) {
    prepareSound();
    wake();
    playPress(0);
  } else {
    hush();
  }
  for (const watcher of watchers) watcher();
}

export function watchSound(watcher: () => void) {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

/* ── 소리 만들기 ── */

/** 1초를 몇 개의 값으로 적는지. 기기마다 달라서 소리 장치를 열 때 맞춰요. */
let rate = 44_100;

const between = (low: number, high: number) => low + Math.random() * (high - low);
const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** 가장 큰 값을 1로 맞춰요. */
function level(wave: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const peak = wave.reduce((most, value) => Math.max(most, Math.abs(value)), 0) || 1;
  return wave.map((value) => value / peak);
}

/** `low`와 `high` 사이의 높이만 남긴 바람 소리. */
function hiss(seconds: number, low: number, high: number): Float32Array<ArrayBuffer> {
  const wave = new Float32Array(Math.round(seconds * rate));
  const soft = 1 - Math.exp((-2 * Math.PI * high) / rate);
  const slow = 1 - Math.exp((-2 * Math.PI * low) / rate);
  const state = [0, 0, 0, 0];
  for (let i = 0; i < wave.length; i += 1) {
    state[0] += soft * (between(-1, 1) - state[0]);
    state[1] += soft * (state[0] - state[1]);
    state[2] += slow * (state[1] - state[2]);
    state[3] += slow * (state[1] - state[2] - state[3]);
    wave[i] = state[1] - state[2] - state[3];
  }
  return level(wave);
}

/** 두드린 물건의 울림. 높이마다 [진동수, 잦아드는 시간, 크기]예요. */
function ring(seconds: number, attack: number, tones: ReadonlyArray<readonly [number, number, number]>): Float32Array<ArrayBuffer> {
  const wave = new Float32Array(Math.round(seconds * rate));
  for (const [pitch, decay, gain] of tones) {
    const phase = between(0, 2 * Math.PI);
    for (let i = 0; i < wave.length; i += 1) {
      const t = i / rate;
      wave[i] += gain * Math.sin(2 * Math.PI * pitch * t + phase) * Math.exp(-t / decay) * Math.min(1, t / attack);
    }
  }
  return level(wave);
}

/** 플라스틱 통이 나무에 닿는 소리. 휴대폰 스피커가 내지 못하는 낮은 음은 줄였어요. */
function tapWave() {
  const k = between(0.88, 1.12);
  const wave = ring(0.22, 0.0012, [
    [240 * k, 0.034, 0.7],
    [560 * k, 0.026, 1],
    [1180 * k, 0.016, 0.6],
    [2300 * k, 0.008, 0.25],
  ]);
  hiss(0.004, 400, 2600).forEach((value, i, { length }) => {
    wave[i] += value * 0.5 * (1 - i / length) * Math.min(1, i / 50);
  });
  return level(wave);
}

/** 알약 하나가 통 안에 부딪히는 소리. */
function pillWave() {
  const pitch = between(2300, 4600);
  return ring(0.07, 0.0004, [
    [pitch, between(0.004, 0.008), 1],
    [pitch * 1.47, 0.003, 0.5],
    [between(720, 1050), 0.018, 0.55],
  ]);
}

/** 통이 책상 위를 미끄러지는 소리. 통과 함께 느려져요. */
function slideWave() {
  return hiss(0.62, 260, 1300).map((value, i) => {
    const t = i / rate;
    return value * (1 - t / 0.76) ** 3 * Math.min(1, t / 0.03);
  });
}

/** 작은 방의 짧은 울림. */
function roomWave() {
  const wave = hiss(0.28, 250, 5000).map((value, i) => value * Math.exp(-i / rate / 0.055));
  const power = Math.sqrt(wave.reduce((sum, value) => sum + value ** 2, 0));
  return wave.map((value) => value / power);
}

/* ── 소리 내기 ── */

interface Studio {
  context: AudioContext;
  output: GainNode;
  taps: AudioBuffer[];
  pills: AudioBuffer[];
  slide: AudioBuffer;
}

/** 소리 하나. `at`은 시작하는 때(초), `pan`은 왼쪽 -1에서 오른쪽 1까지예요. */
interface Note {
  sound: "tap" | "pill" | "slide";
  at: number;
  gain: number;
  pan: number;
}

let studio: Studio | null = null;
let group: GainNode | null = null;
let rest: ReturnType<typeof setTimeout> | undefined;

/** 소리 장치를 열고 소리를 만들어 둬요. 통이 움직이기 전에 불러서, 움직이는 동안 화면이 멈추지 않게 해요. */
export function prepareSound() {
  if (studio || !soundOn() || typeof AudioContext === "undefined") return;
  try {
    // 듣고 있던 음악을 끊지 않고, 휴대폰을 무음으로 두면 소리가 나지 않게 해요. 사파리에만 있어요.
    const { audioSession } = navigator as Navigator & { audioSession?: { type: string } };
    if (audioSession) audioSession.type = "ambient";
    const context = new AudioContext();
    rate = context.sampleRate;
    // 자리를 나누는 부품이 없는 오래된 브라우저는 여기에서 멈춰 소리 없이 써요.
    context.createStereoPanner();
    const buffer = (wave: Float32Array<ArrayBuffer>) => {
      const made = context.createBuffer(1, wave.length, rate);
      made.copyToChannel(wave, 0);
      return made;
    };
    const output = context.createGain();
    output.gain.value = VOLUME;
    const room = context.createConvolver();
    room.normalize = false;
    room.buffer = buffer(roomWave().map((value) => value * 0.16));
    output.connect(context.destination);
    output.connect(room).connect(context.destination);
    studio = {
      context,
      output,
      taps: Array.from({ length: 4 }, () => buffer(tapWave())),
      pills: Array.from({ length: 10 }, () => buffer(pillWave())),
      slide: buffer(slideWave()),
    };
    // 브라우저는 손을 떼는 순간에 소리를 풀어 줘요. 이미 풀렸으면 손이 닿을 때 미리 깨워요.
    // 통을 누르는 처리보다 먼저 불리게 `capture`로 받아요.
    for (const type of ["pointerdown", "pointerup", "click"]) document.addEventListener(type, wake, { capture: true, passive: true });
    // 다른 앱에 다녀온 뒤 소리가 막힌 채로 남는 아이폰이 있어서, 화면을 떠날 때 미리 쉬게 해요.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") context.suspend().catch(() => {});
    });
    restAfter(0);
  } catch (error) {
    // 소리 장치를 열지 못한 기기. 소리 없이 그대로 써요.
    console.warn("Bottle sound is unavailable", error);
  }
}

function wake() {
  if (!studio || !soundOn() || studio.context.state === "running") return;
  studio.context.resume().catch(() => {});
  restAfter(0);
}

function restAfter(seconds: number) {
  clearTimeout(rest);
  rest = setTimeout(() => {
    if (studio?.context.state === "running") studio.context.suspend().catch(() => {});
  }, seconds * 1000 + REST_MS);
}

/** 나고 있던 소리를 짧게 줄여 멈춰요. */
function hush() {
  if (studio && group) group.gain.setTargetAtTime(0, studio.context.currentTime, 0.02);
  group = null;
}

/** 새 소리를 내요. `over`가 아니면 앞의 움직임에서 나던 소리는 줄여요. `slack`초까지 늦는 것은 늦지 않은 것으로 봐요. */
function play(compose: (at: number) => Note[], { over = false, slack = 0 } = {}) {
  if (!studio || !soundOn() || document.visibilityState === "hidden") return;
  const { context, output, taps, pills, slide } = studio;
  // 소리 장치가 `late`초 늦게 깨어나면 움직임의 남은 만큼만 소리를 내요. 움직임이 끝났으면 내지 않아요.
  const start = (late: number) => {
    const now = context.currentTime;
    const notes = compose(now - Math.max(0, late - slack)).filter(({ at }) => at >= now);
    if (notes.length === 0) return;
    if (!over) hush();
    const mix = group ?? context.createGain();
    if (mix !== group) mix.connect(output);
    group = mix;
    let end = now;
    for (const { sound, at, gain, pan } of notes) {
      const source = context.createBufferSource();
      source.buffer = sound === "slide" ? slide : pick(sound === "tap" ? taps : pills);
      const volume = context.createGain();
      volume.gain.value = gain;
      const side = context.createStereoPanner();
      side.pan.value = Math.max(-1, Math.min(1, pan));
      source.connect(volume).connect(side).connect(mix);
      source.start(at);
      end = Math.max(end, at + source.buffer.duration);
    }
    restAfter(end - now);
  };
  if (context.state === "running") {
    start(0);
    return;
  }
  const asked = performance.now();
  context.resume().then(() => {
    if (soundOn()) start((performance.now() - asked) / 1000);
  }, () => {});
}

const hit = (at: number, pan: number, gain: number): Note => ({ sound: "tap", at, pan, gain });

/** `seconds` 동안 가운데가 가장 크게 알약이 달그락거려요. */
function rattle(at: number, pan: number, seconds: number, count: number): Note[] {
  return Array.from({ length: count }, () => {
    const q = (Math.random() + Math.random()) / 2;
    const gain = 0.15 * between(0.25, 1) * Math.sin(Math.PI * q) ** 0.6;
    return { sound: "pill", at: at + q * seconds, pan: pan + between(-0.08, 0.08), gain };
  });
}

/** 움직이는 통 하나. `wait`는 늦게 출발하는 시간(초), `pan`은 화면의 자리예요. */
export interface Mover {
  wait: number;
  pan: number;
}

/** 화면을 열었을 때 통이 저절로 `seconds` 동안 돌아요. */
export function playTurn(movers: readonly Mover[], seconds: number) {
  if (movers.length === 0) return;
  const count = Math.round((PILLS * Math.min(2, movers.length)) / movers.length);
  play((at) =>
    movers.flatMap(({ wait, pan }) => {
      const from = at + wait;
      const last = [0.06, 0.12].map((after): Note => ({ sound: "pill", at: from + seconds + after, pan, gain: 0.06 }));
      return [...rattle(from, pan, seconds, count), hit(from + seconds, pan, 0.1), ...last];
    }),
  );
}

/** 통을 누르거나 밀어서 돌려요. 여러 통이 함께 돌아도 한 번만 "따라락" 나요. */
export function playPress(pan: number) {
  play(
    (at) =>
      PRESS.map(([after, gain]) => ({ sound: "pill", at: at + after + between(0, 0.008), pan, gain: gain * between(0.9, 1.1) })),
    { slack: PRESS_LATE },
  );
}

/** 알약 하나가 구르는 소리. 손가락으로 통을 미는 동안 조금 돌 때마다 불러요. */
export function playRoll() {
  play((at) => [{ sound: "pill", at, pan: between(-0.1, 0.1), gain: between(0.05, 0.12) }], { over: true });
}

/** 통이 책상 밖에서 들어와 `seconds` 동안 미끄러져 서요. `side`는 들어오는 쪽이에요. */
export function playEnter(movers: ReadonlyArray<Mover & { side: number }>, seconds: number) {
  play((at) =>
    movers.flatMap(({ wait, pan, side }) => [
      { sound: "slide", at: at + wait, pan: side * 0.5 + pan * 0.5, gain: 0.03 },
      hit(at + wait + seconds * 0.53, pan, 0.13 * between(0.8, 1.1)),
    ]),
  );
}
