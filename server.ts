import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { createServer as createViteServer } from "vite";
import { initSentryObservability } from "./server/sentryTracing.js";
import { clearSessionHistory, runObsyraAgent } from "./server/agentRunner.js";
import {
  clearExecutions,
  closeExecutionStore,
  computeAnalyticsSummary,
  getExecutionById,
  getExecutionStorageStatus,
  initExecutionStore,
  listExecutions,
} from "./server/executionStore.js";
import { getPythonBlueprintPayload } from "./server/pythonBlueprint.js";

initSentryObservability();
initExecutionStore();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SESSION_ID_RE = /^[a-zA-Z0-9_-]{4,64}$/;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  // Health & environment status (never exposes secret values or file paths)
  app.get("/api/health", (_req, res) => {
    const summary = computeAnalyticsSummary();
    res.json({
      status: "ok",
      product: "OBSYRA",
      geminiConfigured: summary.geminiStatus.apiKeyConfigured,
      activeModel: summary.geminiStatus.activeModel,
      sentryDsnConfigured: summary.sentryStatus.dsnConfigured,
      sentryEnvironment: summary.sentryStatus.environment,
      storage: summary.storageStatus ?? getExecutionStorageStatus(),
    });
  });

  // Live SSE streaming agent execution endpoint
  app.post("/api/agent/run-stream", async (req, res) => {
    const rawPrompt = typeof req.body?.prompt === "string" ? req.body.prompt.trim() : "";
    const rawSessionId =
      typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "default_session";

    if (!rawPrompt) {
      res.status(400).json({ error: "Please enter a non-empty prompt." });
      return;
    }
    if (rawPrompt.length > 12_000) {
      res.status(400).json({ error: "Prompt exceeds 12,000 character limit." });
      return;
    }
    if (!SESSION_ID_RE.test(rawSessionId)) {
      res.status(400).json({ error: "Invalid session identifier format." });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();

    let closed = false;
    res.on("close", () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const heartbeat = setInterval(() => {
      if (!closed && !res.writableEnded) {
        res.write(": heartbeat\n\n");
      }
    }, 10_000);

    const sendEvent = (payload: unknown) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      await runObsyraAgent({
        prompt: rawPrompt,
        sessionId: rawSessionId,
        onEvent: (event) => sendEvent(event),
      });
    } catch (err) {
      sendEvent({
        type: "execution.error",
        timestamp: new Date().toISOString(),
        error: err instanceof Error ? err.message : "Unexpected agent error.",
      });
    } finally {
      clearInterval(heartbeat);
      if (!closed && !res.writableEnded) {
        res.end();
      }
    }
  });

  // Reset conversation memory for a session
  app.post("/api/agent/reset", (req, res) => {
    const rawSessionId =
      typeof req.body?.sessionId === "string" ? req.body.sessionId.trim() : "";
    if (!SESSION_ID_RE.test(rawSessionId)) {
      res.status(400).json({ error: "Invalid session identifier." });
      return;
    }
    clearSessionHistory(rawSessionId);
    res.json({ ok: true });
  });

  // Real analytics summary (zero fabricated data)
  app.get("/api/analytics", (_req, res) => {
    res.json(computeAnalyticsSummary());
  });

  // Execution history list (loaded from SQLite when available)
  app.get("/api/executions", (_req, res) => {
    res.json({
      executions: listExecutions(),
      storage: getExecutionStorageStatus(),
    });
  });

  // Single execution trace detail
  app.get("/api/executions/:id", (req, res) => {
    const id = String(req.params.id || "").trim();
    if (!/^exec_[a-f0-9]{12}$/.test(id)) {
      res.status(400).json({ error: "Invalid execution ID format." });
      return;
    }
    const exec = getExecutionById(id);
    if (!exec) {
      res.status(404).json({ error: "Execution record not found." });
      return;
    }
    res.json(exec);
  });

  // Clear recorded session executions
  app.delete("/api/executions", (_req, res) => {
    clearExecutions();
    res.json({ ok: true });
  });

  // Complete Python + Streamlit + Gemini + Sentry blueprint & step-by-step guide
  app.get("/api/blueprint", (_req, res) => {
    res.json(getPythonBlueprintPayload());
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const PORT = 3000;
  const server = app.listen(PORT, "0.0.0.0", () => {
    const storage = getExecutionStorageStatus();
    console.log(
      `OBSYRA server running at http://0.0.0.0:${PORT} (storage: ${storage.engine}${
        storage.persistent ? `, v${storage.schemaVersion}, ${storage.recordCount} records` : ""
      })`
    );
  });

  const handleShutdown = () => {
    server.close(() => {
      closeExecutionStore();
      process.exit(0);
    });
    // Ensure clean exit even if keep-alive sockets linger
    setTimeout(() => {
      closeExecutionStore();
      process.exit(0);
    }, 2000).unref();
  };
  process.once("SIGINT", handleShutdown);
  process.once("SIGTERM", handleShutdown);
}

startServer().catch((err) => {
  closeExecutionStore();
  console.error("Failed to start OBSYRA server:", err);
  process.exit(1);
});
