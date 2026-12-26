import { getGeminiClient, OBSYRA_MODEL } from "./geminiClient.js";
import type { ResearchCitation } from "../src/types/obsyra.js";

/**
 * Safe recursive-descent arithmetic expression evaluator.
 * Supports +, -, *, /, %, ^, parentheses, constants (pi, e), and math functions
 * (sqrt, abs, round, floor, ceil, sin, cos, tan, log, ln).
 * Never uses eval() or Function().
 */
type Token =
  | { type: "number"; value: number }
  | { type: "ident"; value: string }
  | { type: "op"; value: string }
  | { type: "paren"; value: "(" | ")" }
  | { type: "comma" };

function tokenizeMath(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const s = input.trim();

  if (!s) throw new Error("Expression is empty.");
  if (s.length > 256) throw new Error("Expression exceeds maximum length of 256 characters.");

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      let dotCount = 0;
      while (i < s.length && /[0-9.]/.test(s[i])) {
        if (s[i] === ".") dotCount++;
        if (dotCount > 1) throw new Error(`Invalid number format near "${numStr}."`);
        numStr += s[i++];
      }
      const val = Number(numStr);
      if (!Number.isFinite(val)) throw new Error(`Invalid number "${numStr}"`);
      tokens.push({ type: "number", value: val });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let id = "";
      while (i < s.length && /[a-zA-Z0-9_]/.test(s[i])) {
        id += s[i++];
      }
      tokens.push({ type: "ident", value: id.toLowerCase() });
      continue;
    }
    if ("+-*/%^".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      tokens.push({ type: "paren", value: ch });
      i++;
      continue;
    }
    if (ch === ",") {
      tokens.push({ type: "comma" });
      i++;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" in expression.`);
  }
  return tokens;
}

const MATH_FUNCTIONS: Record<string, (args: number[]) => number> = {
  sqrt: ([x]) => {
    if (x < 0) throw new Error("Square root of negative number is undefined in reals.");
    return Math.sqrt(x);
  },
  abs: ([x]) => Math.abs(x),
  round: ([x, digits]) => {
    if (digits === undefined) return Math.round(x);
    const factor = Math.pow(10, Math.min(10, Math.max(0, Math.trunc(digits))));
    return Math.round(x * factor) / factor;
  },
  floor: ([x]) => Math.floor(x),
  ceil: ([x]) => Math.ceil(x),
  sin: ([x]) => Math.sin(x),
  cos: ([x]) => Math.cos(x),
  tan: ([x]) => Math.tan(x),
  log: ([x]) => {
    if (x <= 0) throw new Error("Logarithm requires a positive argument.");
    return Math.log10(x);
  },
  ln: ([x]) => {
    if (x <= 0) throw new Error("Natural logarithm requires a positive argument.");
    return Math.log(x);
  },
  pow: (args) => {
    if (args.length !== 2) throw new Error("Function \"pow()\" requires exactly 2 arguments.");
    return Math.pow(args[0], args[1]);
  },
  max: (args) => Math.max(...args),
  min: (args) => Math.min(...args),
};

const MATH_CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  e: Math.E,
};

