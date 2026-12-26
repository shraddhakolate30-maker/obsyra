import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  ExecutionRecord,
  MeasurementSource,
  ResearchCitation,
  SpanOp,
  SpanStatus,
  ToolCallRecord,
  TraceSpan,
} from "../src/types/obsyra.js";

export const LATEST_SCHEMA_VERSION = 1;

const DEFAULT_DB_DIR = path.resolve(process.cwd(), "data");
const DEFAULT_DB_PATH = path.join(DEFAULT_DB_DIR, "obsyra.db");

function resolveDatabasePath(customPath?: string): string {
  const raw = (customPath ?? process.env.OBSYRA_DB_PATH ?? "").trim();
  if (!raw) return DEFAULT_DB_PATH;
  if (raw === ":memory:") return ":memory:";
  if (raw.includes("\0")) {
    throw new Error("Invalid database path: contains null byte.");
  }
  return path.resolve(raw);
}

function collectRuntimeSecrets(): string[] {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.SENTRY_DSN,
    process.env.SENTRY_AUTH_TOKEN,
  ];
  return candidates
    .map((v) => (typeof v === "string" ? v.trim() : ""))
    .filter((v) => v.length >= 8 && v !== "MY_GEMINI_API_KEY");
}

/**
 * Redacts exact matches of configured runtime secret values before persisting
 * any text or serialized JSON payload to SQLite.
 */
