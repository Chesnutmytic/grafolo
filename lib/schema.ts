import { z } from "zod";
import { DURATIONS, LEVELS, SUBJECT_PATTERN } from "./constants";

export type { Duration, Level } from "./constants";

export const SubjectSchema = z
  .string()
  .trim()
  .min(2, "Mata pelajaran minimal 2 karakter.")
  .max(60, "Mata pelajaran maksimal 60 karakter.")
  .regex(SUBJECT_PATTERN, "Mapel berisi karakter yang tidak didukung.");

export const RequestSchema = z.object({
  subject: SubjectSchema,
  level: z.enum(LEVELS),
  duration: z.union([z.literal(5), z.literal(10), z.literal(15)]),
  refresh: z.boolean().optional().default(false),
});

export type IdeasRequest = z.infer<typeof RequestSchema>;

export const IdeaSchema = z.object({
  title: z.string().trim().min(3).max(80),
  summary: z.string().trim().min(20).max(240),
  steps: z.array(z.string().trim().min(5).max(160)).min(3).max(4),
  materials: z.array(z.string().trim().min(2).max(40)).max(3),
  tip: z.string().trim().min(10).max(200),
});

export const OutputSchema = z.object({
  ideas: z.array(IdeaSchema).length(3),
});

export const IdeasSchema = z.array(IdeaSchema).length(3);

export type Idea = z.infer<typeof IdeaSchema>;
export type IdeasOutput = z.infer<typeof OutputSchema>;
export { DURATIONS, LEVELS };
