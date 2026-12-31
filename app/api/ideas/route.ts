import {
  CACHE_TTL_DAYS,
  RATE_LIMIT_PER_HOUR,
  handleIdeasRequest,
  type IdeasDeps,
} from "@/lib/ideas-service";
import {
  findCachedSet,
  findPreviousTitles,
  incrementRateLimit,
  saveSet,
} from "@/lib/memory-store";
import { getClientIp, hashIp } from "@/lib/ip";
import { generateIdeas } from "@/lib/llm";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const deps: IdeasDeps = {
  config: {
    rateLimitPerHour: RATE_LIMIT_PER_HOUR,
    cacheTtlDays: CACHE_TTL_DAYS,
  },
  extractIp: getClientIp,
  hashIp,
  incrementRateLimit,
  findCachedSet,
  findPreviousTitles,
  saveSet,
  generate: generateIdeas,
};

export async function POST(request: Request): Promise<Response> {
  return handleIdeasRequest(request, deps);
}