export function redactSecrets(value: string): string {
  const secrets = collectRuntimeSecrets();
  if (secrets.length === 0 || !value) return value;
  let cleaned = value;
  for (const secret of secrets) {
    if (cleaned.includes(secret)) {
      cleaned = cleaned.split(secret).join("[REDACTED]");
    }
  }
  return cleaned;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

interface ExecutionRow {
  id: string;
  trace_id: string;
  session_id: string;
  prompt: string;
  response: string;
  model: string;
  status: "success" | "error";
  started_at: string;
  ended_at: string;
  duration_ms: number;
  model_calls: number;
  input_tokens: number;
  output_tokens: number;
  thought_tokens: number;
  tool_use_tokens: number;
  total_tokens: number;
  token_source: MeasurementSource;
  sentry_forwarded: number;
  citations_json: string;
  error_type: string | null;
  error_message: string | null;
  error_recoverable: number | null;
}

interface ToolCallRow {
  execution_id: string;
  seq: number;
  call_id: string;
  name: string;
  arguments_json: string;
  status: "ok" | "error";
  duration_ms: number;
  result_json: string | null;
  error: string | null;
  citations_json: string | null;
}

interface TraceSpanRow {
  execution_id: string;
  seq: number;
  span_id: string;
  parent_span_id: string | null;
  trace_id: string;
  op: SpanOp;
  name: string;
  status: SpanStatus;
  started_at: string;
  ended_at: string | null;
  offset_ms: number;
  duration_ms: number;
  attributes_json: string;
  error_type: string | null;
  error_message: string | null;
}

export class ExecutionDatabase {
  private db: DatabaseSync;
  public readonly schemaVersion: number;

  constructor(customPath?: string) {
    const dbPath = resolveDatabasePath(customPath);
    if (dbPath !== ":memory:") {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec("PRAGMA busy_timeout = 5000;");
    this.schemaVersion = this.applyMigrations();
  }

  private applyMigrations(): number {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);

    const row = this.db
      .prepare("SELECT COALESCE(MAX(version), 0) AS current_version FROM schema_migrations")
      .get() as { current_version: number } | undefined;
    let currentVersion = Number(row?.current_version ?? 0);

    if (currentVersion < 1) {
      this.db.exec("BEGIN IMMEDIATE");
      try {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS executions (
            id TEXT PRIMARY KEY,
            trace_id TEXT NOT NULL,
            session_id TEXT NOT NULL,
            prompt TEXT NOT NULL,
            response TEXT NOT NULL,
            model TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('success', 'error')),
            started_at TEXT NOT NULL,
            ended_at TEXT NOT NULL,
            duration_ms INTEGER NOT NULL,
            model_calls INTEGER NOT NULL,
            input_tokens INTEGER NOT NULL DEFAULT 0,
            output_tokens INTEGER NOT NULL DEFAULT 0,
            thought_tokens INTEGER NOT NULL DEFAULT 0,
            tool_use_tokens INTEGER NOT NULL DEFAULT 0,
            total_tokens INTEGER NOT NULL DEFAULT 0,
            token_source TEXT NOT NULL CHECK(token_source IN ('api_reported', 'estimated', 'mixed')),
            sentry_forwarded INTEGER NOT NULL DEFAULT 0,
            citations_json TEXT NOT NULL DEFAULT '[]',
            error_type TEXT,
            error_message TEXT,
            error_recoverable INTEGER
          );

          CREATE TABLE IF NOT EXISTS tool_calls (
            execution_id TEXT NOT NULL,
            seq INTEGER NOT NULL,
            call_id TEXT NOT NULL,
            name TEXT NOT NULL,
            arguments_json TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('ok', 'error')),
            duration_ms INTEGER NOT NULL,
            result_json TEXT,
            error TEXT,
            citations_json TEXT,
            PRIMARY KEY (execution_id, seq),
            FOREIGN KEY (execution_id) REFERENCES executions(id) ON DELETE CASCADE
          );

          CREATE TABLE IF NOT EXISTS trace_spans (
            execution_id TEXT NOT NULL,
            seq INTEGER NOT NULL,
            span_id TEXT NOT NULL,
            parent_span_id TEXT,
            trace_id TEXT NOT NULL,
            op TEXT NOT NULL,
            name TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('ok', 'error', 'running')),
            started_at TEXT NOT NULL,
            ended_at TEXT,
            offset_ms INTEGER NOT NULL,
            duration_ms INTEGER NOT NULL,
            attributes_json TEXT NOT NULL DEFAULT '{}',
            error_type TEXT,
            error_message TEXT,
            PRIMARY KEY (execution_id, seq),
            FOREIGN KEY (execution_id) REFERENCES executions(id) ON DELETE CASCADE
          );

          CREATE INDEX IF NOT EXISTS idx_executions_started_at ON executions(started_at DESC);
          CREATE INDEX IF NOT EXISTS idx_executions_trace_id ON executions(trace_id);
          CREATE INDEX IF NOT EXISTS idx_tool_calls_execution_id ON tool_calls(execution_id);
          CREATE INDEX IF NOT EXISTS idx_trace_spans_execution_id ON trace_spans(execution_id);
        `);

        this.db
          .prepare("INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)")
          .run(1, new Date().toISOString());

        this.db.exec("COMMIT");
        currentVersion = 1;
      } catch (err) {
        this.db.exec("ROLLBACK");
        throw err;
      }
    }

    return currentVersion;
  }

  public insertExecution(record: ExecutionRecord): void {
    const insertExecStmt = this.db.prepare(`
      INSERT OR REPLACE INTO executions (
        id, trace_id, session_id, prompt, response, model, status,
        started_at, ended_at, duration_ms, model_calls,
        input_tokens, output_tokens, thought_tokens, tool_use_tokens, total_tokens, token_source,
        sentry_forwarded, citations_json, error_type, error_message, error_recoverable
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const deleteToolsStmt = this.db.prepare("DELETE FROM tool_calls WHERE execution_id = ?");
    const insertToolStmt = this.db.prepare(`
      INSERT INTO tool_calls (
        execution_id, seq, call_id, name, arguments_json, status, duration_ms, result_json, error, citations_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const deleteSpansStmt = this.db.prepare("DELETE FROM trace_spans WHERE execution_id = ?");
    const insertSpanStmt = this.db.prepare(`
      INSERT INTO trace_spans (
        execution_id, seq, span_id, parent_span_id, trace_id, op, name, status,
        started_at, ended_at, offset_ms, duration_ms, attributes_json, error_type, error_message
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    this.db.exec("BEGIN IMMEDIATE");
    try {
      insertExecStmt.run(
        record.id,
        record.traceId,
        record.sessionId,
        redactSecrets(record.prompt),
        redactSecrets(record.response),
        record.model,
        record.status,
        record.startedAt,
        record.endedAt,
        record.durationMs,
        record.modelCalls,
        record.tokens.inputTokens,
        record.tokens.outputTokens,
        record.tokens.thoughtTokens,
        record.tokens.toolUseTokens,
        record.tokens.totalTokens,
        record.tokens.source,
        record.sentryForwarded ? 1 : 0,
        redactSecrets(JSON.stringify(record.citations ?? [])),
        record.error?.type ?? null,
        record.error?.message ? redactSecrets(record.error.message) : null,
        record.error ? (record.error.recoverable ? 1 : 0) : null
      );

      deleteToolsStmt.run(record.id);
      record.toolCalls.forEach((tc, seq) => {
        insertToolStmt.run(
          record.id,
          seq,
          tc.callId,
          tc.name,
          redactSecrets(JSON.stringify(tc.arguments ?? {})),
          tc.status,
          tc.durationMs,
          tc.result !== undefined ? redactSecrets(JSON.stringify(tc.result)) : null,
          tc.error ? redactSecrets(tc.error) : null,
          tc.citations ? redactSecrets(JSON.stringify(tc.citations)) : null
        );
      });

      deleteSpansStmt.run(record.id);
      record.spans.forEach((sp, seq) => {
        insertSpanStmt.run(
          record.id,
          seq,
          sp.spanId,
          sp.parentSpanId ?? null,
          sp.traceId,
          sp.op,
          sp.name,
          sp.status,
          sp.startedAt,
          sp.endedAt ?? null,
          sp.offsetMs,
          sp.durationMs,
          redactSecrets(JSON.stringify(sp.attributes ?? {})),
          sp.error?.type ?? null,
          sp.error?.message ? redactSecrets(sp.error.message) : null
        );
      });

      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private hydrateExecutionRows(rows: ExecutionRow[]): ExecutionRecord[] {
    if (rows.length === 0) return [];
    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => "?").join(", ");

    const toolRows = this.db
      .prepare(
        `SELECT * FROM tool_calls WHERE execution_id IN (${placeholders}) ORDER BY execution_id, seq ASC`
      )
      .all(...ids) as unknown as ToolCallRow[];

    const spanRows = this.db
      .prepare(
        `SELECT * FROM trace_spans WHERE execution_id IN (${placeholders}) ORDER BY execution_id, seq ASC`
      )
      .all(...ids) as unknown as TraceSpanRow[];

    const toolsByExec = new Map<string, ToolCallRecord[]>();
    for (const tr of toolRows) {
      const list = toolsByExec.get(tr.execution_id) ?? [];
      list.push({
        callId: tr.call_id,
        name: tr.name,
        arguments: safeJsonParse<Record<string, unknown>>(tr.arguments_json, {}),
        status: tr.status,
        durationMs: tr.duration_ms,
        result: tr.result_json !== null ? safeJsonParse<unknown>(tr.result_json, null) : undefined,
        error: tr.error ?? undefined,
        citations: tr.citations_json
          ? safeJsonParse<ResearchCitation[]>(tr.citations_json, [])
          : undefined,
      });
      toolsByExec.set(tr.execution_id, list);
    }

    const spansByExec = new Map<string, TraceSpan[]>();
    for (const sr of spanRows) {
      const list = spansByExec.get(sr.execution_id) ?? [];
      list.push({
        spanId: sr.span_id,
        parentSpanId: sr.parent_span_id ?? undefined,
        traceId: sr.trace_id,
        op: sr.op,
        name: sr.name,
        status: sr.status,
        startedAt: sr.started_at,
        endedAt: sr.ended_at ?? undefined,
        offsetMs: sr.offset_ms,
        durationMs: sr.duration_ms,
        attributes: safeJsonParse<Record<string, string | number | boolean>>(
          sr.attributes_json,
          {}
        ),
        error:
          sr.error_type || sr.error_message
            ? {
                type: sr.error_type ?? "Error",
                message: sr.error_message ?? "",
              }
            : undefined,
      });
      spansByExec.set(sr.execution_id, list);
    }

    return rows.map((row) => ({
      id: row.id,
      traceId: row.trace_id,
      sessionId: row.session_id,
      prompt: row.prompt,
      response: row.response,
      model: row.model,
      status: row.status,
      startedAt: row.started_at,
      endedAt: row.ended_at,
      durationMs: row.duration_ms,
      modelCalls: row.model_calls,
      toolCalls: toolsByExec.get(row.id) ?? [],
      citations: safeJsonParse<ResearchCitation[]>(row.citations_json, []),
      tokens: {
        inputTokens: row.input_tokens,
        outputTokens: row.output_tokens,
        thoughtTokens: row.thought_tokens,
        toolUseTokens: row.tool_use_tokens,
        totalTokens: row.total_tokens,
        source: row.token_source,
      },
      spans: spansByExec.get(row.id) ?? [],
      sentryForwarded: row.sentry_forwarded === 1,
      error:
        row.error_type || row.error_message
          ? {
              type: row.error_type ?? "Error",
              message: row.error_message ?? "",
              recoverable: row.error_recoverable !== 0,
            }
          : undefined,
    }));
  }

  public listExecutions(limit?: number): ExecutionRecord[] {
    if (typeof limit === "number" && Number.isFinite(limit) && limit > 0) {
      const safeLimit = Math.min(1000, Math.trunc(limit));
      const rows = this.db
        .prepare(
          "SELECT * FROM executions ORDER BY started_at DESC, rowid DESC LIMIT ?"
        )
        .all(safeLimit) as unknown as ExecutionRow[];
      return this.hydrateExecutionRows(rows);
    }
    const rows = this.db
      .prepare("SELECT * FROM executions ORDER BY started_at DESC, rowid DESC")
      .all() as unknown as ExecutionRow[];
    return this.hydrateExecutionRows(rows);
  }

  public getExecutionById(id: string): ExecutionRecord | undefined {
    const row = this.db
      .prepare("SELECT * FROM executions WHERE id = ?")
      .get(id) as unknown as ExecutionRow | undefined;
    if (!row) return undefined;
    return this.hydrateExecutionRows([row])[0];
  }

  public countExecutions(): number {
    const row = this.db
      .prepare("SELECT COUNT(*) AS cnt FROM executions")
      .get() as { cnt: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  public clearExecutions(): void {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      this.db.exec("DELETE FROM executions");
      this.db.exec("COMMIT");
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  public close(): void {
    this.db.close();
  }
}
