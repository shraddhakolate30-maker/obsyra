import React, { useState } from "react";
import { ChevronDown, ChevronRight, AlertTriangle } from "lucide-react";
import type { TraceSpan } from "../types/obsyra";

interface SpanWaterfallProps {
  spans: TraceSpan[];
  totalDurationMs: number;
  compact?: boolean;
}

function getOpBarClass(op: TraceSpan["op"], status: TraceSpan["status"]): string {
  if (status === "error") return "mono-error-stripe border border-[#A0A0A0]";
  switch (op) {
    case "gen_ai.invoke_agent":
      return "bg-[#FFFFFF]";
    case "gen_ai.chat":
      return "bg-[#A0A0A0]";
    case "gen_ai.execute_tool":
      return "bg-[#525252]";
    default:
      return "bg-[#707070]";
  }
}

function getOpLabel(op: TraceSpan["op"]): string {
  switch (op) {
    case "gen_ai.invoke_agent":
      return "Agent";
    case "gen_ai.chat":
      return "Gemini";
    case "gen_ai.execute_tool":
      return "Tool";
    default:
      return op;
  }
}

export const SpanWaterfall: React.FC<SpanWaterfallProps> = ({
  spans,
  totalDurationMs,
  compact = false,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const scaleMs = Math.max(
    totalDurationMs,
    ...spans.map((s) => s.offsetMs + s.durationMs),
    1
  );

  if (spans.length === 0) {
    return (
      <div className="py-6 text-center text-xs text-[#707070]">
        No spans recorded for this execution yet.
      </div>
    );
  }

  return (
    <div className="divide-y divide-[#262626]">
      {spans.map((span) => {
        const isChild = Boolean(span.parentSpanId);
        const leftPct = Math.min(96, (span.offsetMs / scaleMs) * 100);
        const widthPct = Math.max(
          2.5,
          Math.min(100 - leftPct, (span.durationMs / scaleMs) * 100)
        );
        const isExpanded = expandedId === span.spanId;

        return (
          <div key={span.spanId} className="py-2.5">
            <button
              type="button"
              onClick={() => setExpandedId(isExpanded ? null : span.spanId)}
              className="w-full text-left group focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#707070] rounded cursor-pointer"
            >
              <div className="flex items-center justify-between gap-3">
                <div
                  className={`flex items-center gap-1.5 min-w-0 ${
                    isChild ? "pl-4" : ""
                  }`}
                >
                  <span className="text-[#707070] group-hover:text-[#FFFFFF] shrink-0">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5" />
                    )}
                  </span>
                  <span className="font-mono text-xs text-[#FFFFFF] truncate">
                    {span.name}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 text-xs font-mono tabular-nums">
                  <span className="text-[#707070]">{getOpLabel(span.op)}</span>
                  <span className="text-[#333333]" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={
                      span.status === "error"
                        ? "text-[#FFFFFF] underline underline-offset-2 decoration-[#707070]"
                        : span.status === "running"
                        ? "text-[#A0A0A0]"
                        : "text-[#A0A0A0]"
                    }
                  >
                    {span.status === "running"
                      ? "running"
                      : `${span.durationMs.toLocaleString()} ms`}
                  </span>
                </div>
              </div>

              {/* Proportional monochrome timeline track */}
              <div className="mt-1.5 flex items-center gap-2">
                <div className="relative h-1.5 w-full bg-[#181818] rounded-sm overflow-hidden">
                  <div
                    className={`absolute top-0 bottom-0 rounded-sm ${getOpBarClass(
                      span.op,
                      span.status
                    )}`}
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                    }}
                  />
                </div>
                {!compact && (
                  <span className="w-16 text-right text-[11px] font-mono tabular-nums text-[#707070] shrink-0">
                    +{span.offsetMs}ms
                  </span>
                )}
              </div>
            </button>

            {span.error && (
              <div className="mt-2 flex items-start gap-2 text-xs text-[#FFFFFF] bg-[#181818] border border-[#333333] rounded-md px-3 py-2">
                <AlertTriangle className="w-3.5 h-3.5 text-[#FFFFFF] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="font-mono font-medium text-[#FFFFFF]">
                    {span.error.type}:
                  </span>{" "}
                  <span className="text-[#A0A0A0] break-words">
                    {span.error.message}
                  </span>
                </div>
              </div>
            )}

            {isExpanded && (
              <div className="mt-2 ml-5 bg-[#080808] border border-[#262626] rounded-md p-3 text-xs">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#A0A0A0] font-mono pb-2 mb-2 border-b border-[#262626]">
                  <span>op: {span.op}</span>
                  <span aria-hidden="true">·</span>
                  <span>span: {span.spanId}</span>
                  <span aria-hidden="true">·</span>
                  <span>status: {span.status}</span>
                </div>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                  {Object.entries(span.attributes).map(([key, value]) => (
                    <div key={key} className="min-w-0">
                      <dt className="font-mono text-[11px] text-[#707070] truncate">
                        {key}
                      </dt>
                      <dd className="font-mono text-xs text-[#FFFFFF] tabular-nums truncate">
                        {String(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
