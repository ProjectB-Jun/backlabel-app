/**
 * 약통을 그리는 3D 코드. 이 파일만 three를 불러요. 부품은 첫 글자가 뜬 뒤에 `import("./engine")`으로
 * 받아서, 첫 화면의 글이 3D 파일을 기다리지 않아요.
 *
 * 화면에 움직임이 있을 때만 그려요. 가만히 있는 동안에는 다시 그리지 않아 배터리를 쓰지 않아요.
 */
import {
  BackSide,
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  Color,
  CustomBlending,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  LatheGeometry,
  LineCurve,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NeutralToneMapping,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  SphereGeometry,
  SrcAlphaFactor,
  SRGBColorSpace,
  Texture,
  type Vector2,
  VSMShadowMap,
  WebGLRenderer,
  type WebGLRenderTarget,
  ZeroFactor,
} from "three";
import desk from "./desk.webp";
import { drawLabel, shelfScale, stageScale, type BottleFace } from "./label";
import { playEnter, playPress, playRoll, playTurn, type Mover } from "./sound";
import { BOTTLE_PALETTE, BOTTLE_SHAPES, DESK_COLOR, type BottleShape, type BottleShapeName } from "./looks";

/** 통 하나가 도는 시간과, 함께 도는 통이 차례로 늦게 출발하는 시간(ms). docs/design-rules.md 7절. */
const TURN_MS = 760;
const STAGGER_MS = 70;
/** 처음 열었을 때 통 하나가 책상 위를 미끄러져 제자리에 서는 시간과, 다음 통, 다음 줄이 늦게 출발하는 시간. */
const ENTER_MS = 760;
const ENTER_ROW_MS = 110;
/** 손가락으로 밀 때 알약 하나가 구르는 소리가 나는 각도(라디안). */
const ROLL_ANGLE = 0.22;
/** 손을 뗀 뒤 이보다 조금 돌아 서면 소리를 내지 않아요(라디안). */
const SETTLE_QUIET = 0.31;
/** 통이 들어오는 동안 넓은 화면의 선반 양 끝이 옅어지는 폭. 줄의 폭이 1이에요. */
const FADE_WIDTH = 0.12;
const FULL_TURN = Math.PI * 2;

/* ── 모양 ── */

/** 모서리에서 이만큼 떨어진 자리에 점을 하나 더 둬요. 모서리의 빛이 평평한 면까지 번지지 않게요. */
const EDGE = 0.012;

/**
 * 옆모습을 한 바퀴 돌려 모양을 만들어요. 느린 휴대폰에서도 금방 뜨도록, 굽은 곳만 `bend`개로 나누고
 * 곧은 곳은 양 끝에만 점을 둬요.
 */
function lathe(draw: (path: Path) => void, bend: number, segments: number): LatheGeometry {
  const path = new Path();
  draw(path);
  const points = path.curves.flatMap((curve): Vector2[] => {
    if (!(curve instanceof LineCurve)) return curve.getPoints(bend).slice(0, -1);
    const edge = EDGE / curve.getLength();
    return (edge < 1 / 3 ? [0, edge, 1 - edge] : [0]).map((at) => curve.getPoint(at));
  });
  return new LatheGeometry([...points, path.getPoint(1)], segments);
}

function bodyGeometry({ radius: r, height: h, neck, shoulder }: BottleShape) {
  return lathe(
    (p) => {
      p.moveTo(0, 0);
      p.lineTo(r - 0.07, 0);
      p.quadraticCurveTo(r, 0, r, 0.07);
      p.lineTo(r, h - shoulder);
      p.bezierCurveTo(r, h - shoulder * 0.35, neck + (r - neck) * 0.5, h - 0.01, neck, h);
      p.lineTo(neck, h + 0.1);
    },
    10,
    64,
  );
}

