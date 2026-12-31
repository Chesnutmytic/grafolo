import {
  CACHE_TTL_DAYS,
  RATE_LIMIT_PER_HOUR,
  handleIdeasRequest,
  type IdeasDeps,
} from "@/lib/ideas-service";
import {
  findCachedSet,
  findPreviousTitles,
  getDb,
  insertActivitySet,
} from "@/lib/db";
import { getClientIp, hashIp } from "@/lib/ip";
import { generateIdeas } from "@/lib/llm";
import { incrementRateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deps: IdeasDeps = {
  config: {
    rateLimitPerHour: RATE_LIMIT_PER_HOUR,
    cacheTtlDays: CACHE_TTL_DAYS,
  },
  extractIp: getClientIp,
  hashIp,
  async incrementRateLimit(ipHash) {
    return incrementRateLimit(await getDb(), ipHash);
  },
  async findCachedSet(cacheKey, ttlDays) {
    return findCachedSet(await getDb(), cacheKey, ttlDays);
  },
  async findPreviousTitles(cacheKey) {
    return findPreviousTitles(await getDb(), cacheKey);
  },
  async saveSet(input) {
    const id = await insertActivitySet(await getDb(), input);
    return { id };
  },
  generate: generateIdeas,
};

export async function POST(request: Request): Promise<Response> {
  return handleIdeasRequest(request, deps);
}
