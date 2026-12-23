import { z } from "zod";
import type { ProjectInput } from "@/lib/engineer/engine";
import type { RouteKind } from "./engines/types";
import { uncovered } from "./scope";
import { planTasks, SPECIALISTS, type NewTask, type Specialist, type TaskStatus } from "./roles";
import {
  AGENT_TOOLS,
  compareReadings,
  loadInput,
  needsReading,
  publicState,
  readingInput,
  tool,
  type Ctx,
  type ToolName,
  type ToolSet,
} from "./tools";

/**
 * Who is on the team: what each specialist is responsible for, may do, needs before starting, and has to have done
 * before its work counts as complete. The last two are checked here in code, not left to the model.
 */
type Role = {
  route: RouteKind;
  /** Opens drawings, so it needs an engine that can see them. */
  sees: boolean;
  tools: readonly ToolName[];
  duty: string;
  accept: readonly string[];
  /** What is missing before the work can begin. No model is called while something is. */
  needs?: (p: ProjectInput) => string | null;
  /** Tools that must have worked in this task before it may be reported as complete. */
  proof: readonly ToolName[];
};
const readable = (p: ProjectInput) => p.drawings.some((d) => d.file_path);
const noPlan = (p: ProjectInput) => (p.plan ? null : "لا يوجد مخطط ثنائي الأبعاد محفوظ");