/** 뚜껑. 옆면에 손으로 잡는 세로 홈을 파요. */
function capGeometry({ capRadius: r, capHeight: h }: BottleShape) {
  const ribs = Math.round(r * 112);
  // 홈 하나를 열두 조각으로 그리면 큰 통에서도 골이 또렷해요. 홈이 적은 작은 뚜껑은 더 잘게 나눠요.
  const segments = ribs * Math.max(12, Math.ceil(320 / ribs));
  /** 홈을 파는 높이. */
  const grip = [0.028, h - 0.054] as const;
  const geometry = lathe(
    (p) => {
      p.moveTo(r - 0.02, 0);
      p.lineTo(r, 0.015);
      // 홈이 위아래 끝에서 바로 깊어지도록 홈의 양 끝에 점을 둘씩 둬요.
      for (const y of [grip[0], grip[0] + 0.008, grip[1] - 0.008, grip[1], h - 0.05]) p.lineTo(r, y);
      p.quadraticCurveTo(r, h, r - 0.05, h);
      p.lineTo(r - 0.09, h);
      p.quadraticCurveTo(r - 0.11, h - 0.012, r - 0.13, h - 0.012);
      p.lineTo(0, h - 0.012);
    },
    5,
    segments,
  );
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (Math.hypot(x, z) < r - 0.012 || y < grip[0] + 0.004 || y > grip[1] - 0.004) continue;
    const depth = 1 - 0.03 * (0.5 + 0.5 * Math.cos(Math.atan2(x, z) * ribs));
    position.setX(i, x * depth);
    position.setZ(i, z * depth);
  }
  geometry.computeVertexNormals();
  // 한 바퀴의 처음과 끝이 만나는 자리의 법선을 평균 내서 이음매를 없애요.
  const normal = geometry.attributes.normal;
  const points = position.count / (segments + 1);
  for (let j = 0; j < points; j += 1) {
    const end = segments * points + j;
    const sum = [normal.getX(j) + normal.getX(end), normal.getY(j) + normal.getY(end), normal.getZ(j) + normal.getZ(end)];
    const length = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    for (const at of [j, end]) normal.setXYZ(at, sum[0] / length, sum[1] / length, sum[2] / length);
  }
  return geometry;
}

function dropperGeometry() {
  return lathe(
    (p) => {
      p.moveTo(0.13, 0);
      p.lineTo(0.13, 0.03);
      p.quadraticCurveTo(0.085, 0.05, 0.085, 0.09);
      p.lineTo(0.082, 0.19);
      p.quadraticCurveTo(0.08, 0.275, 0, 0.28);
    },
    8,
    48,
  );
}

interface ShapeGeometry {
  body: BufferGeometry;
  cap: BufferGeometry;
  label: BufferGeometry;
  dropper: BufferGeometry | null;
}

function shapeGeometry(shape: BottleShape): ShapeGeometry {
  return {
    body: bodyGeometry(shape),
    cap: capGeometry(shape),
    label: new CylinderGeometry(shape.radius + 0.0025, shape.radius + 0.0025, shape.label[1] - shape.label[0], 128, 1, true),
    dropper: shape.dropper ? dropperGeometry() : null,
  };
}

/* ── 빛 ── */

/**
 * 통, 뚜껑, 라벨, 상판이 셰이더 하나를 함께 쓰도록, 그림이 없는 재질에도 흰 점을 그림으로 줘요. 셰이더를
 * 준비하는 일이 처음 그릴 때의 큰 몫이에요.
 */
function plastic(map: Texture, color: string, options: ConstructorParameters<typeof MeshPhysicalMaterial>[0] = {}) {
  return new MeshPhysicalMaterial({ map, color, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.6, ...options });
}

/** 사진 찍는 방처럼 넓은 조명판과 어두운 판을 둘러 세운 장면. 통의 윤기는 여기서 비쳐요. */
function studio(): Scene {
  const scene = new Scene();
  const panel = (
    size: readonly [number, number],
    at: readonly [number, number, number],
    brightness: number,
    color = "#ffffff",
  ) => {
    const material = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(brightness), side: DoubleSide });
    const mesh = new Mesh(new PlaneGeometry(...size), material);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  scene.add(
    new Mesh(
      new SphereGeometry(20, 32, 16),
      new MeshBasicMaterial({ color: new Color("#eff1f2").multiplyScalar(0.56), side: BackSide }),
    ),
  );
  panel([2.2, 12], [-6.6, 3, 7.4], 15);
  panel([0.7, 11], [6.4, 3, 7.6], 9);
  panel([12, 7], [0, 11, 2], 4);
  panel([3, 14], [9.5, 1, -1], 0.16);
  panel([3, 14], [-10, 1, -2], 0.2);
  panel([20, 8], [0, -11, 2], 0.8, "#e9e4da");
  return scene;
}

