/**
 * Progress model (the database triggers are the single source of truth; these helpers only
 * power previews and document the model):
 * - Task completion weight: how much a task counts inside its stage.
 * - Stage weight: how much a stage counts inside its unit (finishing) or project (construction).
 * - Completion percentage: the calculated result, always between 0 and 100.
 * - Contractor payment rate: a money amount per task in task_costs. It is unrelated to weights.
 */
export const clampPercent = (value: number) =>
  Math.min(100, Math.max(0, Math.round(value * 100) / 100));

export function stagePercent(
  tasks: readonly { status: string; completion_weight: number | string }[],
) {
  const total = tasks.reduce((sum, task) => sum + Number(task.completion_weight), 0);
  if (total <= 0) return 0;
  const done = tasks
    .filter((task) => task.status === "done")
    .reduce((sum, task) => sum + Number(task.completion_weight), 0);
  return clampPercent((done / total) * 100);
}

export function parentPercent(
  stages: readonly { completion_percentage: number | string; weight: number | string }[],
) {
  const total = stages.reduce((sum, stage) => sum + Number(stage.weight), 0);
  if (total <= 0) return 0;
  return clampPercent(
    stages.reduce(
      (sum, stage) => sum + Number(stage.completion_percentage) * Number(stage.weight),
      0,
    ) / total,
  );
}

/** Share of each weight in the whole, as percentages. */
export function weightShares(weights: readonly number[]) {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => (total > 0 ? Math.round((weight / total) * 1000) / 10 : 0));
}

export const ISSUE_NOTE_MIN = 5;
export const ISSUE_NOTE_MAX = 1000;
export function validateIssueNote(note: string): "ok" | "tooShort" | "tooLong" {
  const clean = note.trim();
  if (clean.length < ISSUE_NOTE_MIN) return "tooShort";
  if (clean.length > ISSUE_NOTE_MAX) return "tooLong";
  return "ok";
}

export type TemplateStage = {
  name_ar: string;
  name_en: string;
  weight: number;
  tasks: { title_ar: string; title_en: string; completion_weight: number }[];
};

/** Preview of applying a template next to the stages that already exist. Existing stages are never changed. */
export function templatePreview(
  existingWeights: readonly number[],
  stages: readonly TemplateStage[],
) {
  const invalid =
    stages.length === 0 ||
    stages.some(
      (stage) => !(stage.weight > 0) || stage.tasks.some((task) => !(task.completion_weight > 0)),
    );
  const shares = weightShares([...existingWeights, ...stages.map((stage) => stage.weight)]);
  return {
    valid: !invalid,
    existingShare:
      Math.round(
        shares.slice(0, existingWeights.length).reduce((sum, share) => sum + share, 0) * 10,
      ) / 10,
    stages: stages.map((stage, index) => ({
      ...stage,
      share: shares[existingWeights.length + index] ?? 0,
      taskShares: weightShares(stage.tasks.map((task) => task.completion_weight)),
    })),
  };
}

export const ASSIGNABLE_ROLES = ["site_engineer", "contractor", "craftsman"] as const;
