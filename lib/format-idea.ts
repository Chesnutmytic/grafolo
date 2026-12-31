import type { Idea } from "./schema";

export function formatIdeaForClipboard(idea: Idea): string {
  const steps = idea.steps
    .map((step, index) => `${index + 1}. ${step}`)
    .join("\n");
  const materials =
    idea.materials.length > 0 ? idea.materials.join(", ") : "Tanpa alat";

  return [
    idea.title,
    "",
    idea.summary,
    "",
    "Cara main:",
    steps,
    "",
    `Alat: ${materials}`,
    "",
    `Tips guru: ${idea.tip}`,
  ].join("\n");
}