/** 통이 선반에 닿는 자리의 번진 그늘. */
function contactShadow(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2d canvas unavailable");
  const fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(48,53,59,.9)");
  fade.addColorStop(0.58, "rgba(48,53,59,.75)");
  fade.addColorStop(0.7, "rgba(48,53,59,.28)");
  fade.addColorStop(1, "rgba(48,53,59,0)");
  ctx.fillStyle = fade;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

function disposeScene(scene: Scene, keep: ReadonlySet<unknown> = new Set()) {
  scene.traverse((node) => {
    if (node instanceof DirectionalLight) node.shadow.dispose();
    if (!(node instanceof Mesh)) return;
    if (!keep.has(node.geometry)) node.geometry.dispose();
    for (const material of [node.material].flat()) {
      const map = (material as MeshBasicMaterial).map as Texture | null | undefined;
      if (map && !keep.has(map)) map.dispose();
      material.dispose();
    }
  });
}

let deskImage: HTMLImageElement | null = null;
let deskLoad: Promise<void> | null = null;

/**
 * 책상 그림을 먼저 받아 둬요. 그린 뒤에 받으면 통까지 모두 한 번 더 그려야 해서예요. 못 받아도 그냥
 * 끝나고, 그러면 단색 책상으로 그려요.
 */
export function loadDesk(): Promise<void> {
  deskLoad ??= (async () => {
    const image = new Image();
    image.src = desk.src;
    await image.decode();
    deskImage = image;
  })().catch(() => {
    deskLoad = null;
  });
  return deskLoad;
}

/** 한 가지 색으로 된 점 하나짜리 그림. */
function dotOf(color: string): HTMLCanvasElement {
  const dot = document.createElement("canvas");
  dot.width = dot.height = 1;
  const ctx = dot.getContext("2d");
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
  }
  return dot;
}

/** 책상 상판의 나뭇결. 아래 막대(.bl-bar)와 같은 그림이라 상판과 앞면이 한 책상처럼 이어져요. */
function deskWood(): Texture {
  const texture = new Texture(deskImage ?? dotOf(DESK_COLOR));
  texture.needsUpdate = true;
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8;
  // 상판은 눕혀 보여서 결이 세로로 눌려요. 앞면과 비슷한 굵기로 보이게 세로만 늘려요.
  texture.repeat.set(30 / 7.2, 0.3);
  return texture;
}

/* ── 그리는 도구 ── */

/**
 * 그리는 도구(WebGL 문맥)는 화면마다 새로 만들지 않고 하나를 돌려써요. 브라우저가 한 쪽에서
 * 쓸 수 있는 문맥 수를 묶어 두어서예요. 그래서 약통 화면은 한 쪽에 하나만 둬요.
 */
interface Kit {
  renderer: WebGLRenderer;
  environment: WebGLRenderTarget;
  contact: CanvasTexture;
  /** 책상 상판의 나뭇결. */
  wood: Texture;
  /** 그림이 없는 재질에 주는 흰 점. */
  white: Texture;
  shapes: Map<BottleShapeName, ShapeGeometry>;
}

let kit: Kit | null = null;

/** 통에 비치는 조명 지도 한 면의 크기. */
const LIGHT_MAP_SIZE = 128;

/**
 * 조명을 거칠기마다 미리 번지게 해 둔 지도를 만들어요. 처음 그릴 때 가장 오래 걸리던 일이에요.
 * three는 한 면을 256보다 작게 만들지 않는데, 우리 조명은 넓은 판 몇 장이라 128이어도 똑같이 보여서
 * 안쪽의 크기 값만 바꿔요. three가 바뀌어 이 값이 없어지면 256으로 만들어서, 느려질 뿐 그대로 그려져요.
 */
