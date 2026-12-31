import { z } from "zod";
import { generateLocalIdeas, type LocalGenerateInput } from "./local-ideas";
import {
  buildRepairPrompt,
  buildSystemPrompt,
  buildUserPrompt,
} from "./prompt";
import { OutputSchema, type Idea } from "./schema";

export const LLM_TIMEOUT_MS = 20_000;

export class GenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GenerationError";
  }
}

export type GenerateArgs = LocalGenerateInput;

export type GenerateResult = {
  ideas: Idea[];
  model: string;
};

export type LlmConfig = {
  apiKey: string;
  model: string;
  baseUrl: string;
};

type ChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

const rawSchema = z.toJSONSchema(OutputSchema) as Record<string, unknown>;
const { $schema: _ignoredSchema, ...OUTPUT_JSON_SCHEMA } = rawSchema;
void _ignoredSchema;

function readLlmConfig(): LlmConfig | null {
  const apiKey = process.env.LLM_API_KEY?.trim();
  const model = process.env.LLM_MODEL?.trim();

  if (!apiKey && !model) return null;
  if (!apiKey || !model) {
    throw new GenerationError(
      "LLM_API_KEY dan LLM_MODEL harus diisi bersamaan.",
    );
  }

  return {
    apiKey,
    model,
    baseUrl: (
      process.env.LLM_BASE_URL?.trim() || "https://api.openai.com/v1"
    ).replace(/\/+$/, ""),
  };
}

async function callModel(
  config: LlmConfig,
  messages: ChatMessage[],
): Promise<string> {
  let response: Response;

  try {
    response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.8,
        max_tokens: 1200,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "class_opening_ideas",
            strict: true,
            schema: OUTPUT_JSON_SCHEMA,
          },
        },
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    throw new GenerationError(`LLM tidak dapat dihubungi (${name}).`);
  }

  if (!response.ok) {
    throw new GenerationError(`LLM mengembalikan HTTP ${response.status}.`);
  }

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new GenerationError("Respons LLM bukan JSON.");
  }

  const content = (
    data as { choices?: { message?: { content?: unknown } }[] }
  )?.choices?.[0]?.message?.content;

  if (typeof content !== "string" || content.trim() === "") {
    throw new GenerationError("LLM tidak mengembalikan isi ide.");
  }

  return content;
}

class OutputFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OutputFormatError";
  }
}

function parseIdeas(raw: string): Idea[] {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new OutputFormatError("keluaran bukan JSON yang valid");
  }

  const result = OutputSchema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 6)
      .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
      .join("; ");
    throw new OutputFormatError(issues);
  }

  return result.data.ideas;
}

/**
 * Memanggil LLM dengan JSON Schema terstruktur. Satu retry hanya dilakukan bila
 * keluaran gagal diparsing atau gagal validasi skema.
 */
export async function generateWithLlm(
  input: GenerateArgs,
  config: LlmConfig,
): Promise<GenerateResult> {
  const baseMessages: ChatMessage[] = [
    { role: "system", content: buildSystemPrompt(input) },
    { role: "user", content: buildUserPrompt(input) },
  ];

  const firstRaw = await callModel(config, baseMessages);

  try {
    return { ideas: parseIdeas(firstRaw), model: config.model };
  } catch (error) {
    if (!(error instanceof OutputFormatError)) throw error;

    const repairMessages: ChatMessage[] = [
      ...baseMessages,
      { role: "assistant", content: firstRaw.slice(0, 4000) },
      { role: "user", content: buildRepairPrompt(error.message) },
    ];

    const secondRaw = await callModel(config, repairMessages);

    try {
      return { ideas: parseIdeas(secondRaw), model: config.model };
    } catch (secondError) {
      if (!(secondError instanceof OutputFormatError)) throw secondError;
      throw new GenerationError(
        `Keluaran model tetap tidak sesuai skema (${secondError.message}).`,
      );
    }
  }
}

/**
 * Memakai LLM bila LLM_API_KEY dan LLM_MODEL diisi. Tanpa keduanya, aplikasi
 * memakai bank aktivitas lokal agar tetap berjalan tanpa kunci API.
 */
export async function generateIdeas(
  input: GenerateArgs,
): Promise<GenerateResult> {
  const config = readLlmConfig();
  if (!config) return generateLocalIdeas(input);
  return generateWithLlm(input, config);
}