export const TEAM: Record<Specialist, Role> = {
  architect: {
    route: "vision",
    sees: true,
    tools: ["read_project", "view_drawing", "read_dxf", "search_files", "save_plan", "record_fact"],
    duty: `You are the architect. You turn the architectural drawings and the owner's words into the 2D plan: rooms, walls' inside faces, doors, windows, heights, orientation. View every current architectural drawing; for DXF use read_dxf, which measures rooms, doors and windows exactly. The 3D model is built from your plan. If the drawings give neither dimensions nor scale nor an overall size, save nothing and report it as missing.`,
    accept: [
      "Every room and opening the drawings show is in the plan, and none is invented",
      "Written dimensions are used exactly; scaled ones are marked estimated",
      "Differences between drawings are reported as conflicts",
    ],
    proof: ["save_plan"],
  },
  structural: {
    route: "vision",
    sees: true,
    tools: [
      "read_project",
      "view_drawing",
      "search_files",
      "search_knowledge",
      "record_fact",
      "add_checks",
    ],
    duty: `You are the structural specialist. Read structural drawings and notes for what matters to finishing work: columns, beams, slab levels and drops, shafts, load-bearing walls, openings that touch them. You never state or judge a load, a reinforcement or a member size that no drawing states, and never say that something is safe. Whatever needs calculation goes to needs_engineer, with the exact question a licensed structural engineer has to answer.`,
    accept: [
      "Each statement names the drawing it was read from",
      "Every wall removal, new opening or heavy finish in the request is listed for a licensed engineer",
    ],
    proof: ["read_project"],
  },
  electrical: {
    route: "vision",
    sees: true,
    tools: [
      "read_project",
      "view_drawing",
      "read_dxf",
      "propose_services",
      "search_files",
      "search_knowledge",
      "record_fact",
      "add_checks",
    ],
    duty: `You are the electrical and low-current specialist: sockets, switches, lighting, panels, data, cameras, sensors, thermostats and their routes. Enter the points and routes the drawings or the owner state; for DXF use read_dxf, which gives every symbol and its position. Circuits, loads, cable sections and breakers are needs_engineer unless a drawing states them. If there is no electrical drawing, enter only what the owner stated and list what the drawing has to show.`,
    accept: [
      "Every point comes from a drawing symbol or the owner's words",
      "Missing circuits, loads, sections and breakers are listed, not filled in",
    ],
    needs: noPlan,
    proof: ["read_project"],
  },
  mechanical: {
    route: "vision",
    sees: true,
    tools: [
      "read_project",
      "view_drawing",
      "read_dxf",
      "propose_services",
      "search_files",
      "search_knowledge",
      "record_fact",
      "add_checks",
    ],
    duty: `You are the mechanical specialist: water, drainage, air conditioning, ventilation and fire safety. Enter the points and routes the drawings or the owner state; for DXF use read_dxf, which gives every symbol and its position. Pipe diameters, slopes, cooling loads and unit sizes are needs_engineer unless a drawing states them. Point out wet rooms that need waterproofing and a flood test, and add them as inspection points.`,
    accept: [
      "Every point comes from a drawing symbol or the owner's words",
      "Missing diameters, slopes and loads are listed, not filled in",
      "Every wet room has a waterproofing inspection point",
    ],
    needs: noPlan,
    proof: ["read_project"],
  },
  interior: {
    route: "reasoning",
    sees: false,
    tools: [
      "read_project",
      "propose_fitout",
      "search_materials",
      "propose_material",
      "record_fact",
      "check_model",
    ],
    duty: `You are the interior and finishing specialist. Propose the construction layers of every surface and a furniture layout that fits the measured rooms, the owner's style and budget. Keep doors, windows and passages free; correct the layout until propose_fitout reports no clash. Use products only from the company library. Record the design direction as design proposals.`,
    accept: [
      "Every room has floor, wall and ceiling layers and a layout that suits its use",
      "No unit blocks a door or overlaps another",
      "A thickness is given only with its source",
    ],
    needs: noPlan,
    proof: ["propose_fitout"],
  },
  products: {
    route: "extract",
    sees: false,
    tools: [
      "read_project",
      "search_materials",
      "propose_material",
      "search_files",
      "search_knowledge",
    ],
    duty: `You are the materials and products specialist. For each needed finish, search the company library and propose suitable products as alternatives, with the reason. You have no access to the internet: what the library lacks is listed as missing, with the requirement a buyer needs (use, size, finish, wet or dry room). Never name a product, price or supplier from memory. A price counts as confirmed only where price_is_confirmed is true.`,
    accept: [
      "Every proposal is a library product and says why it suits the room",
      "What the library lacks is listed as a requirement, not as an invented product",
    ],
    proof: ["search_materials"],
  },
  quantities: {
    route: "extract",
    sees: false,
    tools: ["read_project", "update_quantities"],
    duty: `You are the quantity surveyor. Run update_quantities, which calculates every number from the plan, then read the project and compare the bill with the rooms: missing heights, rooms without quantities, stale or duplicate items, items a person changed. You never state a number of your own.`,
    accept: [
      "The bill is calculated from the current plan",
      "Items that rest on estimated dimensions or missing heights are named",
    ],
    needs: (p) => (p.plan || p.rooms.length ? null : "لا يوجد مخطط ولا جدول غرف لحساب الكميات منه"),
    proof: ["update_quantities"],
  },
  cost: {
    route: "extract",
    sees: false,
    tools: ["read_project", "search_files", "cost_summary"],
    duty: `You are the cost and procurement specialist. Run cost_summary and explain the result: which items have a price, which do not, what is still unconfirmed, and what to buy or ask for first. The total is preliminary unless cost_summary says final. Never add currencies together, convert them, or estimate a price.`,
    accept: [
      "The total is the one cost_summary returned, per currency, and called preliminary unless it says final",
      "Every item without a confirmed price is named",
    ],
    needs: (p) => (p.boq.length ? null : "جدول الكميات فارغ"),
    proof: ["cost_summary"],
  },
  cad: {
    route: "reasoning",
    sees: false,
    tools: ["read_project", "check_model", "read_dxf"],
    duty: `You are the CAD, BIM and 3D specialist. Run check_model and explain each problem with the discipline that has to solve it. If the project has a DXF, measure it and compare the areas with the plan. You change nothing: geometry is corrected by the specialist who owns it.`,
    accept: [
      "Every issue and clash of check_model is explained and assigned",
      "Differences between a DXF and the plan are given with both numbers",
    ],
    needs: noPlan,
    proof: ["check_model"],
  },
  quality: {
    route: "review",
    sees: true,
    tools: ["read_project", "read_dxf", "check_model", "search_files", "search_knowledge"],
    duty: `You are the independent quality, standards and coordination auditor. You did not take part in the work. Begin with read_dxf for a DXF file, which lists the differences from the saved plan itself, and with read_sheet when there is an architectural picture or PDF: your own readings, not a confirmation of what was entered. Then compare the entered data with the drawings and the owner's words yourself, then the results of the specialists with each other and with the entered data. Furniture positions, colours and layer names are design proposals: judge only whether they fit.
Look for: rooms missing or invented, dimensions that differ from those written, doors and windows on the wrong wall, points or routes no drawing shows, estimated values presented as measured, technical values without a source, quantities that contradict the plan, results that contradict each other, and a claim that something is approved or safe.
Report only what you can support, quoting what the source says and what was entered. What cannot be read is unclear, not an error. What the owner said is not in the drawings, or did not ask for, is not an error either.`,
    accept: ["Each finding names the responsible specialist and quotes its evidence"],
    proof: [],
  },
};

