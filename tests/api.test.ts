import { afterEach, describe, expect, it, vi } from "vitest";
import { makeCacheKey } from "@/lib/cache-key";
import { getClientIp, hashIp } from "@/lib/ip";
import {
  handleIdeasRequest,
  type GenerateIdeasArgs,
  type IdeasDeps,
  type SavedSetInput,
} from "@/lib/ideas-service";
import { generateIdeas, generateWithLlm, type LlmConfig } from "@/lib/llm";
import { generateLocalIdeas } from "@/lib/local-ideas";
import { DURATIONS, IdeasSchema, LEVELS, type Idea } from "@/lib/schema";

function makeIdeas(prefix: string): Idea[] {
  return [1, 2, 3].map((n) => ({
    title: `${prefix} ${n}`,
    summary: `Aktivitas pembuka ${prefix} nomor ${n} untuk memanaskan kelas.`,
    steps: [
      `Langkah pertama ${prefix} ${n}.`,
      `Langkah kedua ${prefix} ${n}.`,
      `Langkah ketiga ${prefix} ${n}.`,
    ],
    materials: n === 2 ? [] : ["Papan tulis"],
    tip: "Sesuaikan tingkat kesulitan dengan kondisi kelas.",
  }));
}

function makeDeps(overrides: Partial<IdeasDeps> = {}): IdeasDeps {
  return {
    config: { rateLimitPerHour: 30, cacheTtlDays: 7 },
    extractIp: () => "203.0.113.9",
    hashIp: (ip) => `hash:${ip}`,
    incrementRateLimit: async () => ({ count: 1, retryAfter: 900 }),
    findCachedSet: async () => null,
    findPreviousTitles: async () => [],
    saveSet: async () => ({ id: "set-1" }),
    generate: async () => ({ ideas: makeIdeas("Ide"), model: "test-model" }),
    logError: () => undefined,
    ...overrides,
  };
}

function postRequest(
  body: unknown = { subject: "Matematika", level: "SD/MI", duration: 10 },
  headers: Record<string, string> = {},
  rawBody?: string,
): Request {
  return new Request("http://localhost:3000/api/ideas", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "x-forwarded-for": "203.0.113.9",
      ...headers,
    },
    body: rawBody ?? JSON.stringify(body),
  });
}

const llmConfig: LlmConfig = {
  apiKey: "test-key",
  model: "test-model",
  baseUrl: "https://llm.example/v1",
};