function lightMap(renderer: WebGLRenderer): WebGLRenderTarget {
  const generator = new PMREMGenerator(renderer);
  Object.assign(generator, {
    _setSize(this: { _cubeSize: number }) {
      this._cubeSize = LIGHT_MAP_SIZE;
    },
  });
  const room = studio();
  const target = generator.fromScene(room);
  generator.dispose();
  disposeScene(room);
  return target;
}

function openKit(): Kit {
  if (kit) return kit;
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = VSMShadowMap;
  renderer.domElement.setAttribute("aria-hidden", "true");
  kit = { renderer, environment: lightMap(renderer), contact: contactShadow(), wood: deskWood(), white: new CanvasTexture(dotOf("#ffffff")), shapes: new Map() };
  return kit;
}

function closeKit() {
  if (!kit) return;
  for (const shape of kit.shapes.values()) for (const geometry of Object.values(shape)) geometry?.dispose();
  kit.contact.dispose();
  kit.wood.dispose();
  kit.white.dispose();
  kit.environment.dispose();
  kit.renderer.dispose();
  kit.renderer.domElement.remove();
  kit = null;
}

/* ── 화면 하나 ── */

interface Row {
  scene: Scene;
  light: DirectionalLight;
  /** 양 끝에서 옅어지는 폭. 줄의 폭이 1이고, 0이면 옅어지지 않아요. */
  fade: { value: number };
}

/**
 * 그 줄의 그림을 양 끝에서 옅게 해요. 넓은 화면에서는 선반이 화면보다 좁아서, 들어오는 통이 선반 끝에서
 * 잘려 보이지 않게 해요.
 */
function fadeEnds(fade: { value: number }): Mesh {
  const material = new ShaderMaterial({
    uniforms: { fade },
    vertexShader: "varying float across; void main() { across = uv.x; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader:
      "uniform float fade; varying float across; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, fade > 0.0 ? smoothstep(0.0, fade, min(across, 1.0 - across)) : 1.0); }",
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // 이미 그린 색과 투명도에 이 투명도를 곱해요.
    blending: CustomBlending,
    blendSrc: ZeroFactor,
    blendDst: SrcAlphaFactor,
  });
  const ends = new Mesh(new PlaneGeometry(2, 2), material);
  ends.frustumCulled = false;
  ends.renderOrder = 1;
  return ends;
}

interface Bottle {
  face: BottleFace;
  root: Group;
  spin: Group;
  label: MeshPhysicalMaterial;
  angle: number;
  turning: { from: number; to: number; startsAt: number } | null;
  /** 제자리의 가로 위치. */
  home: number;
  /** 제자리로 미끄러져 들어오는 중. `from`은 출발할 때 제자리에서 벗어난 거리, `wait`는 첫 통보다 늦게 출발하는 시간이에요. */
  entering: { from: number; wait: number } | null;
}

export interface BottleViewOptions {
  /** 한 줄에 놓는 통 수. 큰 통 하나는 1. */
  columns: number;
  /** 큰 통 하나를 보는 화면이면 true. */
  big?: boolean;
  /** 라벨 글꼴. 화면의 글과 같은 것을 넘겨요. */
  font: string;
  /** true면 통이 책상 밖에서 미끄러져 들어와 제자리에 서요. */
  enter?: boolean;
  /** 브라우저가 그리는 도구를 거둬 갔을 때. 부품은 글자로 돌아가요. */
  onLost: () => void;
}

export class BottleView {
  private readonly kit: Kit;
  private readonly rows: Row[] = [];
  private readonly bottles = new Map<string, Bottle>();
  private readonly camera = new PerspectiveCamera(11, 1, 1, 60);
  private readonly big: boolean;
  private frame = 0;
  private stale = false;
  private labelScale = 0;
  /** 화면 폭에 들어오는 길이. */
  private span = 1;
  /** 첫 통이 들어오기 시작한 때. 첫 그림이 오래 걸려도 움직임이 잘리지 않게, 그린 다음부터 재요. */
  private enteredAt: number | null = null;
  /** 마지막 소리 뒤로 손가락으로 돌린 각도. */
  private rolled = 0;
  /** 마지막으로 맞춘 칸 크기와 화면 배율. */
  private fitted = "";
  private alive = true;
  private started = false;