export function evaluateMathExpression(expression: string): number {
  const tokens = tokenizeMath(expression);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let left = parseTerm();
    while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseTerm();
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm(): number {
    let left = parseUnary();
    while (peek()?.type === "op" && (peek() as { value: string }).value.match(/^[*/%]$/)) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseUnary();
      if (op === "*") {
        left *= right;
      } else if (op === "/") {
        if (right === 0) throw new Error("Division by zero is not permitted.");
        left /= right;
      } else {
        if (right === 0) throw new Error("Modulo by zero is not permitted.");
        left %= right;
      }
    }
    return left;
  }

  function parseUnary(): number {
    if (peek()?.type === "op" && ((peek() as { value: string }).value === "+" || (peek() as { value: string }).value === "-")) {
      const op = (consume() as { type: "op"; value: string }).value;
      const val = parseUnary();
      return op === "-" ? -val : val;
    }
    return parsePower();
  }

  function parsePower(): number {
    const base = parsePrimary();
    if (peek()?.type === "op" && (peek() as { value: string }).value === "^") {
      consume();
      const exponent = parseUnary();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parsePrimary(): number {
    const token = peek();
    if (!token) throw new Error("Unexpected end of expression.");

    if (token.type === "number") {
      consume();
      return token.value;
    }

    if (token.type === "ident") {
      consume();
      if (peek()?.type === "paren" && (peek() as { value: string }).value === "(") {
        consume();
        const fn = MATH_FUNCTIONS[token.value];
        if (!fn) throw new Error(`Unknown math function "${token.value}".`);
        const args: number[] = [];
        if (!(peek()?.type === "paren" && (peek() as { value: string }).value === ")")) {
          args.push(parseExpression());
          while (peek()?.type === "comma") {
            consume();
            args.push(parseExpression());
          }
        }
        const close = consume();
        if (!close || close.type !== "paren" || close.value !== ")") {
          throw new Error(`Missing closing parenthesis for "${token.value}()".`);
        }
        if (args.length === 0) throw new Error(`Function "${token.value}()" requires at least one argument.`);
        return fn(args);
      }
      if (token.value in MATH_CONSTANTS) {
        return MATH_CONSTANTS[token.value];
      }
      throw new Error(`Unknown identifier "${token.value}".`);
    }

    if (token.type === "paren" && token.value === "(") {
      consume();
      const value = parseExpression();
      const close = consume();
      if (!close || close.type !== "paren" || close.value !== ")") {
        throw new Error("Unbalanced parentheses in expression.");
      }
      return value;
    }

    throw new Error("Invalid syntax in expression.");
  }

  const result = parseExpression();
  if (pos < tokens.length) {
    throw new Error("Unexpected trailing tokens in expression.");
  }
  if (!Number.isFinite(result)) {
    throw new Error("Computation resulted in a non-finite value.");
  }
  return Math.round(result * 1e12) / 1e12;
}

export interface ToolExecutionOutcome {
  output: Record<string, unknown>;
  citations?: ResearchCitation[];
  subUsage?: {
    inputTokens: number;
    outputTokens: number;
    thoughtTokens: number;
    totalTokens: number;
    apiReported: boolean;
  };
}

export const OBSYRA_TOOL_DECLARATIONS = [
  {
    type: "function" as const,
    name: "calculator",
    description:
      "Safely evaluate mathematical expressions including arithmetic (+, -, *, /, %, ^), parentheses, constants (pi, e), and functions (sqrt, abs, round, floor, ceil, sin, cos, tan, log, ln, pow, min, max).",
    parameters: {
      type: "object",
      properties: {
        expression: {
          type: "string",
          description: "The mathematical expression to evaluate, e.g. '(1450 * 0.18) + sqrt(144)'.",
        },
      },
      required: ["expression"],
    },
  },
  {
    type: "function" as const,
    name: "get_current_datetime",
    description:
      "Retrieve the current real date and time for a specified IANA timezone (default UTC), including ISO-8601 timestamp, formatted local time, weekday, and optional day offset calculation.",
    parameters: {
      type: "object",
      properties: {
        timezone: {
          type: "string",
          description:
            "Valid IANA timezone name such as 'UTC', 'America/New_York', 'Europe/London', 'Asia/Tokyo', or 'Asia/Kolkata'. Defaults to 'UTC'.",
        },
        offset_days: {
          type: "integer",
          description: "Optional number of days to add (positive) or subtract (negative) from today.",
        },
      },
      required: [],
    },
  },
  {
    type: "function" as const,
    name: "summarize_text",
    description:
      "Analyze and summarize a provided block of text into concise structured takeaways, computing exact word count, sentence count, estimated reading time, and compression metrics.",
    parameters: {
      type: "object",
      properties: {
        text: {
          type: "string",
          description: "The source text to summarize.",
        },
        style: {
          type: "string",
          description: "Desired summary format: 'bullets', 'executive', or 'key_points'. Defaults to 'bullets'.",
        },
        max_sentences: {
          type: "integer",
          description: "Target maximum number of sentences or bullet items (between 1 and 7).",
        },
      },
      required: ["text"],
    },
  },
  {
    type: "function" as const,
    name: "basic_research",
    description:
      "Perform live web-grounded research on a topic, fact, recent event, or technical concept using Google Search grounding and return structured findings with source URLs.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Clear, focused research query.",
        },
        depth: {
          type: "string",
          description: "Research depth: 'brief' or 'detailed'. Defaults to 'brief'.",
        },
      },
      required: ["query"],
    },
  },
];

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export async function executeObsyraTool(
  name: string,
  rawArgs: Record<string, unknown>
): Promise<ToolExecutionOutcome> {
  switch (name) {
    case "calculator": {
      const expression = typeof rawArgs.expression === "string" ? rawArgs.expression : "";
      if (!expression.trim()) {
        throw new Error("Calculator tool requires a non-empty 'expression' string.");
      }
      const value = evaluateMathExpression(expression);
      return {
        output: {
          expression,
          result: value,
          formatted: value.toLocaleString("en-US", { maximumFractionDigits: 8 }),
        },
      };
    }

    case "get_current_datetime": {
      const tz =
        typeof rawArgs.timezone === "string" && rawArgs.timezone.trim()
          ? rawArgs.timezone.trim()
          : "UTC";
      const offsetDays =
        typeof rawArgs.offset_days === "number" && Number.isFinite(rawArgs.offset_days)
          ? Math.trunc(rawArgs.offset_days)
          : 0;

      const targetDate = new Date(Date.now() + offsetDays * 86_400_000);

      // Validate timezone using Intl.DateTimeFormat (throws RangeError for invalid IANA tz)
      const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZoneName: "short",
      });
      const formatted = formatter.format(targetDate);

      return {
        output: {
          timezone: tz,
          offset_days: offsetDays,
          iso_utc: targetDate.toISOString(),
          formatted_local: formatted,
          unix_epoch_seconds: Math.floor(targetDate.getTime() / 1000),
        },
      };
    }

    case "summarize_text": {
      const text = typeof rawArgs.text === "string" ? rawArgs.text.trim() : "";
      if (!text) {
        throw new Error("Text summarization tool requires non-empty 'text'.");
      }
      if (text.length > 20_000) {
        throw new Error("Input text exceeds 20,000 character limit.");
      }

      const style =
        rawArgs.style === "executive" || rawArgs.style === "key_points"
          ? rawArgs.style
          : "bullets";
      const maxSentences =
        typeof rawArgs.max_sentences === "number" && Number.isFinite(rawArgs.max_sentences)
          ? Math.min(7, Math.max(1, Math.trunc(rawArgs.max_sentences)))
          : 3;

      const words = text.split(/\s+/).filter(Boolean);
      const sentences = text
        .split(/(?<=[.!?])\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: OBSYRA_MODEL,
        input: `Summarize the following text in ${style} format using at most ${maxSentences} concise points/sentences. Preserve factual accuracy and do not invent details.\n\nSOURCE TEXT:\n${text}`,
        system_instruction:
          "You are a precise summarization engine. Output only the concise summary with no filler preamble.",
        generation_config: { thinking_level: "low" },
        store: false,
      });

      const summaryText = (interaction.output_text ?? "").trim();
      const summaryWords = summaryText.split(/\s+/).filter(Boolean).length;
      const compressionPct =
        words.length > 0 ? Math.max(0, Math.round((1 - summaryWords / words.length) * 100)) : 0;

      const usage = interaction.usage;
      const apiReported =
        typeof usage?.total_tokens === "number" ||
        typeof usage?.total_input_tokens === "number";

      return {
        output: {
          style,
          summary: summaryText,
          source_word_count: words.length,
          source_sentence_count: sentences.length,
          summary_word_count: summaryWords,
          compression_pct: compressionPct,
          estimated_reading_seconds: Math.max(5, Math.round((words.length / 220) * 60)),
        },
        subUsage: {
          inputTokens: usage?.total_input_tokens ?? 0,
          outputTokens: usage?.total_output_tokens ?? 0,
          thoughtTokens: usage?.total_thought_tokens ?? 0,
          totalTokens:
            usage?.total_tokens ??
            (usage?.total_input_tokens ?? 0) + (usage?.total_output_tokens ?? 0),
          apiReported,
        },
      };
    }

    case "basic_research": {
      const query = typeof rawArgs.query === "string" ? rawArgs.query.trim() : "";
      if (!query) {
        throw new Error("Basic research tool requires a non-empty 'query' string.");
      }
      const depth = rawArgs.depth === "detailed" ? "detailed" : "brief";
      const ai = getGeminiClient();

      const interaction = await ai.interactions.create({
        model: OBSYRA_MODEL,
        input: `Research the following query and return a ${depth} factual synthesis grounded in current search results:\n${query}`,
        system_instruction:
          "You are OBSYRA's research tool. Provide accurate, well-structured, factual findings grounded strictly in Google Search results.",
        tools: [{ type: "google_search" }],
        generation_config: { thinking_level: "low" },
        store: false,
      });

      const findings = (interaction.output_text ?? "").trim();
      const seenUrls = new Set<string>();
      const citations: ResearchCitation[] = [];

      for (const step of interaction.steps ?? []) {
        if (step.type === "model_output") {
          for (const block of step.content ?? []) {
            if (block.type === "text") {
              for (const ann of block.annotations ?? []) {
                if (
                  ann.type === "url_citation" &&
                  ann.url &&
                  isSafeHttpUrl(ann.url) &&
                  !seenUrls.has(ann.url)
                ) {
                  seenUrls.add(ann.url);
                  citations.push({
                    url: ann.url,
                    title: ann.title?.trim() || new URL(ann.url).hostname,
                  });
                }
              }
            }
          }
        }
      }

      const usage = interaction.usage;
      const apiReported =
        typeof usage?.total_tokens === "number" ||
        typeof usage?.total_input_tokens === "number";

      return {
        output: {
          query,
          depth,
          findings,
          sources_count: citations.length,
          sources: citations,
        },
        citations,
        subUsage: {
          inputTokens: usage?.total_input_tokens ?? 0,
          outputTokens: usage?.total_output_tokens ?? 0,
          thoughtTokens: usage?.total_thought_tokens ?? 0,
          totalTokens:
            usage?.total_tokens ??
            (usage?.total_input_tokens ?? 0) + (usage?.total_output_tokens ?? 0),
          apiReported,
        },
      };
    }

    default:
      throw new Error(`Tool "${name}" is not registered in OBSYRA.`);
  }
}