function chatResponse(content: string): Response {
  return new Response(
    JSON.stringify({ choices: [{ message: { content } }] }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/ideas — core flow", () => {
  it("generates, saves, and returns three ideas on a cache miss", async () => {
    const generate = vi.fn(async () => ({
      ideas: makeIdeas("Ide"),
      model: "test-model",
    }));
    const saveSet = vi.fn(async (_input: SavedSetInput) => ({ id: "set-1" }));
    const findCachedSet = vi.fn(async () => null);
    const findPreviousTitles = vi.fn(async () => []);
    const deps = makeDeps({
      generate,
      saveSet,
      findCachedSet,
      findPreviousTitles,
    });

    const response = await handleIdeasRequest(
      postRequest({ subject: "  Matematika  ", level: "SD/MI", duration: 10 }),
      deps,
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const json = await response.json();
    expect(json.data).toMatchObject({
      id: "set-1",
      subject: "Matematika",
      level: "SD/MI",
      duration: 10,
      cached: false,
    });
    expect(json.data.ideas).toHaveLength(3);

    expect(findCachedSet).toHaveBeenCalledWith(
      makeCacheKey("Matematika", "SD/MI", 10),
      7,
    );
    expect(findPreviousTitles).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledTimes(1);
    expect(generate).toHaveBeenCalledWith({
      subject: "Matematika",
      level: "SD/MI",
      duration: 10,
      avoidTitles: [],
    });
    expect(saveSet).toHaveBeenCalledTimes(1);
    expect(saveSet).toHaveBeenCalledWith(
      expect.objectContaining({
        cacheKey: makeCacheKey("Matematika", "SD/MI", 10),
        subject: "Matematika",
        level: "SD/MI",
        duration: 10,
        model: "test-model",
      }),
    );
  });

  it("returns a cached set without calling the generator", async () => {
    const cachedIdeas = makeIdeas("Lama");
    const generate = vi.fn(async () => ({
      ideas: makeIdeas("Baru"),
      model: "test-model",
    }));
    const saveSet = vi.fn(async () => ({ id: "unused" }));
    const deps = makeDeps({
      generate,
      saveSet,
      findCachedSet: async () => ({ id: "set-lama", ideas: cachedIdeas }),
    });

    const response = await handleIdeasRequest(
      postRequest({ subject: "matematika", level: "SD/MI", duration: 10 }),
      deps,
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data).toMatchObject({ id: "set-lama", cached: true });
    expect(json.data.ideas).toEqual(cachedIdeas);
    expect(generate).not.toHaveBeenCalled();
    expect(saveSet).not.toHaveBeenCalled();
  });

  it("bypasses cache on refresh and passes previous titles to the generator", async () => {
    const findCachedSet = vi.fn(async () => ({
      id: "set-lama",
      ideas: makeIdeas("Lama"),
    }));
    const findPreviousTitles = vi.fn(async () => ["Lama 1", "Lama 2", "Lama 3"]);
    const generate = vi.fn(async (_args: GenerateIdeasArgs) => ({
      ideas: makeIdeas("Baru"),
      model: "test-model",
    }));
    const saveSet = vi.fn(async (_input: SavedSetInput) => ({ id: "set-baru" }));
    const deps = makeDeps({
      findCachedSet,
      findPreviousTitles,
      generate,
      saveSet,
    });

    const response = await handleIdeasRequest(
      postRequest({
        subject: "Matematika",
        level: "SD/MI",
        duration: 10,
        refresh: true,
      }),
      deps,
    );

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.data).toMatchObject({ id: "set-baru", cached: false });
    expect(findCachedSet).not.toHaveBeenCalled();
    expect(generate).toHaveBeenCalledWith({
      subject: "Matematika",
      level: "SD/MI",
      duration: 10,
      avoidTitles: ["Lama 1", "Lama 2", "Lama 3"],
    });
    expect(saveSet).toHaveBeenCalledTimes(1);
  });

  it("counts cache hits toward the rate limit", async () => {
    const incrementRateLimit = vi.fn(async () => ({ count: 30, retryAfter: 600 }));
    const deps = makeDeps({
      incrementRateLimit,
      findCachedSet: async () => ({ id: "set-lama", ideas: makeIdeas("Lama") }),
    });

    const response = await handleIdeasRequest(postRequest(), deps);

    expect(response.status).toBe(200);
    expect(incrementRateLimit).toHaveBeenCalledWith("hash:203.0.113.9");
  });

  it("returns 429 with Retry-After on the 31st request per hour", async () => {
    const generate = vi.fn(async () => ({
      ideas: makeIdeas("Ide"),
      model: "test-model",
    }));
    const findCachedSet = vi.fn(async () => null);
    const deps = makeDeps({
      incrementRateLimit: async () => ({ count: 31, retryAfter: 900 }),
      generate,
      findCachedSet,
    });

    const response = await handleIdeasRequest(postRequest(), deps);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("900");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const json = await response.json();
    expect(json.error).toMatchObject({
      code: "RATE_LIMITED",
      retryAfter: 900,
    });
    expect(generate).not.toHaveBeenCalled();
    expect(findCachedSet).not.toHaveBeenCalled();
  });
});

describe("POST /api/ideas — validation and origin", () => {
  it.each([
    ["subject too short", { subject: "M", level: "SD/MI", duration: 10 }],
    [
      "subject too long",
      { subject: "a".repeat(61), level: "SD/MI", duration: 10 },
    ],
    [
      "invalid level",
      { subject: "Matematika", level: "SMA", duration: 10 },
    ],
    [
      "invalid duration",
      { subject: "Matematika", level: "SD/MI", duration: 20 },
    ],
    ["missing fields", { subject: "Matematika" }],
    ["non-object body", ["Matematika", "SD/MI", 10]],
  ])("returns 400 without calling LLM for %s", async (_label, body) => {
    const incrementRateLimit = vi.fn(async () => ({ count: 1, retryAfter: 900 }));
    const generate = vi.fn(async () => ({
      ideas: makeIdeas("Ide"),
      model: "test-model",
    }));
    const deps = makeDeps({ incrementRateLimit, generate });

    const response = await handleIdeasRequest(postRequest(body), deps);

    expect(response.status).toBe(400);
    const json = await response.json();
    expect(json.error.code).toBe("INVALID_INPUT");
    expect(incrementRateLimit).not.toHaveBeenCalled();
    expect(generate).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON with 400", async () => {
    const generate = vi.fn(async () => ({
      ideas: makeIdeas("Ide"),
      model: "test-model",
    }));
    const response = await handleIdeasRequest(
      postRequest(undefined, {}, "{not json"),
      makeDeps({ generate }),
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("INVALID_INPUT");
    expect(generate).not.toHaveBeenCalled();
  });

  it("rejects non-JSON content types with 400", async () => {
    const response = await handleIdeasRequest(
      postRequest(
        { subject: "Matematika", level: "SD/MI", duration: 10 },
        { "content-type": "text/plain" },
      ),
      makeDeps(),
    );

    expect(response.status).toBe(400);
  });

  it("rejects bodies larger than 4 KB with 400", async () => {
    const generate = vi.fn(async () => ({
      ideas: makeIdeas("Ide"),
      model: "test-model",
    }));
    const response = await handleIdeasRequest(
      postRequest(
        {
          subject: "Matematika",
          level: "SD/MI",
          duration: 10,
          padding: "x".repeat(5000),
        },
        {},
      ),
      makeDeps({ generate }),
    );

    expect(response.status).toBe(400);
    expect(generate).not.toHaveBeenCalled();
  });

  it("accepts requests without an Origin header", async () => {
    const request = new Request("http://localhost:3000/api/ideas", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        subject: "Matematika",
        level: "SD/MI",
        duration: 10,
      }),
    });

    const response = await handleIdeasRequest(request, makeDeps());
    expect(response.status).toBe(200);
  });

  it("rejects a mismatched Origin with 403", async () => {
    const generate = vi.fn(async () => ({
      ideas: makeIdeas("Ide"),
      model: "test-model",
    }));
    const response = await handleIdeasRequest(
      postRequest(
        { subject: "Matematika", level: "SD/MI", duration: 10 },
        { origin: "https://evil.example" },
      ),
      makeDeps({ generate }),
    );

    expect(response.status).toBe(403);
    const json = await response.json();
    expect(json.error.code).toBe("FORBIDDEN");
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("POST /api/ideas — LLM failures and retry", () => {
  it("retries once on invalid schema, then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(chatResponse(JSON.stringify({ ideas: [] })))
      .mockResolvedValueOnce(
        chatResponse(JSON.stringify({ ideas: makeIdeas("Ide") })),
      );
    vi.stubGlobal("fetch", fetchMock);

    const saveSet = vi.fn(async (_input: SavedSetInput) => ({ id: "set-1" }));
    const deps = makeDeps({
      generate: (args) => generateWithLlm(args, llmConfig),
      saveSet,
    });

    const response = await handleIdeasRequest(postRequest(), deps);

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(saveSet).toHaveBeenCalledTimes(1);

    const secondBody = fetchMock.mock.calls[1]?.[1]?.body;
    expect(typeof secondBody).toBe("string");
    expect(JSON.parse(secondBody as string).messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: "user",
          content: expect.stringContaining("Perbaiki keluaran agar sesuai skema"),
        }),
      ]),
    );

    const firstInit = fetchMock.mock.calls[0]?.[1];
    const parsedFirst = JSON.parse(firstInit.body as string);
    expect(parsedFirst).toMatchObject({
      model: "test-model",
      temperature: 0.8,
      max_tokens: 1200,
      response_format: { type: "json_schema", json_schema: { strict: true } },
    });
  });

  it("returns 502 and saves nothing when both attempts are invalid", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(chatResponse(JSON.stringify({ ideas: [] })));
    vi.stubGlobal("fetch", fetchMock);

    const saveSet = vi.fn(async (_input: SavedSetInput) => ({ id: "set-1" }));
    const deps = makeDeps({
      generate: (args) => generateWithLlm(args, llmConfig),
      saveSet,
    });

    const response = await handleIdeasRequest(postRequest(), deps);

    expect(response.status).toBe(502);
    const json = await response.json();
    expect(json.error.code).toBe("GENERATION_FAILED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(saveSet).not.toHaveBeenCalled();
  });

  it("returns 502 without retrying on network or timeout errors", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(
        new DOMException("The operation was aborted.", "TimeoutError"),
      );
    vi.stubGlobal("fetch", fetchMock);

    const saveSet = vi.fn(async (_input: SavedSetInput) => ({ id: "set-1" }));
    const deps = makeDeps({
      generate: (args) => generateWithLlm(args, llmConfig),
      saveSet,
    });

    const response = await handleIdeasRequest(postRequest(), deps);

    expect(response.status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(saveSet).not.toHaveBeenCalled();
  });

  it("returns 500 with a generic message when rate limiting fails", async () => {
    const deps = makeDeps({
      incrementRateLimit: async () => {
        throw new Error("database down: secret connection string");
      },
    });

    const response = await handleIdeasRequest(postRequest(), deps);

    expect(response.status).toBe(500);
    const json = await response.json();
    expect(json.error).toEqual({
      code: "INTERNAL_ERROR",
      message: "Terjadi kesalahan di server. Coba lagi sebentar lagi.",
    });
    expect(JSON.stringify(json)).not.toContain("secret");
  });
});

