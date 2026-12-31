import { describe, expect, it } from "vitest";
import { makeCacheKey, normalizeSubject } from "@/lib/cache-key";

describe("normalizeSubject", () => {
  it("trims, lowercases, and collapses whitespace", () => {
    expect(normalizeSubject("  Bahasa   Indonesia  ")).toBe("bahasa indonesia");
    expect(normalizeSubject("MATEMATIKA")).toBe("matematika");
  });
});

describe("makeCacheKey", () => {
  it("is stable for equivalent subjects", () => {
    expect(makeCacheKey("  Matematika  ", "SD/MI", 10)).toBe(
      makeCacheKey("matematika", "SD/MI", 10),
    );
  });

  it("differs when subject, level, or duration differs", () => {
    const base = makeCacheKey("Matematika", "SD/MI", 10);

    expect(makeCacheKey("Fisika", "SD/MI", 10)).not.toBe(base);
    expect(makeCacheKey("Matematika", "SMP/MTs", 10)).not.toBe(base);
    expect(makeCacheKey("Matematika", "SD/MI", 15)).not.toBe(base);
  });

  it("returns a 64 character hex digest", () => {
    expect(makeCacheKey("Matematika", "SD/MI", 10)).toMatch(/^[0-9a-f]{64}$/);
  });
});
