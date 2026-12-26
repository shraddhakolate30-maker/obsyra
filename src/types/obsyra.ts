export type SpanOp =
  | "gen_ai.invoke_agent"
  | "gen_ai.chat"
  | "gen_ai.execute_tool";

export type SpanStatus = "ok" | "error" | "running";

export type MeasurementSource = "api_reported" | "estimated" | "mixed";

export interface TokenUsageMetrics {
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  toolUseTokens: number;
  totalTokens: number;
  source: MeasurementSource;
}

export interface TraceSpan {
  spanId: string;
  parentSpanId?: string;
  traceId: string;
  op: SpanOp;
  name: string;
  status: SpanStatus;
  startedAt: string;
  endedAt?: string;
  offsetMs: number;
  durationMs: number;
  attributes: Record<string, string | number | boolean>;
  error?: {
    type: string;
    message: string;
  };
}

export interface ResearchCitation {
  title: string;
  url: string;
}

export interface ToolCallRecord {
  callId: string;
  name: string;
  arguments: Record<string, unknown>;
  status: "ok" | "error";
  durationMs: number;
  result?: unknown;
  error?: string;
  citations?: ResearchCitation[];
}

export interface ExecutionRecord {
  id: string;
  traceId: string;
  sessionId: string;
  prompt: string;
  response: string;
  model: string;
  status: "success" | "error";
  startedAt: string;
  endedAt: string;
  durationMs: number;
  modelCalls: number;
  toolCalls: ToolCallRecord[];
  citations: ResearchCitation[];
  tokens: TokenUsageMetrics;
  spans: TraceSpan[];
  sentryForwarded: boolean;
  error?: {
    type: string;
    message: string;
    recoverable: boolean;
  };
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  executionId?: string;
  status?: "running" | "success" | "error";
  toolCalls?: ToolCallRecord[];
  citations?: ResearchCitation[];
  tokens?: TokenUsageMetrics;
  durationMs?: number;
  error?: string;
}

export interface StorageStatus {
  engine: "sqlite" | "memory-fallback";
  persistent: boolean;
  schemaVersion: number;
  recordCount: number;
  error?: string;
}

export interface AnalyticsSummary {
  totalExecutions: number;
  successfulExecutions: number;
  failedExecutions: number;
  successRatePct: number;
  avgResponseTimeMs: number;
  p95ResponseTimeMs: number;
  totalTokens: number;
  apiReportedTokens: number;
  estimatedTokens: number;
  inputTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  toolUsageBreakdown: Array<{
    name: string;
    calls: number;
    errors: number;
    avgDurationMs: number;
  }>;
  recentLatencySeries: Array<{
    id: string;
    timestamp: string;
    durationMs: number;
    status: "success" | "error";
    tokens: number;
  }>;
  sentryStatus: {
    dsnConfigured: boolean;
    environment: string;
    sdkPackage: string;
    forwardedCount: number;
  };
  geminiStatus: {
    apiKeyConfigured: boolean;
    activeModel: string;
  };
  storageStatus?: StorageStatus;
}

export interface AgentStreamEvent {
  type:
    | "execution.started"
    | "status.update"
    | "span.started"
    | "span.completed"
    | "tool.started"
    | "tool.completed"
    | "execution.completed"
    | "execution.error";
  timestamp: string;
  executionId: string;
  traceId: string;
  stage?: string;
  detail?: string;
  span?: TraceSpan;
  toolCall?: ToolCallRecord;
  execution?: ExecutionRecord;
  error?: string;
}

export interface BlueprintFile {
  path: string;
  directory: string;
  title: string;
  purpose: string;
  language: string;
  stepNumber: number;
  content: string;
}

export interface BlueprintGuideStep {
  stepNumber: number;
  title: string;
  summary: string;
  files: string[];
  commands: string[];
  verification: string;
}