describe("local idea fallback", () => {
  const longSubject = "Matematika Sains Terapan untuk Siswa Kelas Akhir".padEnd(
    60,
    "x",
  );

  it.each(
    LEVELS.flatMap((level) =>
      DURATIONS.map((duration) => ({ level, duration })),
    ),
  )(
    "produces schema-valid ideas for $level with $duration minutes",
    ({ level, duration }) => {
      for (const subject of ["Matematika", longSubject]) {
        const result = generateLocalIdeas({ subject, level, duration });
        expect(result.model).toBe("lokal");

        const parsed = IdeasSchema.parse(result.ideas);
        expect(parsed).toHaveLength(3);
        expect(new Set(parsed.map((idea) => idea.title)).size).toBe(3);

        const stepCounts = parsed.map((idea) => idea.steps.length);
        expect(stepCounts.every((count) => count === 3 || count === 4)).toBe(
          true,
        );
      }
    },
  );

  it("avoids previous titles on refresh", () => {
    const input = {
      subject: "Matematika",
      level: "SMP/MTs" as const,
      duration: 10 as const,
    };
    const first = generateLocalIdeas(input);
    const second = generateLocalIdeas({
      ...input,
      avoidTitles: first.ideas.map((idea) => idea.title),
    });
    const previousTitles = new Set(first.ideas.map((idea) => idea.title));

    expect(second.ideas.every((idea) => !previousTitles.has(idea.title))).toBe(
      true,
    );
  });
});

