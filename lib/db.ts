import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  IdeaSchema,
  type Duration,
  type Idea,
  type Level,
} from "./schema";

export type DbRow = Record<string, unknown>;

export interface Db {
  query<T extends DbRow = DbRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<T[]>;
}

async function loadMigration(): Promise<string> {
  return readFile(
    path.join(process.cwd(), "db", "migrations", "0001_init.sql"),
    "utf8",
  );
}

async function runMigration(db: Db): Promise<void> {
  const sql = await loadMigration();
  const statements = sql
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  for (const statement of statements) {
    await db.query(statement);
  }
}

async function createDb(): Promise<Db> {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    const { default: postgres } = await import("postgres");
    const sql = postgres(databaseUrl, {
      max: 3,
      idle_timeout: 20,
      prepare: false,
    });

    return {
      async query<T extends DbRow = DbRow>(
        text: string,
        params: readonly unknown[] = [],
      ): Promise<T[]> {
        const rows = await sql.unsafe(text, [...params] as never[]);
        return rows as unknown as T[];
      },
    };
  }

  const configuredDir = process.env.PGLITE_DIR?.trim();
  if (process.env.NODE_ENV === "production" && !configuredDir) {
    throw new Error(
      "DATABASE_URL wajib diisi di produksi (atau PGLITE_DIR untuk mode lokal).",
    );
  }

  // shortcut: PGlite lokal cukup untuk satu proses dev; produksi tetap butuh Postgres.
  const { PGlite } = await import("@electric-sql/pglite");
  const dataDir = configuredDir || path.join(process.cwd(), ".data", "pglite");
  if (!dataDir.includes("://")) {
    await mkdir(path.dirname(dataDir), { recursive: true });
  }
  const pg = new PGlite(dataDir);
  await pg.waitReady;

  return {
    async query<T extends DbRow = DbRow>(
      text: string,
      params: readonly unknown[] = [],
    ): Promise<T[]> {
      const result = await pg.query<T>(text, [...params]);
      return result.rows;
    },
  };
}

const globalForDb = globalThis as unknown as {
  __bukakelasDb?: Promise<Db>;
};

export function getDb(): Promise<Db> {
  if (!globalForDb.__bukakelasDb) {
    globalForDb.__bukakelasDb = (async () => {
      const db = await createDb();
      await runMigration(db);
      return db;
    })().catch((error) => {
      globalForDb.__bukakelasDb = undefined;
      throw error;
    });
  }

  return globalForDb.__bukakelasDb;
}

const StoredIdeasSchema = z.array(IdeaSchema).length(3);

function parseStoredIdeas(value: unknown): Idea[] {
  const decoded = typeof value === "string" ? JSON.parse(value) : value;
  return StoredIdeasSchema.parse(decoded);
}

export type StoredActivitySet = {
  id: string;
  ideas: Idea[];
};

export async function findCachedSet(
  db: Db,
  cacheKey: string,
  ttlDays: number,
): Promise<StoredActivitySet | null> {
  const rows = await db.query<{ id: string; ideas: unknown }>(
    `select id, ideas
     from activity_sets
     where cache_key = $1
       and created_at > now() - make_interval(days => $2)
     order by created_at desc
     limit 1`,
    [cacheKey, ttlDays],
  );

  const row = rows[0];
  if (!row) return null;

  return { id: row.id, ideas: parseStoredIdeas(row.ideas) };
}

export async function findPreviousTitles(
  db: Db,
  cacheKey: string,
): Promise<string[]> {
  const rows = await db.query<{ ideas: unknown }>(
    `select ideas
     from activity_sets
     where cache_key = $1
     order by created_at desc
     limit 1`,
    [cacheKey],
  );

  const row = rows[0];
  if (!row) return [];

  return parseStoredIdeas(row.ideas).map((idea) => idea.title);
}

export type NewActivitySet = {
  cacheKey: string;
  subject: string;
  level: Level;
  duration: Duration;
  ideas: Idea[];
  model: string;
};

export async function insertActivitySet(
  db: Db,
  input: NewActivitySet,
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into activity_sets
       (cache_key, subject, level, duration_min, ideas, model)
     values ($1, $2, $3, $4, $5::jsonb, $6)
     returning id`,
    [
      input.cacheKey,
      input.subject,
      input.level,
      input.duration,
      JSON.stringify(input.ideas),
      input.model,
    ],
  );

  const row = rows[0];
  if (!row) throw new Error("Gagal menyimpan set aktivitas.");
  return row.id;
}
