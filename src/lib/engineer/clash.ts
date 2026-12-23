import {
  checkPlan,
  itemCorners,
  openingsOn,
  openingSegment,
  overlap,
  type Item,
  type Plan,
  type XY,
} from "./plan";

/**
 * Conflicts between disciplines on one plan: things that are each correct but cannot stand together.
 * Geometry only. It does not judge codes or clearances an engineer has to state.
 */
export type Clash = {
  code: "door_blocked" | "window_covered" | "point_behind_item";
  /** Which part of the plan the two sides belong to. */
  between: [string, string];
  room: string;
  names: string[];
};

/** The rectangle in front of a wall piece, reaching into the room. */
function zone([p, q]: [XY, XY], depth: number, inward: 1 | -1): XY[] {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const nx = (-(q[1] - p[1]) / len) * depth * inward;
  const ny = ((q[0] - p[0]) / len) * depth * inward;
  return [p, q, [q[0] + nx, q[1] + ny], [p[0] + nx, p[1] + ny]];
}

export function clashes(plan: Plan): Clash[] {
  const out: Clash[] = [];
  const items = plan.items ?? [];
  for (const room of plan.rooms) {
    for (const { opening: o } of openingsOn(plan, room)) {
      const owner = plan.rooms.find((r) => r.id === o.room)!;
      const wall = openingSegment(owner, o);
      const hits = (depth: number, t: Item) =>
        ([1, -1] as const).some((side) => {
          const z = zone(wall, depth, side);
          return overlap(z, itemCorners(t, 0.01)) && overlap(z, room.pts);
        });
      for (const t of items) {
        if (!overlap(itemCorners(t, 0.01), room.pts)) continue;
        // A leaf needs its own width in front of it. The swing side is not known, so both sides stay free.
        if (
          o.kind !== "window" &&
          t.z < (o.height ?? 2) &&
          t.kind !== "curtain" &&
          hits(o.width, t)
        )
          out.push({
            code: "door_blocked",
            between: ["architect", "interior"],
            room: room.name,
            names: [t.name],
          });
        if (
          o.kind === "window" &&
          o.sill !== null &&
          t.h !== null &&
          t.kind !== "curtain" &&
          t.z + t.h > o.sill + 0.01 &&
          hits(0.3, t)
        )
          out.push({
            code: "window_covered",
            between: ["architect", "interior"],
            room: room.name,
            names: [t.name],
          });
      }
    }
    for (const p of plan.points) {
      // Only points people reach for. A drain or a lamp belongs behind or above a unit.
      if (!["socket", "switch", "data", "panel", "thermostat"].includes(p.kind) || p.z === null)
        continue;
      const spot: XY[] = [
        [p.x - 0.05, p.y - 0.05],
        [p.x + 0.05, p.y - 0.05],
        [p.x + 0.05, p.y + 0.05],
        [p.x - 0.05, p.y + 0.05],
      ];
      if (!overlap(spot, room.pts)) continue;
      const cover = items.find(
        (t) => t.h !== null && p.z! >= t.z && p.z! <= t.z + t.h && overlap(spot, itemCorners(t)),
      );
      if (cover)
        out.push({
          code: "point_behind_item",
          between: ["electrical", "interior"],
          room: room.name,
          names: [p.kind, cover.name],
        });
    }
  }
  return out.filter((c, i) => out.findIndex((x) => JSON.stringify(x) === JSON.stringify(c)) === i);
}

/** Everything the geometry can show to be wrong or missing. */
export const modelReport = (plan: Plan) => ({
  issues: checkPlan(plan).map((x) => ({ code: x.code, blocking: x.blocking, names: x.names })),
  clashes: clashes(plan),
});
