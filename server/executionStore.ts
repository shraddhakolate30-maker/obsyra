import type {
  AnalyticsSummary,
  ExecutionRecord,
  StorageStatus,
} from "../src/types/obsyra.js";
import { getSentryRuntimeStatus } from "./sentryTracing.js";
import { isGeminiConfigured, OBSYRA_MODEL } from "./geminiClient.js";
import { ExecutionDatabase, LATEST_SCHEMA_VERSION } from "./database.js";

const MAX_MEMORY_FALLBACK_RECORDS = 200;
const DEFAULT_LIST_LIMIT = 200;

let database: ExecutionDatabase | null = null;
let lastStorageError: string | undefined;
const memoryFallback: ExecutionRecord[] = [];

function formatStorageError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Initializes SQLite storage and schema migrations.
 * Safe to call on server startup; if SQLite cannot be opened, OBSYRA degrades
 * gracefully to in-memory storage instead of crashing the agent server.
 */
export function initExecutionStore(customDbPath?: string): StorageStatus {
  closeExecutionStore();
  memoryFallback.length = 0;
  lastStorageError = undefined;

  try {
    database = new ExecutionDatabase(customDbPath);
  } catch (err) {
    database = null;
    lastStorageError = formatStorageError(err);
    console.error(
      `[OBSYRA] SQLite initialization failed (${lastStorageError}); falling back to in-memory storage.`
    );
  }

  return getExecutionStorageStatus();
}

export function closeExecutionStore(): void {
  if (database) {
    try {
      database.close();
    } catch {
      // Ignore close errors during shutdown or test teardown
    }
    database = null;
  }
}

function ensureDatabaseInitialized(): void {
  if (!database && !lastStorageError) {
    initExecutionStore();
  }
}

function recordInMemoryFallback(record: ExecutionRecord): void {
  const existingIdx = memoryFallback.findIndex((item) => item.id === record.id);
  if (existingIdx !== -1) {
    memoryFallback.splice(existingIdx, 1);
  }
  memoryFallback.unshift(record);
  if (memoryFallback.length > MAX_MEMORY_FALLBACK_RECORDS) {
    memoryFallback.length = MAX_MEMORY_FALLBACK_RECORDS;
  }
}

export function getExecutionStorageStatus(): StorageStatus {
  ensureDatabaseInitialized();
  if (database) {
    try {
      return {
        engine: "sqlite",
        persistent: true,
        schemaVersion: database.schemaVersion,
        recordCount: database.countExecutions(),
        error: lastStorageError,
      };
    } catch (err) {
      lastStorageError = formatStorageError(err);
    }
  }

  return {
    engine: "memory-fallback",
    persistent: false,
    schemaVersion: LATEST_SCHEMA_VERSION,
    recordCount: memoryFallback.length,
    error: lastStorageError,
  };
}

export function recordExecution(record: ExecutionRecord): void {
  ensureDatabaseInitialized();
  if (database) {
    try {
      database.insertExecution(record);
      lastStorageError = undefined;
      return;
    } catch (err) {
      lastStorageError = formatStorageError(err);
      console.error(
        `[OBSYRA] Failed to persist execution ${record.id} to SQLite (${lastStorageError}); keeping in memory.`
      );
    }
  }
  recordInMemoryFallback(record);
}

function readAllExecutionsForAnalytics(): ExecutionRecord[] {
  ensureDatabaseInitialized();
  if (database) {
    try {
      return database.listExecutions();
    } catch (err) {
      lastStorageError = formatStorageError(err);
      console.error(
        `[OBSYRA] Failed to read executions from SQLite (${lastStorageError}); using in-memory fallback.`
      );
    }
  }
  return [...memoryFallback];
}

export function listExecutions(limit = DEFAULT_LIST_LIMIT): ExecutionRecord[] {
  ensureDatabaseInitialized();
  if (database) {
    try {
      return database.listExecutions(limit);
    } catch (err) {
      lastStorageError = formatStorageError(err);
      console.error(
        `[OBSYRA] Failed to list executions from SQLite (${lastStorageError}); using in-memory fallback.`
      );
    }
  }
  return memoryFallback.slice(0, limit);
}

