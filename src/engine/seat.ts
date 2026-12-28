/**
 * 💺 Where the rider's head belongs, in rig space. The rig is placed so this point sits on the machine, which means any
 * error here shows up as the rider hanging beside their own cycle. A headset moves its own origin (recentring, a new
 * boundary, tracking lost and found) and people shift in their chairs, so the seat has to follow both.
 */
export interface HeadPose { readonly x: number; readonly y: number; readonly z: number; /** facing, radians left of the space's forward */ readonly yaw: number }
/** What a seat was measured under: `origin` counts moves of the headset's own origin, `stage` everything that only shifts the body (mounting, a closed dialog). */
export interface SeatMark { readonly origin: number; readonly stage: number }
export interface SeatState extends HeadPose { readonly mark: SeatMark; /** seconds spent out of the seat */ readonly strain: number; readonly easing: boolean }

export const SEAT = {
  /** Leaning this far (metres) is the player looking around. */ lean: 0.24, height: 0.2,
  /** ...unless they stay there this long: then the seat has moved. Longer than anyone leans into a corner. */ dwell: 3,
  /** The seat slides over at this speed, and stops within `rest`. Any faster and the cockpit is seen to move, which turns stomachs. */ speed: 0.08, rest: 0.03,
  /** No one leans this far: the origin moved. */ jump: 0.9,
  /** Facing within this of forward is a glance, not a turned chair. */ glance: 0.35,
} as const;

const facing = (yaw: number) => (Math.abs(yaw) > SEAT.glance ? yaw : 0);
const sit = (p: HeadPose, yaw: number, mark: SeatMark): SeatState => ({ x: p.x, y: p.y, z: p.z, yaw, mark, strain: 0, easing: false });

/** 🔁 Next seat from the last one. A frame without tracking (`head` null) changes nothing. */
export function stepSeat(prev: SeatState | null, head: HeadPose | null, mark: SeatMark, dt: number): SeatState | null {
  if (!head) return prev;
  if (!prev) return sit(head, facing(head.yaw), mark);
  const dx = head.x - prev.x, dy = head.y - prev.y, dz = head.z - prev.z, flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy);
  // 🧭 only a new origin can change which way is forward: a rider looking aside as they mount must not turn the machine
  if (prev.mark.origin !== mark.origin) return sit(head, facing(head.yaw), mark);
  if (prev.mark.stage !== mark.stage || d > SEAT.jump) return sit(head, prev.yaw, mark);
  const out = flat > SEAT.lean || Math.abs(dy) > SEAT.height, strain = out ? prev.strain + dt : 0;
  const easing = d > SEAT.rest && (prev.easing || strain >= SEAT.dwell);
  if (!easing) return strain === prev.strain && !prev.easing ? prev : { ...prev, strain, easing };
  const k = Math.min(1, SEAT.speed * dt / d);
  return { ...prev, x: prev.x + dx * k, y: prev.y + dy * k, z: prev.z + dz * k, strain, easing };
}
