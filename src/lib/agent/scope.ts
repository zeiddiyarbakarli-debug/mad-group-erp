import type { Specialist } from "./roles";

/**
 * Which disciplines the owner named, found by words and not by a model, so that a forgotten one is noticed.
 * It can only ask the lead to decide. It misses what is said in other words, so it does not prove a complete plan.
 */
const NAMED: { by: Specialist[]; words: RegExp }[] = [
  { by: ["architect"], words: /رسم|\bdraw\b|floor plan/i },
  { by: ["structural"], words: /إنشائي|انشائي|جدار حامل|هدم|structural|load-bearing/i },
  { by: ["electrical"], words: /كهرب|إنارة|انارة|إضاءة|مقابس|\belectric|lighting|sockets?\b/i },
  {
    by: ["mechanical"],
    words:
      /مياه|صحية|صرف صحي|تصريف|تكييف|تدفئة|plumbing|\bwater\b|drainage|air.?condition|\bhvac\b/i,
  },
  { by: ["interior"], words: /تشطيب|إكساء|اكساء|أثاث|اثاث|ديكور|finishing|furniture|interior/i },
  { by: ["products", "interior"], words: /المواد|منتجات|\bmaterials?\b|\bproducts?\b/i },
  { by: ["quantities"], words: /كميات|\bquantit|\bboq\b/i },
  { by: ["cost"], words: /كلفة|تكاليف|تسعير|\bcosts?\b|\bpric/i },
];
const REFUSED = /^\s*(و?لا|بدون|بلا|دون|no|not|don't|do not|without)\s/i;

/** The first word that names each discipline. A clause that begins with "no" or "do not" names nothing. */
export function named(owner: string[]) {
  const clauses = owner
    .join("\n")
    .split(/[.،,؛;:\n]/)
    .filter((c) => !REFUSED.test(c));
  return NAMED.flatMap(({ by, words }) => {
    const word = clauses.map((c) => words.exec(c)?.[0]).find(Boolean);
    return word ? [{ by, word }] : [];
  });
}
export const uncovered = (owner: string[], covered: Iterable<string>) => {
  const has = new Set(covered);
  return named(owner).filter(({ by }) => !by.some((a) => has.has(a)));
};