export function getExecutionById(id: string): ExecutionRecord | undefined {
  ensureDatabaseInitialized();
  if (database) {
    try {
      return database.getExecutionById(id);
    } catch (err) {
      lastStorageError = formatStorageError(err);
      console.error(
        `[OBSYRA] Failed to load execution ${id} from SQLite (${lastStorageError}); checking in-memory fallback.`
      );
    }
  }
  return memoryFallback.find((item) => item.id === id);
}

export function clearExecutions(): void {
  ensureDatabaseInitialized();
  if (database) {
    try {
      database.clearExecutions();
      lastStorageError = undefined;
    } catch (err) {
      lastStorageError = formatStorageError(err);
      console.error(
        `[OBSYRA] Failed to clear executions in SQLite (${lastStorageError}).`
      );
    }
  }
  memoryFallback.length = 0;
}

export function computeAnalyticsSummary(): AnalyticsSummary {
  const executions = readAllExecutionsForAnalytics();
  const totalExecutions = executions.length;
  const successfulExecutions = executions.filter((e) => e.status === "success").length;
  const failedExecutions = executions.filter((e) => e.status === "error").length;
  const successRatePct =
    totalExecutions > 0 ? Math.round((successfulExecutions / totalExecutions) * 1000) / 10 : 0;

  const durations = executions.map((e) => e.durationMs).sort((a, b) => a - b);
  const avgResponseTimeMs =
    durations.length > 0
      ? Math.round(durations.reduce((acc, d) => acc + d, 0) / durations.length)
      : 0;
  const p95Index =
    durations.length > 0
      ? Math.min(durations.length - 1, Math.floor(durations.length * 0.95))
      : 0;
  const p95ResponseTimeMs = durations.length > 0 ? durations[p95Index] : 0;

  let totalTokens = 0;
  let apiReportedTokens = 0;
  let estimatedTokens = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let thoughtTokens = 0;
  let forwardedCount = 0;

  const toolMap = new Map<string, { calls: number; errors: number; totalMs: number }>();

  for (const exec of executions) {
    totalTokens += exec.tokens.totalTokens;
    inputTokens += exec.tokens.inputTokens;
    outputTokens += exec.tokens.outputTokens;
    thoughtTokens += exec.tokens.thoughtTokens;

    if (exec.tokens.source === "api_reported") {
      apiReportedTokens += exec.tokens.totalTokens;
    } else if (exec.tokens.source === "estimated") {
      estimatedTokens += exec.tokens.totalTokens;
    } else {
      // Mixed: count conservatively as estimated unless fully api_reported
      estimatedTokens += exec.tokens.totalTokens;
    }

    if (exec.sentryForwarded) {
      forwardedCount += 1;
    }

    for (const tc of exec.toolCalls) {
      const existing = toolMap.get(tc.name) ?? { calls: 0, errors: 0, totalMs: 0 };
      existing.calls += 1;
      if (tc.status === "error") existing.errors += 1;
      existing.totalMs += tc.durationMs;
      toolMap.set(tc.name, existing);
    }
  }

  const toolUsageBreakdown = Array.from(toolMap.entries())
    .map(([name, stats]) => ({
      name,
      calls: stats.calls,
      errors: stats.errors,
      avgDurationMs: stats.calls > 0 ? Math.round(stats.totalMs / stats.calls) : 0,
    }))
    .sort((a, b) => b.calls - a.calls);

  const recentLatencySeries = executions
    .slice(0, 20)
    .reverse()
    .map((exec) => ({
      id: exec.id,
      timestamp: exec.startedAt,
      durationMs: exec.durationMs,
      status: exec.status,
      tokens: exec.tokens.totalTokens,
    }));

  const sentryRuntime = getSentryRuntimeStatus();

  return {
    totalExecutions,
    successfulExecutions,
    failedExecutions,
    successRatePct,
    avgResponseTimeMs,
    p95ResponseTimeMs,
    totalTokens,
    apiReportedTokens,
    estimatedTokens,
    inputTokens,
    outputTokens,
    thoughtTokens,
    toolUsageBreakdown,
    recentLatencySeries,
    sentryStatus: {
      dsnConfigured: sentryRuntime.dsnConfigured,
      environment: sentryRuntime.environment,
      sdkPackage: sentryRuntime.sdkPackage,
      forwardedCount,
    },
    geminiStatus: {
      apiKeyConfigured: isGeminiConfigured(),
      activeModel: OBSYRA_MODEL,
    },
    storageStatus: getExecutionStorageStatus(),
  };
}