  constructor(
    private readonly host: HTMLElement,
    faces: readonly BottleFace[],
    private readonly options: BottleViewOptions,
  ) {
    this.kit = openKit();
    this.big = options.big ?? false;
    for (let i = 0; i < faces.length; i += options.columns) {
      const row = this.stage();
      for (const face of faces.slice(i, i + options.columns)) {
        const bottle = this.bottle(face);
        this.bottles.set(face.id, bottle);
        row.scene.add(bottle.root);
      }
      this.rows.push(row);
    }
    host.append(this.canvas);
    this.canvas.addEventListener("webglcontextlost", this.lost);
  }

  /**
   * 처음 그려요. 셰이더를 준비하는 동안 화면이 멈추지 않게 기다렸다가 그려요. 준비하는 사이에 치워졌으면
   * 그리지 않아요.
   */
  async start(): Promise<void> {
    this.fit();
    for (const { scene } of this.rows) await this.kit.renderer.compileAsync(scene, this.camera);
    if (!this.alive) return;
    this.started = true;
    if (this.options.enter) this.enter();
    this.paint();
    if (this.options.enter) this.tick();
  }

  /** 통을 책상 밖에 둬요. 줄마다 번갈아 양옆에서 들어오고, 들어오는 쪽에서 먼 자리의 통부터 출발해요. */
  private enter() {
    const { columns } = this.options;
    // 휴대폰에서는 선반 끝이 화면 끝이라 옅게 할 곳이 없어요.
    if (this.host.clientWidth < document.documentElement.clientWidth) {
      for (const { scene, fade } of this.rows) {
        fade.value = FADE_WIDTH;
        scene.add(fadeEnds(fade));
      }
    }
    let index = 0;
    for (const bottle of this.bottles.values()) {
      const row = Math.floor(index / columns);
      const side = row % 2 === 0 ? 1 : -1;
      const column = index % columns;
      const order = side > 0 ? column : columns - 1 - column;
      bottle.entering = { from: side * this.span, wait: row * ENTER_ROW_MS + order * STAGGER_MS };
      this.place(bottle, bottle.entering.from);
      index += 1;
    }
  }

  /** 들어오는 통을 그때의 자리로 옮겨요. 아직 들어오는 통이 있으면 true예요. */
  private glide(now: number): boolean {
    let index = 0;
    let moving = false;
    for (const row of this.rows) row.fade.value = 0;
    for (const bottle of this.bottles.values()) {
      const row = this.rows[Math.floor(index / this.options.columns)];
      index += 1;
      if (!bottle.entering) continue;
      if (this.enteredAt === null) {
        this.enteredAt = now;
        this.soundEnter();
      }
      const p = MathUtils.clamp((now - this.enteredAt - bottle.entering.wait) / ENTER_MS, 0, 1);
      const off = bottle.entering.from * (1 - p) ** 4;
      this.place(bottle, off);
      row.fade.value = Math.max(row.fade.value, Math.min(FADE_WIDTH, (Math.abs(off) / this.span) * 0.7));
      // 통이 움직이는 줄의 그림자만 다시 계산해요.
      row.light.shadow.needsUpdate = true;
      this.stale = true;
      if (p >= 1) bottle.entering = null;
      else moving = true;
    }
    return moving;
  }

  private soundEnter() {
    const movers = [...this.bottles.values()].flatMap((bottle) =>
      bottle.entering ? [{ wait: bottle.entering.wait / 1000, pan: this.panOf(bottle), side: Math.sign(bottle.entering.from) }] : [],
    );
    playEnter(movers, ENTER_MS / 1000);
  }

  /** 소리가 나는 자리. 화면 끝의 통도 한쪽에서만 들리지 않게 줄여요. */
  private panOf(bottle: Bottle): number {
    return (bottle.home / this.span) * 1.4;
  }

