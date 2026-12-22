import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { JudgeResult } from "./judge";

/**
 * Saved judge grades, so a run that stops (for example on the free model's
 * daily limit) picks up where it left off. A grade is reused only while the
 * draft text and the judge model are unchanged: fix a draft, or switch model,
 * and that question is graded again.
 */
export const JUDGE_STORE_FILE = "JUDGE.json";

export type StoredGrade = {
  product: string;
  engine: string;
  model: string;
  draftHash: string;
  gradedAt: string;
  result: JudgeResult;
};
export type JudgeStore = Record<string, StoredGrade>;

export function draftHash(reply: string): string {
  return createHash("sha256").update(reply).digest("hex").slice(0, 16);
}

/** The saved grade for this exact draft and judge model, or undefined if it must be graded (again). */
export function reusableGrade(store: JudgeStore, id: string, reply: string, model: string): StoredGrade | undefined {
  const saved = store[id];
  return saved && saved.model === model && saved.draftHash === draftHash(reply) ? saved : undefined;
}

export function loadStore(file = JUDGE_STORE_FILE): JudgeStore {
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8")) as JudgeStore;
  } catch {
    return {};
  }
}

/** Written after every grade, so nothing is lost if the run stops. Sorted by question ID. */
export function saveStore(store: JudgeStore, file = JUDGE_STORE_FILE): void {
  const sorted = Object.fromEntries(Object.entries(store).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(file, JSON.stringify(sorted, null, 2) + "\n");
}