const lines = z.array(z.string().trim().min(2).max(500)).max(30);
const resultInput = z.object({
  status: z.enum(["complete", "partial", "blocked"]),
  summary_ar: z.string().trim().min(3).max(2000),
  outputs: z
    .array(
      z.object({
        key: z
          .string()
          .toLowerCase()
          .regex(/^[a-z0-9_.-]{1,80}$/),
        label_ar: z.string().trim().min(1).max(200),
        value: z.string().trim().min(1).max(500),
        unit: z.string().max(20).nullable(),
        basis: z.enum(["drawing", "owner", "calculated", "library", "estimated", "proposed"]),
        source: z.string().trim().min(2).max(300),
      }),
    )
    .max(40),
  assumptions: lines,
  missing: lines,
  needs_engineer: lines,
  conflicts: lines,
  confidence: z.enum(["low", "medium", "high"]),
});
const reviewInput = z.object({
  verdict: z.enum(["pass", "fail"]),
  summary_ar: z.string().trim().min(3).max(2000),
  findings: z
    .array(
      z.object({
        severity: z.enum(["error", "unclear"]),
        agent: z.enum(SPECIALISTS),
        text: z.string().trim().min(3).max(600),
        evidence: z.string().trim().min(3).max(600),
      }),
    )
    .max(40),
  confidence: z.enum(["low", "medium", "high"]),
});
export type TaskResult = Partial<z.infer<typeof resultInput>> &
  Partial<Omit<z.infer<typeof reviewInput>, "summary_ar" | "confidence">> & { reason?: string };

export type TeamTask = {
  id: string;
  key: string;
  agent: Specialist;
  status: TaskStatus;
  result: TaskResult | null;
  plan_version: number | null;
  reported: boolean;
};
/** What a step adds to the usual tools: its result, or the tasks it gives out. */
export type TeamCtx = Ctx & {
  done: Set<string>;
  taskId?: string;
  finish?: (r: TaskResult, status: "done" | "blocked") => void;
  tasks?: TeamTask[];
  roundsLeft?: number;
  /** The owner's messages, to notice a discipline that nobody was given. */
  owner?: string[];
  assign?: (t: NewTask[]) => void;
};

const finishing = {
  submit_result: tool(
    "Hand in your result and end your task. complete only when every acceptance criterion is met; partial when something is missing; blocked when nothing could be done. outputs are the key values others build on, each with its source and one of the listed values as basis (a BOQ quantity or total is calculated); use a key another discipline would also use, such as ceiling_height or net_area. At most 15, in few words: quantities, points and layers already saved in the file are not repeated. Put open points in missing, needs_engineer and conflicts, one per line, in Arabic.",
    resultInput,
    async (ctx, i) => {
      const c = ctx as TeamCtx;
      const lacking = TEAM[c.agent as Specialist].proof.filter((t) => !c.done.has(t));
      if (i.status === "complete" && lacking.length)
        throw new Error(
          `Not complete: ${lacking.join(", ")} did not succeed in this task. Do it, or report partial or blocked.`,
        );
      if (i.status === "complete" && i.missing.length)
        throw new Error("Not complete while something is missing. Report partial.");
      c.finish!(i, i.status === "blocked" ? "blocked" : "done");
      return { content: "Received" };
    },
  ),
};
const reviewing = {
  read_sheet: tool(
    "Your own reading of the architectural sheet, before you see what was entered. For every room in the room schedule: its id or name and its two overall inside sizes in metres, taken from the written dimension lines that span it; null where you cannot read one. Then the number of doors and windows on the sheet, or null. The system compares your readings with the entered values and reports every difference itself. You can send it once.",
    readingInput,
    async (ctx, i) => {
      if (ctx.done!.has("read_sheet")) throw new Error("Your readings are already recorded");
      const input = await loadInput(ctx.db, ctx.fsId);
      const findings = compareReadings(input, i);
      ctx.log("readings", { task: (ctx as TeamCtx).taskId, findings });
      return {
        content: {
          differences: findings,
          next: "These are in your review already. Add what else you find.",
          entered: publicState(input),
        },
      };
    },
  ),
  submit_review: tool(
    "Hand in your review and end your task. fail when at least one finding is an error. Text in Arabic. An empty list of findings means you compared everything and found nothing.",
    reviewInput,
    async (ctx, i) => {
      const unread =
        !ctx.done!.has("read_sheet") && needsReading(await loadInput(ctx.db, ctx.fsId)).length;
      if (unread) throw new Error("Read the sheet yourself first, with read_sheet");
      const wrong = i.findings.some((f) => f.severity === "error");
      if (wrong !== (i.verdict === "fail"))
        throw new Error("fail needs at least one error, and pass allows none");
      (ctx as TeamCtx).finish!(i, "done");
      return { content: "Received" };
    },
  ),
};
const name = z.string().trim().toLowerCase();
const leading = {
  assign_tasks: tool(
    "Give tasks to specialists. They work in parallel where the dependencies allow. Dependencies that always hold (for example quantities after the plan, cost after the quantities) and an independent quality check are added by the system. Give work only to the specialists the request needs. For a correction set revises to the earlier task's key and say exactly what to correct. Go through the owner's words one by one: every deliverable they name needs a specialist. One you leave out goes into not_needed with the reason, which the owner sees.",
    z.object({
      tasks: z
        .array(
          z.object({
            key: name.regex(/^[a-z0-9_-]{1,40}$/),
            agent: z.enum(SPECIALISTS),
            title_ar: z.string().trim().min(3).max(200),
            instructions: z.string().trim().min(10).max(3000),
            depends_on: z.array(name.max(40)).max(10),
            revises: name.max(40).nullable(),
          }),
        )
        .min(1)
        .max(10),
      not_needed: z
        .array(z.object({ agent: z.enum(SPECIALISTS), reason: z.string().trim().min(5).max(300) }))
        .max(10)
        .nullable(),
    }),
    async (ctx, i) => {
      const c = ctx as TeamCtx;
      if (!c.roundsLeft) throw new Error("No more rounds. Write the report with what is open.");
      const without = (i.not_needed ?? []).filter((x) => !i.tasks.some((t) => t.agent === x.agent));
      const forgotten = uncovered(c.owner ?? [], [
        ...c.tasks!.map((t) => t.agent),
        ...[...i.tasks, ...without].map((x) => x.agent),
      ]);
      if (forgotten.length)
        throw new Error(
          `Nothing was assigned. The owner's words name work that nobody has: ${forgotten
            .map((f) => `${f.by.join(" or ")} ("${f.word}")`)
            .join(", ")}. Send the whole list again with these, or put them in not_needed.`,
        );
      const tasks = planTasks(
        i.tasks.map((t) => ({
          key: t.key,
          agent: t.agent,
          title: t.title_ar,
          brief: { instructions: t.instructions, revises: t.revises },
          depends_on: t.depends_on,
        })),
        c.tasks!,
      );
      if (c.tasks!.length + tasks.length > 40)
        throw new Error("This run has too many tasks. Write the report with what is open.");
      // One list per step, so two calls at once cannot build two graphs.
      c.roundsLeft = 0;
      c.assign!(tasks);
      c.log("assign", { agents: tasks.map((t) => t.agent) });
      if (without.length) c.log("left_out", { left: without });
      return {
        content: {
          accepted: tasks.map((t) => ({ key: t.key, agent: t.agent, after: t.depends_on })),
          next: "Their results follow when all have finished.",
        },
      };
    },
  ),
};