  /** 통을 제자리에서 `off`만큼 벗어난 곳에 놓아요. 미끄러지는 동안에는 굴러오듯 한 바퀴 돌아요. */
  private place(bottle: Bottle, off: number) {
    const x = bottle.home + off;
    bottle.root.position.x = x;
    // 바깥쪽 통도 라벨 가운데가 보는 사람을 향하게 해요. 그냥 두면 글자가 옆으로 돌아가 잘려 보여요.
    bottle.root.rotation.y = -Math.atan2(x, this.camera.position.z);
    bottle.spin.rotation.y = bottle.angle + (off / this.span) * FULL_TURN;
  }

  private get canvas(): HTMLCanvasElement {
    return this.kit.renderer.domElement;
  }

  private readonly lost = () => {
    this.dispose();
    closeKit();
    this.options.onLost();
  };

  /** 선반 한 줄의 장면: 조명, 벽에 지는 그림자, 선반. */
  private stage(): Row {
    const scene = new Scene();
    scene.environment = this.kit.environment.texture;
    scene.environmentIntensity = 0.92;
    const light = new DirectionalLight("#fff6e8", 1.1);
    light.position.set(-2.4, 4.6, 4.2);
    light.castShadow = true;
    light.shadow.mapSize.set(512, 512);
    light.shadow.radius = 4.5;
    light.shadow.blurSamples = 10;
    light.shadow.bias = -0.0006;
    // 통은 제자리에서 돌아서 그림자가 바뀌지 않아요. 통의 자리가 바뀔 때만 새로 계산해요.
    light.shadow.autoUpdate = false;
    Object.assign(light.shadow.camera, { left: -3.4, right: 3.4, top: 3, bottom: -2, near: 0.5, far: 14 });
    const wall = new Mesh(new PlaneGeometry(30, 12), new ShadowMaterial({ color: "#434c57", opacity: 0.13 }));
    wall.position.z = -0.62;
    const shelf = new Mesh(new BoxGeometry(30, 0.08, 1.24), plastic(this.kit.wood, "#ffffff", { roughness: 0.55, clearcoat: 0.25 }));
    shelf.position.y = -0.04;
    const floor = new Mesh(new PlaneGeometry(30, 1.24), new ShadowMaterial({ color: "#434c57", opacity: 0.16 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.001;
    wall.receiveShadow = floor.receiveShadow = true;
    scene.add(light, wall, shelf, floor);
    return { scene, light, fade: { value: 0 } };
  }

  private bottle(face: BottleFace): Bottle {
    const shape: BottleShape = BOTTLE_SHAPES[face.look.shape];
    let geometry = this.kit.shapes.get(face.look.shape);
    if (!geometry) {
      geometry = shapeGeometry(shape);
      this.kit.shapes.set(face.look.shape, geometry);
    }
    const { white } = this.kit;
    const spin = new Group();
    const add = (part: BufferGeometry, material: MeshPhysicalMaterial, y: number) => {
      const mesh = new Mesh(part, material);
      mesh.position.y = y;
      mesh.castShadow = true;
      spin.add(mesh);
      return mesh;
    };
    const capAt = shape.height + 0.012;
    add(geometry.body, plastic(white, BOTTLE_PALETTE[face.look.body]), 0);
    add(geometry.cap, plastic(white, BOTTLE_PALETTE[face.look.cap], { roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.3 }), capAt);
    if (geometry.dropper) {
      add(geometry.dropper, plastic(white, BOTTLE_PALETTE.pearl, { roughness: 0.6, clearcoat: 0.15 }), capAt + shape.capHeight - 0.02);
    }
    const label = plastic(white, "#ffffff", { ior: 1.5, roughness: 0.55, clearcoat: 0.2, clearcoatRoughness: 0.12 });
    const wrap = add(geometry.label, label, (shape.label[0] + shape.label[1]) / 2);
    wrap.rotation.y = -Math.PI / 2;
    wrap.castShadow = false;
    const contact = new Mesh(
      new PlaneGeometry(shape.radius * 3.1, shape.radius * 3.1),
      new MeshBasicMaterial({ map: this.kit.contact, transparent: true, depthWrite: false, opacity: 0.62 }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.003;
    const root = new Group();
    root.add(spin, contact);
    return { face, root, spin, label, angle: 0, turning: null, home: 0, entering: null };
  }

  /** 라벨은 화면 크기를 안 뒤에 그려요. 글자가 13px보다 작아지지 않게 맞추려는 거예요. */
  private paintLabels(pxPerUnit: number) {
    if (Math.abs(pxPerUnit / (this.labelScale || Infinity) - 1) < 0.01) return;
    this.labelScale = pxPerUnit;
    for (const { face, label } of this.bottles.values()) {
      const texture = new CanvasTexture(drawLabel(face, pxPerUnit, this.options.font));
      texture.colorSpace = SRGBColorSpace;
      texture.anisotropy = 8;
      if (label.map !== this.kit.white) label.map?.dispose();
      label.map = texture;
      label.needsUpdate = true;
    }
  }

  /** 칸 크기가 바뀌었을 때 불러요. 크기를 바꾸면 그림이 지워져서 그 자리에서 바로 다시 그려요. */
  resize() {
    if (this.alive && this.fit() && this.started) this.paint();
  }

  /** 칸 크기에 맞춰 렌즈와 통 사이 간격을 다시 잡아요. 크기가 그대로면 아무것도 하지 않고 false예요. */
  private fit(): boolean {
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const size = `${width}x${height}@${ratio}`;
    if (width === 0 || height === 0 || size === this.fitted) return false;
    this.fitted = size;
    const { renderer } = this.kit;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height);
    const rowHeight = height / this.rows.length;
    const cell = width / this.options.columns;
    const pxPerUnit = this.big ? stageScale(rowHeight) : shelfScale(rowHeight, cell);
    const span = rowHeight / pxPerUnit;
    const { camera } = this;
    const distance = span / 2 / Math.tan(MathUtils.degToRad(camera.fov / 2));
    const tilt = MathUtils.degToRad(this.big ? 5 : 7);
    const center = span * (this.big ? 0.43 : 0.4);
    camera.aspect = width / rowHeight;
    camera.position.set(0, center + Math.sin(tilt) * distance, Math.cos(tilt) * distance);
    camera.lookAt(0, center, 0);
    camera.updateProjectionMatrix();
    this.span = width / pxPerUnit;
    let index = 0;
    for (const bottle of this.bottles.values()) {
      const column = index % this.options.columns;
      bottle.home = ((column - (this.options.columns - 1) / 2) * cell) / pxPerUnit;
      if (!bottle.entering) this.place(bottle, 0);
      index += 1;
    }
    for (const { light } of this.rows) light.shadow.needsUpdate = true;
    this.paintLabels(pxPerUnit);
    return true;
  }

  /** 다음 화면 갱신 때 한 번 그려요. 그 전에 여러 번 불러도 한 번만 그려요. */
  draw() {
    this.stale = true;
    this.tick();
  }

  private paint() {
    this.stale = false;
    const { renderer } = this.kit;
    const width = this.host.clientWidth;
    const height = this.host.clientHeight;
    const rowHeight = height / this.rows.length;
    renderer.setScissorTest(true);
    this.rows.forEach(({ scene }, i) => {
      const y = height - (i + 1) * rowHeight;
      renderer.setViewport(0, y, width, rowHeight);
      renderer.setScissor(0, y, width, rowHeight);
      renderer.render(scene, this.camera);
    });
  }

  angleOf(id: string): number {
    return this.bottles.get(id)?.angle ?? 0;
  }

  /** 손가락으로 민 만큼 돌려요. 조금 돌 때마다 알약 구르는 소리가 나요. */
  roll(id: string, turn: number) {
    this.setAngle(id, this.angleOf(id) + turn);
    this.rolled += Math.abs(turn);
    if (this.rolled >= ROLL_ANGLE) {
      this.rolled = 0;
      playRoll();
    }
    this.draw();
  }

  /** 움직임 없이 그 각도로 둬요. */
  setAngle(id: string, angle: number) {
    const bottle = this.bottles.get(id);
    if (!bottle) return;
    bottle.turning = null;
    bottle.angle = angle;
    bottle.spin.rotation.y = angle;
  }

  /**
   * 앞면이나 뒷면이 보이게 돌려요. 이미 그 면이면 두고, 늘 같은 방향으로 반 바퀴씩 돌아요.
   * `opening`은 화면을 열었을 때 저절로 도는 것이고, 소리만 달라요.
   */
  show(back: ReadonlySet<string>, animate: boolean, opening = false) {
    const now = performance.now();
    const movers: Mover[] = [];
    // 누른 통의 자리. 앞에 고른 통이 함께 되돌아가도 뒷면으로 도는 통에서 소리가 나요.
    let pressed: number | null = null;
    let changed = false;
    for (const [id, bottle] of this.bottles) {
      const target = bottle.turning?.to ?? bottle.angle;
      const wanted = back.has(id) ? Math.PI : 0;
      const offset = MathUtils.euclideanModulo(wanted - target, FULL_TURN);
      // 반올림 오차로 한 바퀴를 더 돌지 않게 해요.
      if (offset < 1e-3 || offset > FULL_TURN - 1e-3) continue;
      const to = target + offset;
      if (!animate) {
        this.setAngle(id, to);
        changed = true;
        continue;
      }
      bottle.turning = { from: bottle.angle, to, startsAt: now + STAGGER_MS * movers.length };
      const pan = this.panOf(bottle);
      movers.push({ wait: (STAGGER_MS * movers.length) / 1000, pan });
      if (pressed === null || back.has(id)) pressed = pan;
    }
    if (opening) playTurn(movers, TURN_MS / 1000);
    else if (pressed !== null) playPress(pressed);
    if (animate) this.tick();
    else if (changed) this.draw();
  }

  /** 손을 뗀 자리에서 가까운 면으로 마저 돌아요. 보이는 면이 뒷면이면 true를 돌려줘요. */
  settle(id: string, speed: number, animate: boolean): boolean {
    const bottle = this.bottles.get(id);
    if (!bottle) return false;
    const half = Math.round((bottle.angle + speed * 9) / Math.PI);
    if (animate) {
      bottle.turning = { from: bottle.angle, to: half * Math.PI, startsAt: performance.now() };
      if (Math.abs(half * Math.PI - bottle.angle) > SETTLE_QUIET) playPress(0);
      this.tick();
    } else {
      this.setAngle(id, half * Math.PI);
      this.draw();
    }
    return half % 2 !== 0;
  }

  private tick() {
    if (this.frame || !this.alive) return;
    const step = (now: number) => {
      this.frame = 0;
      let moving = this.glide(now);
      for (const bottle of this.bottles.values()) {
        const { turning } = bottle;
        if (!turning) continue;
        const p = MathUtils.clamp((now - turning.startsAt) / TURN_MS, 0, 1);
        this.stale ||= p > 0;
        const eased = p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
        // 들어오는 중에 눌러도 끊겨 보이지 않게, 구르던 만큼은 남겨 두고 돌아간 만큼만 더해요.
        const angle = turning.from + (turning.to - turning.from) * eased;
        bottle.spin.rotation.y += angle - bottle.angle;
        bottle.angle = angle;
        if (p >= 1) bottle.turning = null;
        else moving = true;
      }
      if (this.stale) this.paint();
      if (moving) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }

  dispose() {
    if (!this.alive) return;
    this.alive = false;
    cancelAnimationFrame(this.frame);
    this.canvas.removeEventListener("webglcontextlost", this.lost);
    const keep = new Set<unknown>([this.kit.contact, this.kit.wood, this.kit.white]);
    for (const shape of this.kit.shapes.values()) for (const geometry of Object.values(shape)) keep.add(geometry);
    for (const { scene } of this.rows) disposeScene(scene, keep);
    if (this.canvas.parentElement === this.host) this.canvas.remove();
  }
}
