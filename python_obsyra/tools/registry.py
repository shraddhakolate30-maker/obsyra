"""Tool Registry & Sentry-Instrumented Dispatcher for OBSYRA."""

from __future__ import annotations

from typing import Any

from google import genai
from google.genai import types

from tools.calculator import calculator
from tools.datetime_tool import get_current_datetime
from tools.research_tool import basic_research
from tools.summarizer import summarize_text


def build_tool_declarations() -> list[types.Tool]:
    """Return official Gemini FunctionDeclaration definitions for all OBSYRA tools."""
    return [
        types.Tool(
            function_declarations=[
                types.FunctionDeclaration(
                    name="calculator",
                    description=(
                        "Safely evaluate arithmetic expressions (+, -, *, /, %, ^), "
                        "parentheses, constants (pi, e), and math functions (sqrt, abs, round, sin, cos, log, ln)."
                    ),
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "expression": types.Schema(
                                type=types.Type.STRING,
                                description="Math expression to evaluate, e.g. '(1450 * 0.18) + sqrt(144)'.",
                            )
                        },
                        required=["expression"],
                    ),
                ),
                types.FunctionDeclaration(
                    name="get_current_datetime",
                    description="Get current real date/time in an IANA timezone with optional day offset.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "timezone": types.Schema(
                                type=types.Type.STRING,
                                description="IANA timezone such as 'UTC', 'America/New_York', or 'Asia/Tokyo'.",
                            ),
                            "offset_days": types.Schema(
                                type=types.Type.INTEGER,
                                description="Optional days to add or subtract from today.",
                            ),
                        },
                    ),
                ),
                types.FunctionDeclaration(
                    name="summarize_text",
                    description="Summarize user text with word count, reading time, and compression ratio.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "text": types.Schema(
                                type=types.Type.STRING,
                                description="Source text to summarize.",
                            ),
                            "style": types.Schema(
                                type=types.Type.STRING,
                                description="'bullets', 'executive', or 'key_points'.",
                            ),
                            "max_sentences": types.Schema(
                                type=types.Type.INTEGER,
                                description="Maximum bullet points or sentences (1-7).",
                            ),
                        },
                        required=["text"],
                    ),
                ),
                types.FunctionDeclaration(
                    name="basic_research",
                    description="Perform live web-grounded research via Google Search and return citations.",
                    parameters=types.Schema(
                        type=types.Type.OBJECT,
                        properties={
                            "query": types.Schema(
                                type=types.Type.STRING,
                                description="Focused research query.",
                            ),
                            "depth": types.Schema(
                                type=types.Type.STRING,
                                description="'brief' or 'detailed'.",
                            ),
                        },
                        required=["query"],
                    ),
                ),
            ]
        )
    ]


def dispatch_tool(
    *,
    name: str,
    arguments: dict[str, Any],
    client: genai.Client,
    model: str,
) -> dict[str, Any]:
    """Invoke the named OBSYRA tool with validated arguments."""
    if name == "calculator":
        return calculator(str(arguments.get("expression", "")))
    if name == "get_current_datetime":
        return get_current_datetime(
            timezone_name=str(arguments.get("timezone", "UTC")),
            offset_days=int(arguments.get("offset_days", 0) or 0),
        )
    if name == "summarize_text":
        return summarize_text(
            client=client,
            model=model,
            text=str(arguments.get("text", "")),
            style=str(arguments.get("style", "bullets")),
            max_sentences=int(arguments.get("max_sentences", 3) or 3),
        )
    if name == "basic_research":
        return basic_research(
            client=client,
            model=model,
            query=str(arguments.get("query", "")),
            depth=str(arguments.get("depth", "brief")),
        )
    raise ValueError(f"Unregistered OBSYRA tool: '{name}'")