describe("generateIdeas configuration", () => {
  it("falls back to local ideas when LLM env vars are absent", async () => {
    vi.stubEnv("LLM_API_KEY", "");
    vi.stubEnv("LLM_MODEL", "");

    const result = await generateIdeas({
      subject: "Matematika",
      level: "SD/MI",
      duration: 10,
    });

    expect(result.model).toBe("lokal");
    expect(() => IdeasSchema.parse(result.ideas)).not.toThrow();
  });

  it("fails clearly when only one LLM env var is set", async () => {
    vi.stubEnv("LLM_API_KEY", "key-only");
    vi.stubEnv("LLM_MODEL", "");

    await expect(
      generateIdeas({ subject: "Matematika", level: "SD/MI", duration: 10 }),
    ).rejects.toThrow(/LLM_API_KEY dan LLM_MODEL/);
  });
});

describe("IP helpers", () => {
  it("uses the first forwarded IP and falls back to unknown", () => {
    const forwarded = new Request("http://localhost:3000/api/ideas", {
      headers: { "x-forwarded-for": " 198.51.100.7 , 10.0.0.1" },
    });
    const missing = new Request("http://localhost:3000/api/ideas");

    expect(getClientIp(forwarded)).toBe("198.51.100.7");
    expect(getClientIp(missing)).toBe("unknown");
  });

  it("hashes IPs deterministically with a salt and never returns the raw IP", () => {
    vi.stubEnv("IP_HASH_SALT", "a".repeat(32));
    const hashed = hashIp("198.51.100.7");

    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toContain("198.51.100.7");
    expect(hashIp("198.51.100.7")).toBe(hashed);
    expect(hashIp("198.51.100.8")).not.toBe(hashed);
  });
});
