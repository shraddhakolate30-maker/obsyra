import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  clearExecutions,
  closeExecutionStore,
  computeAnalyticsSummary,
  getExecutionById,
  getExecutionStorageStatus,
  initExecutionStore,
  listExecutions,
  recordExecution,
} from "../executionStore.js";
import type { ExecutionRecord } from "../../src/types/obsyra.js";

function makeSampleRecord(overrides: Partial<ExecutionRecord> = {}): ExecutionRecord {
  const id = overrides.id ?? "exec_000000000001";
  const traceId = overrides.traceId ?? "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  return {
    id,
    traceId,
    sessionId: "sess_test_1234",
    prompt: "Calculate (10 + 5) * 2 and check UTC time",
    response: "The result is 30.",
    model: "gemini-helium",
    status: "success",
    startedAt: "2026-12-26T10:00:00.000Z",
    endedAt: "2026-12-26T10:00:02.500Z",
    durationMs: 2500,
    modelCalls: 2,
    toolCalls: [
      {
        callId: "call_1",
        name: "calculator",
        arguments: { expression: "(10 + 5) * 2" },
        status: "ok",
        durationMs: 4,
        result: { result: 30, formatted: "30" },
      },
      {
        callId: "call_2",
        name: "get_current_datetime",
        arguments: { timezone: "UTC" },
        status: "ok",
        durationMs: 2,
        result: { timezone: "UTC" },
      },
    ],
    citations: [{ title: "Example Source", url: "https://example.com" }],
    tokens: {
      inputTokens: 120,
      outputTokens: 45,
      thoughtTokens: 10,
      toolUseTokens: 5,
      totalTokens: 175,
      source: "api_reported",
    },
    spans: [
      {
        spanId: "span_root_000001",
        traceId,
        op: "gen_ai.invoke_agent",
        name: "obsyra.agent.run",
        status: "ok",
        startedAt: "2026-12-26T10:00:00.000Z",
        endedAt: "2026-12-26T10:00:02.500Z",
        offsetMs: 0,
        durationMs: 2500,
        attributes: { "gen_ai.agent.name": "OBSYRA", "obsyra.model_calls": 2 },
      },
      {
        spanId: "span_tool_000001",
        parentSpanId: "span_root_000001",
        traceId,
        op: "gen_ai.execute_tool",
        name: "tool.calculator",
        status: "ok",
        startedAt: "2026-12-26T10:00:01.000Z",
        endedAt: "2026-12-26T10:00:01.004Z",
        offsetMs: 1000,
        durationMs: 4,
        attributes: { "gen_ai.tool.name": "calculator" },
      },
    ],
    sentryForwarded: true,
    ...overrides,
  };
}

