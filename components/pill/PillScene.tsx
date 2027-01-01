import { TRAY_COPY } from "@/lib/copy";
import { COIN_COLORS, coinSprite } from "@/lib/pill";
import { DragSpot } from "./DragSpot";
import { MineOver } from "./PillFit";
import { PillArt, PixelArt } from "./PixelArt";
import { Spot, Tray } from "./Tray";
import type { TrayPill } from "./types";

/** 동전은 27칸이라, 쟁반은 그보다 두 칸 높아요. */
const LEAST = 29;
/** 하루에 여러 알이어도 쟁반에는 이만큼만 놓아요. 몇 알인지는 아래에 적어요. */
const MOST = 3;

/**
 * 알 하나의 쟁반. 왼쪽에 하루에 먹는 만큼, 오른쪽에 500원 동전을 놓아요. 지금 드시는 알을 맞췄으면 첫 알에 그 점선을 겹쳐요.
 * 좁은 휴대폰에서 큰 알은 동전에 조금 걸쳐요.
 */
export function PillScene({ pill }: { pill: TrayPill }) {
  const copy = TRAY_COPY.pill;
  const lines = Math.max(4, Math.round(pill.width));
  const count = Math.min(pill.perDay, MOST);
  const block = count * (lines + 2) - 2;
  const height = Math.max(LEAST, block + 4);
  const top = Math.round((height - block) / 2);
  return (
    <Tray height={height} label={copy.scene(pill.name, count, copy.coin)}>
      <Spot r={1} y={Math.round((height - 27) / 2)}>
        <PixelArt sprite={coinSprite()} colors={COIN_COLORS} />
      </Spot>
      {Array.from({ length: count }, (_, at) => (
        <Spot key={at} drop at={at} x={1} y={top + at * (lines + 2)}>
          <DragSpot>{at === 0 ? <MineOver><PillArt pill={pill} /></MineOver> : <PillArt pill={pill} />}</DragSpot>
        </Spot>
      ))}
    </Tray>
  );
}
