import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Idea } from "@/lib/schema";

function makeIdeas(): Idea[] {
  return [1, 2, 3].map((n) => ({
    title: `Ide ${n}`,
    summary: "Ringkasan aktivitas pembuka kelas.",
    steps: ["Langkah satu.", "Langkah dua.", "Langkah tiga."],
    materials: [],
    tip: "Sesuaikan dengan kondisi kelas.",
  }));
}

async function loadStore() {
  vi.resetModules();
  return import("@/lib/memory-store");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-31T10:15:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("memory store", () => {
  it("counts rate limit per fixed hour window", async () => {
    const store = await loadStore();

    const first = await store.incrementRateLimit("ip-a");
    const second = await store.incrementRateLimit("ip-a");
    const other = await store.incrementRateLimit("ip-b");

    expect(first.count).toBe(1);
    expect(second.count).toBe(2);
    expect(other.count).toBe(1);
    expect(second.retryAfter).toBe(45 * 60);

    vi.setSystemTime(new Date("2026-12-31T11:00:01Z"));
    expect((await store.incrementRateLimit("ip-a")).count).toBe(1);
  });

  it("caches a saved set for the TTL and exposes its titles", async () => {
    const store = await loadStore();
    const ideas = makeIdeas();

    expect(await store.findCachedSet("key", 7)).toBeNull();

    const saved = await store.saveSet({ cacheKey: "key", ideas });
    expect(saved.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await store.findCachedSet("key", 7)).toEqual({
      id: saved.id,
      ideas,
    });
    expect(await store.findPreviousTitles("key")).toEqual([
      "Ide 1",
      "Ide 2",
      "Ide 3",
    ]);

    vi.setSystemTime(new Date("2027-01-08T10:15:01Z"));
    expect(await store.findCachedSet("key", 7)).toBeNull();
  });
});
