import { makeCacheKey } from "./cache-key";
import type { RateLimitResult } from "./memory-store";
import {
  IdeasSchema,
  RequestSchema,
  type Duration,
  type Idea,
  type Level,
} from "./schema";

export const RATE_LIMIT_PER_HOUR = 30;
export const CACHE_TTL_DAYS = 7;
const MAX_BODY_BYTES = 4096;

export type SavedSetInput = {
  cacheKey: string;
  subject: string;
  level: Level;
  duration: Duration;
  ideas: Idea[];
  model: string;
};

export type GenerateIdeasArgs = {
  subject: string;
  level: Level;
  duration: Duration;
  avoidTitles: string[];
};

export type IdeasDeps = {
  config: {
    rateLimitPerHour: number;
    cacheTtlDays: number;
  };
  extractIp: (request: Request) => string;
  hashIp: (ip: string) => string;
  incrementRateLimit: (ipHash: string) => Promise<RateLimitResult>;
  findCachedSet: (
    cacheKey: string,
    ttlDays: number,
  ) => Promise<{ id: string; ideas: Idea[] } | null>;
  findPreviousTitles: (cacheKey: string) => Promise<string[]>;
  saveSet: (input: SavedSetInput) => Promise<{ id: string }>;
  generate: (args: GenerateIdeasArgs) => Promise<{ ideas: Idea[]; model: string }>;
  logError?: (message: string, error: unknown) => void;
};

const NO_STORE = "no-store";

function jsonResponse(
  body: unknown,
  status = 200,
  extraHeaders?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": NO_STORE,
      ...extraHeaders,
    },
  });
}

function errorResponse(
  status: number,
  code: string,
  message: string,
  options?: { retryAfter?: number },
): Response {
  const headers: Record<string, string> = {};
  const error: Record<string, unknown> = { code, message };

  if (options?.retryAfter !== undefined) {
    error.retryAfter = options.retryAfter;
    headers["Retry-After"] = String(options.retryAfter);
  }

  return jsonResponse({ error }, status, headers);
}

function isOriginAllowed(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  try {
    const originHost = new URL(origin).host;
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const host =
      forwardedHost || request.headers.get("host") || new URL(request.url).host;
    return originHost === host;
  } catch {
    return false;
  }
}

function logFailure(deps: IdeasDeps, message: string, error: unknown): void {
  if (deps.logError) {
    deps.logError(message, error);
    return;
  }
  console.error(
    `[ideas] ${message}:`,
    error instanceof Error ? error.message : error,
  );
}

async function handle(
  request: Request,
  deps: IdeasDeps,
): Promise<Response> {
  if (!isOriginAllowed(request)) {
    return errorResponse(
      403,
      "FORBIDDEN",
      "Permintaan berasal dari origin yang tidak diizinkan.",
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return errorResponse(
      400,
      "INVALID_INPUT",
      "Gunakan Content-Type application/json.",
    );
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return errorResponse(400, "INVALID_INPUT", "Body permintaan terlalu besar.");
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return errorResponse(400, "INVALID_INPUT", "Body bukan JSON yang valid.");
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(
      400,
      "INVALID_INPUT",
      "Periksa kembali mata pelajaran, jenjang, dan durasi.",
    );
  }

  const { subject, level, duration, refresh } = parsed.data;

  const ipHash = deps.hashIp(deps.extractIp(request));
  const rate = await deps.incrementRateLimit(ipHash);

  if (rate.count > deps.config.rateLimitPerHour) {
    return errorResponse(
      429,
      "RATE_LIMITED",
      "Terlalu banyak permintaan dalam satu jam.",
      { retryAfter: rate.retryAfter },
    );
  }

  const cacheKey = makeCacheKey(subject, level, duration);

  if (!refresh) {
    const cached = await deps.findCachedSet(cacheKey, deps.config.cacheTtlDays);
    if (cached) {
      return jsonResponse({
        data: {
          id: cached.id,
          subject,
          level,
          duration,
          cached: true,
          ideas: cached.ideas,
        },
      });
    }
  }

  const avoidTitles = refresh
    ? await deps.findPreviousTitles(cacheKey)
    : [];

  let generated: { ideas: Idea[]; model: string };
  try {
    generated = await deps.generate({
      subject,
      level,
      duration,
      avoidTitles,
    });
  } catch (error) {
    logFailure(deps, "Gagal membuat ide", error);
    return errorResponse(
      502,
      "GENERATION_FAILED",
      "Ide belum berhasil dibuat. Coba lagi sebentar lagi.",
    );
  }

  const ideasCheck = IdeasSchema.safeParse(generated.ideas);
  if (!ideasCheck.success) {
    logFailure(deps, "Keluaran generate tidak valid", ideasCheck.error);
    return errorResponse(
      502,
      "GENERATION_FAILED",
      "Ide belum berhasil dibuat. Coba lagi sebentar lagi.",
    );
  }

  const saved = await deps.saveSet({
    cacheKey,
    subject,
    level,
    duration,
    ideas: ideasCheck.data,
    model: generated.model,
  });

  return jsonResponse({
    data: {
      id: saved.id,
      subject,
      level,
      duration,
      cached: false,
      ideas: ideasCheck.data,
    },
  });
}

export async function handleIdeasRequest(
  request: Request,
  deps: IdeasDeps,
): Promise<Response> {
  try {
    return await handle(request, deps);
  } catch (error) {
    logFailure(deps, "Permintaan gagal", error);
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Terjadi kesalahan di server. Coba lagi sebentar lagi.",
    );
  }
}