describe("SQLite Execution Persistence", () => {
  let tmpDir: string;
  let dbPath: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "obsyra-sqlite-test-"));
    dbPath = path.join(tmpDir, "obsyra-test.db");
    const status = initExecutionStore(dbPath);
    assert.equal(status.engine, "sqlite");
    assert.equal(status.persistent, true);
    assert.equal(status.schemaVersion, 1);
    assert.equal(status.recordCount, 0);
  });

  afterEach(() => {
    closeExecutionStore();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("saves and retrieves a full execution record with tools, citations, and spans", () => {
    const sample = makeSampleRecord();
    recordExecution(sample);

    const loaded = getExecutionById(sample.id);
    assert.ok(loaded);
    assert.equal(loaded.id, sample.id);
    assert.equal(loaded.traceId, sample.traceId);
    assert.equal(loaded.status, "success");
    assert.equal(loaded.durationMs, 2500);
    assert.equal(loaded.sentryForwarded, true);
    assert.deepEqual(loaded.tokens, sample.tokens);
    assert.equal(loaded.toolCalls.length, 2);
    assert.equal(loaded.toolCalls[0].name, "calculator");
    assert.equal(loaded.citations.length, 1);
    assert.equal(loaded.spans.length, 2);
    assert.equal(loaded.spans[1].parentSpanId, sample.spans[0].spanId);
  });

  it("restores execution history and analytics across simulated server restarts", () => {
    const okRun = makeSampleRecord({
      id: "exec_000000000001",
      startedAt: "2026-12-26T10:00:00.000Z",
      durationMs: 2000,
      status: "success",
      sentryForwarded: true,
    });
    const failedRun = makeSampleRecord({
      id: "exec_000000000002",
      traceId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
      startedAt: "2026-12-26T10:05:00.000Z",
      durationMs: 4000,
      status: "error",
      sentryForwarded: false,
      tokens: {
        inputTokens: 80,
        outputTokens: 20,
        thoughtTokens: 0,
        toolUseTokens: 0,
        totalTokens: 100,
        source: "estimated",
      },
      toolCalls: [
        {
          callId: "call_err",
          name: "calculator",
          arguments: { expression: "500 / 0" },
          status: "error",
          durationMs: 1,
          error: "Division by zero is not permitted.",
        },
      ],
      spans: [
        {
          spanId: "span_err_root",
          traceId: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
          op: "gen_ai.invoke_agent",
          name: "obsyra.agent.run",
          status: "error",
          startedAt: "2026-12-26T10:05:00.000Z",
          endedAt: "2026-12-26T10:05:04.000Z",
          offsetMs: 0,
          durationMs: 4000,
          attributes: {},
          error: { type: "ToolError", message: "Division by zero" },
        },
      ],
      error: {
        type: "AgentExecutionError",
        message: "Division by zero is not permitted.",
        recoverable: true,
      },
    });

    recordExecution(okRun);
    recordExecution(failedRun);

    // Simulate full server shutdown & restart by closing and reopening the same DB file
    closeExecutionStore();
    const restartedStatus = initExecutionStore(dbPath);
    assert.equal(restartedStatus.engine, "sqlite");
    assert.equal(restartedStatus.persistent, true);
    assert.equal(restartedStatus.recordCount, 2);

    const list = listExecutions();
    assert.equal(list.length, 2);
    // Ordered newest-first
    assert.equal(list[0].id, failedRun.id);
    assert.equal(list[1].id, okRun.id);
    assert.equal(list[0].error?.message, "Division by zero is not permitted.");
    assert.equal(list[0].toolCalls[0].status, "error");
    assert.equal(list[0].spans[0].status, "error");

    const analytics = computeAnalyticsSummary();
    assert.equal(analytics.totalExecutions, 2);
    assert.equal(analytics.successfulExecutions, 1);
    assert.equal(analytics.failedExecutions, 1);
    assert.equal(analytics.successRatePct, 50);
    assert.equal(analytics.avgResponseTimeMs, 3000);
    assert.equal(analytics.totalTokens, 275);
    assert.equal(analytics.apiReportedTokens, 175);
    assert.equal(analytics.estimatedTokens, 100);
    assert.equal(analytics.sentryStatus.forwardedCount, 1);
    assert.equal(analytics.storageStatus?.persistent, true);

    const calcTool = analytics.toolUsageBreakdown.find((t) => t.name === "calculator");
    assert.ok(calcTool);
    assert.equal(calcTool.calls, 2);
    assert.equal(calcTool.errors, 1);
  });

  it("clears all persisted executions and cascades tool/span rows", () => {
    recordExecution(makeSampleRecord());
    assert.equal(listExecutions().length, 1);

    clearExecutions();
    assert.equal(listExecutions().length, 0);
    assert.equal(computeAnalyticsSummary().totalExecutions, 0);

    // Reopen to confirm deletion persisted to disk
    closeExecutionStore();
    const status = initExecutionStore(dbPath);
    assert.equal(status.recordCount, 0);
    assert.equal(listExecutions().length, 0);
  });

  it("redacts configured runtime secret values before persisting to SQLite", () => {
    const fakeKey = "TEST_FAKE_GEMINI_KEY_123456";
    const fakeDsn = "https://abc1234567890@o123.ingest.sentry.io/456789";
    const prevKey = process.env.GEMINI_API_KEY;
    const prevDsn = process.env.SENTRY_DSN;

    process.env.GEMINI_API_KEY = fakeKey;
    process.env.SENTRY_DSN = fakeDsn;
    try {
      recordExecution(
        makeSampleRecord({
          id: "exec_000000000099",
          prompt: `Do not store ${fakeKey}`,
          response: `DSN was ${fakeDsn}`,
        })
      );

      const loaded = getExecutionById("exec_000000000099");
      assert.ok(loaded);
      assert.ok(!loaded.prompt.includes(fakeKey));
      assert.ok(loaded.prompt.includes("[REDACTED]"));
      assert.ok(!loaded.response.includes(fakeDsn));
      assert.ok(loaded.response.includes("[REDACTED]"));
    } finally {
      if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = prevKey;
      if (prevDsn === undefined) delete process.env.SENTRY_DSN;
      else process.env.SENTRY_DSN = prevDsn;
    }
  });

  it("degrades gracefully to in-memory fallback when database path cannot be opened", () => {
    closeExecutionStore();
    // Point SQLite at a path where a regular file exists as parent directory
    const blockerFile = path.join(tmpDir, "not-a-dir");
    fs.writeFileSync(blockerFile, "blocker");
    const badDbPath = path.join(blockerFile, "obsyra.db");

    const status = initExecutionStore(badDbPath);
    assert.equal(status.engine, "memory-fallback");
    assert.equal(status.persistent, false);
    assert.ok(status.error);

    // Saving and reading must still work without throwing
    const sample = makeSampleRecord({ id: "exec_000000000077" });
    recordExecution(sample);
    assert.equal(listExecutions().length, 1);
    assert.equal(getExecutionById(sample.id)?.id, sample.id);
    assert.equal(computeAnalyticsSummary().totalExecutions, 1);
  });
});
