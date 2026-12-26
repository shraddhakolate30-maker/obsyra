import * as Sentry from "@sentry/node";
import crypto from "crypto";
import type { SpanOp, TraceSpan } from "../src/types/obsyra.js";

let initialized = false;
let dsnConfigured = false;

export function isValidSentryDsn(raw: string | undefined): raw is string {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    const validScheme = parsed.protocol === "https:" || parsed.protocol === "http:";
    const hasPublicKey = Boolean(parsed.username);
    const hasHost = Boolean(parsed.hostname);
    const hasNumericProjectId = /\/\d+$/.test(parsed.pathname);
    return validScheme && hasPublicKey && hasHost && hasNumericProjectId;
  } catch {
    return false;
  }
}

export function initSentryObservability(): void {
  if (initialized) return;
  initialized = true;

  const dsn = process.env.SENTRY_DSN?.trim();
  const environment = process.env.SENTRY_ENVIRONMENT?.trim() || "development";

  if (isValidSentryDsn(dsn)) {
    Sentry.init({
      dsn,
      environment,
      tracesSampleRate: 1.0,
      release: "obsyra-agent@1.0.0",
    });
    dsnConfigured = true;
  } else {
    dsnConfigured = false;
  }
}

export function getSentryRuntimeStatus() {
  return {
    dsnConfigured,
    environment: process.env.SENTRY_ENVIRONMENT?.trim() || "development",
    sdkPackage: "@sentry/node",
  };
}

export function generateTraceId(): string {
  return crypto.randomBytes(16).toString("hex");
}

export function generateSpanId(): string {
  return crypto.randomBytes(8).toString("hex");
}

export interface TraceCollector {
  traceId: string;
  rootStartedAtMs: number;
  spans: TraceSpan[];
  sentryForwarded: boolean;
  onSpanEvent?: (phase: "started" | "completed", span: TraceSpan) => void;
}

export function createTraceCollector(
  onSpanEvent?: (phase: "started" | "completed", span: TraceSpan) => void
): TraceCollector {
  return {
    traceId: generateTraceId(),
    rootStartedAtMs: performance.now(),
    spans: [],
    sentryForwarded: dsnConfigured,
    onSpanEvent,
  };
}

export async function runTracedSpan<T>(
  collector: TraceCollector,
  options: {
    op: SpanOp;
    name: string;
    parentSpanId?: string;
    attributes?: Record<string, string | number | boolean>;
  },
  fn: (span: TraceSpan) => Promise<T>
): Promise<T> {
  const spanId = generateSpanId();
  const startPerf = performance.now();
  const startedAt = new Date().toISOString();
  const offsetMs = Math.max(0, Math.round(startPerf - collector.rootStartedAtMs));

  const spanRecord: TraceSpan = {
    spanId,
    parentSpanId: options.parentSpanId,
    traceId: collector.traceId,
    op: options.op,
    name: options.name,
    status: "running",
    startedAt,
    offsetMs,
    durationMs: 0,
    attributes: {
      "gen_ai.system": "gcp.gemini",
      ...(options.attributes ?? {}),
    },
  };

  collector.spans.push(spanRecord);
  collector.onSpanEvent?.("started", { ...spanRecord });

  const execute = async (): Promise<T> => {
    try {
      const result = await fn(spanRecord);
      const endPerf = performance.now();
      spanRecord.durationMs = Math.max(1, Math.round(endPerf - startPerf));
      spanRecord.endedAt = new Date().toISOString();
      spanRecord.status = "ok";
      collector.onSpanEvent?.("completed", { ...spanRecord });
      return result;
    } catch (err) {
      const endPerf = performance.now();
      const errorObj = err instanceof Error ? err : new Error(String(err));
      spanRecord.durationMs = Math.max(1, Math.round(endPerf - startPerf));
      spanRecord.endedAt = new Date().toISOString();
      spanRecord.status = "error";
      spanRecord.error = {
        type: errorObj.name || "Error",
        message: errorObj.message,
      };
      if (dsnConfigured) {
        Sentry.captureException(errorObj, {
          tags: {
            "obsyra.span_op": options.op,
            "obsyra.trace_id": collector.traceId,
          },
          extra: spanRecord.attributes,
        });
      }
      collector.onSpanEvent?.("completed", { ...spanRecord });
      throw errorObj;
    }
  };

  if (dsnConfigured) {
    return Sentry.startSpan(
      {
        op: options.op,
        name: options.name,
        attributes: spanRecord.attributes,
      },
      async (sentrySpan) => {
        try {
          const result = await execute();
          for (const [key, val] of Object.entries(spanRecord.attributes)) {
            sentrySpan.setAttribute(key, val);
          }
          sentrySpan.setStatus({ code: 1, message: "ok" });
          return result;
        } catch (err) {
          sentrySpan.setStatus({
            code: 2,
            message: err instanceof Error ? err.message : "error",
          });
          throw err;
        }
      }
    );
  }

  return execute();
}

export async function flushSentryIfEnabled(): Promise<void> {
  if (dsnConfigured) {
    try {
      await Sentry.flush(1500);
    } catch {
      // Never block user response on telemetry flush timeout
    }
  }
}
