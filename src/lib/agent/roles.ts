/** The lead and the ten specialists. Names on the screen are the labels agA_*. */
export const SPECIALISTS = [
  "architect",
  "structural",
  "electrical",
  "mechanical",
  "interior",
  "products",
  "quantities",
  "cost",
  "cad",
  "quality",
] as const;
export type Specialist = (typeof SPECIALISTS)[number];
export type TaskStatus = "planned" | "running" | "done" | "blocked";

/** Work that rests on another discipline in the same round has to wait for it, whatever the lead says. */
const RESTS_ON: Record<Specialist, readonly Specialist[]> = {
  architect: [],
  structural: [],
  electrical: ["architect"],
  mechanical: ["architect"],
  interior: ["architect"],
  products: ["architect", "interior"],
  quantities: ["architect", "electrical", "mechanical", "interior"],
  cost: ["quantities", "products"],
  cad: ["architect", "electrical", "mechanical", "interior"],
  quality: SPECIALISTS.filter((x) => x !== "quality"),
};

export type NewTask = {
  key: string;
  agent: Specialist;
  title: string;
  brief: { instructions: string; revises: string | null };
  depends_on: string[];
};

/**
 * Turns the lead's list into a task graph: adds the dependencies that always hold and an independent quality check,
 * and refuses unknown keys and circles.
 */
export function planTasks(wanted: NewTask[], existing: { key: string; agent: string }[]) {
  const taken = new Set(existing.map((t) => t.key));
  const agents = wanted.map((t) => t.agent);
  if (new Set(agents).size !== agents.length)
    throw new Error("Give each specialist at most one task per round");
  for (const t of wanted) {
    if (taken.has(t.key)) throw new Error(`The key ${t.key} is already used`);
    taken.add(t.key);
    if (t.brief.revises) {
      const old = existing.find((x) => x.key === t.brief.revises);
      if (old?.agent !== t.agent)
        throw new Error(`${t.key}: revises must name an earlier task of the same specialist`);
    }
  }
  const tasks = wanted.map((t) => ({ ...t }));
  if (!agents.includes("quality")) {
    let n = existing.length + 1;
    while (taken.has(`quality-${n}`)) n++;
    tasks.push({
      key: `quality-${n}`,
      agent: "quality",
      title: "تدقيق مستقل",
      brief: { instructions: "Check the work of this round independently.", revises: null },
      depends_on: [],
    });
  }
  for (const t of tasks) {
    const strange = t.depends_on.filter((k) => !taken.has(k) && !tasks.some((x) => x.key === k));
    if (strange.length) throw new Error(`${t.key} depends on unknown tasks: ${strange.join(", ")}`);
    const always = tasks
      .filter((x) => x !== t && RESTS_ON[t.agent].includes(x.agent))
      .map((x) => x.key);
    t.depends_on = [...new Set([...t.depends_on, ...always])];
  }
  // Whatever can be started again and again until nothing is left has no circle.
  let open = tasks;
  while (open.length) {
    const next = open.filter((t) => t.depends_on.some((k) => open.some((x) => x.key === k)));
    if (next.length === open.length)
      throw new Error(`These tasks wait for each other: ${open.map((t) => t.key).join(", ")}`);
    open = next;
  }
  return tasks;
}