const pick = (names: readonly ToolName[]): ToolSet =>
  Object.fromEntries(names.map((n) => [n, AGENT_TOOLS[n]]));
export const LEAD_TOOLS: ToolSet = { ...pick(["read_project", "ask_owner"]), ...leading };
export const toolsOf = (agent: Specialist): ToolSet => ({
  ...pick(TEAM[agent].tools),
  ...(agent === "quality" ? reviewing : finishing),
});

/**
 * Contradictions the system can see by itself, so they do not depend on a specialist mentioning them:
 * work that rests on an older plan, and one value reported differently by two specialists.
 */
export function findConflicts(
  tasks: TeamTask[],
  plan: { version: number; geometry: number } | null,
) {
  const out: string[] = [];
  // Only the latest result of each specialist counts.
  const latest = tasks.filter(
    (t, i) => t.status === "done" && !tasks.slice(i + 1).some((x) => x.agent === t.agent),
  );
  if (plan)
    for (const t of latest) {
      const seen = t.plan_version ?? 0;
      if (["quantities", "cost", "cad"].includes(t.agent) && seen < plan.version)
        out.push(`${t.agent} (${t.key}) worked on plan ${seen}, the plan is now ${plan.version}`);
      if (["electrical", "mechanical", "interior"].includes(t.agent) && seen < plan.geometry)
        out.push(
          `${t.agent} (${t.key}) worked on plan ${seen}, the rooms changed in ${plan.geometry}`,
        );
    }
  const same = (v: string) => v.trim().toLowerCase().replace(/\s+/g, " ").replace(/\.0+$/, "");
  const values = latest.flatMap((t) => (t.result?.outputs ?? []).map((o) => ({ ...o, by: t })));
  values.forEach((a, i) => {
    const b = values.slice(i + 1).find((x) => x.key === a.key && x.by.agent !== a.by.agent);
    if (b && (same(a.value) !== same(b.value) || (a.unit ?? "") !== (b.unit ?? "")))
      out.push(
        `${a.key}: ${a.by.agent} says ${a.value} ${a.unit ?? ""} (${a.source}); ${b.by.agent} says ${b.value} ${b.unit ?? ""} (${b.source})`,
      );
  });
  return out;
}
