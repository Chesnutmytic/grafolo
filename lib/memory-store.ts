import { randomUUID } from "node:crypto";
import type { Idea } from "./schema";

export type RateLimitResult = {
  count: number;
  retryAfter: number;
};

export type SavedSet = {
  cacheKey: string;
  ideas: Idea[];
};

type CacheEntry = {
  id: string;
  ideas: Idea[];
  createdAt: number;
};

type RateEntry = {
  windowStart: number;
  count: number;
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_CACHE_ENTRIES = 500;
const MAX_RATE_ENTRIES = 1000;

const cache = new Map<string, CacheEntry>();
const rates = new Map<string, RateEntry>();

export async function incrementRateLimit(
  ipHash: string,
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowStart = Math.floor(now / HOUR_MS) * HOUR_MS;
  const current = rates.get(ipHash);
  const count =
    current && current.windowStart === windowStart ? current.count + 1 : 1;

  rates.set(ipHash, { windowStart, count });

  // shortcut: prune only saat map penuh; cukup untuk satu proses.
  if (rates.size > MAX_RATE_ENTRIES) {
    for (const [key, entry] of rates) {
      if (entry.windowStart !== windowStart) rates.delete(key);
    }
  }

  return {
    count,
    retryAfter: Math.max(1, Math.ceil((windowStart + HOUR_MS - now) / 1000)),
  };
}

export async function findCachedSet(
  cacheKey: string,
  ttlDays: number,
): Promise<{ id: string; ideas: Idea[] } | null> {
  const entry = cache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.createdAt > ttlDays * DAY_MS) return null;

  return { id: entry.id, ideas: entry.ideas };
}

export async function findPreviousTitles(cacheKey: string): Promise<string[]> {
  const entry = cache.get(cacheKey);
  return entry ? entry.ideas.map((idea) => idea.title) : [];
}

export async function saveSet(input: SavedSet): Promise<{ id: string }> {
  const id = randomUUID();
  cache.set(input.cacheKey, { id, ideas: input.ideas, createdAt: Date.now() });

  // shortcut: buang entri tertua saat penuh; tidak ada eviction berbasis akses.
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }

  return { id };
}
