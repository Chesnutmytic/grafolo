import { createHash } from "node:crypto";
import type { Duration, Level } from "./schema";

export function normalizeSubject(subject: string): string {
  return subject.trim().toLowerCase().replace(/\s+/g, " ");
}

export function makeCacheKey(
  subject: string,
  level: Level,
  duration: Duration,
): string {
  return createHash("sha256")
    .update(`${normalizeSubject(subject)}|${level}|${duration}`)
    .digest("hex");
}
