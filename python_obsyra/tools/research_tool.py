"""Live Web-Grounded Research Tool for OBSYRA using Google Search Grounding."""

from __future__ import annotations

from typing import Any

from google import genai
from google.genai import types


def basic_research(
    client: genai.Client,
    model: str,
    query: str,
    depth: str = "brief",
) -> dict[str, Any]:
    """Run live Google Search-grounded research via Gemini and extract real citation URLs."""
    cleaned = query.strip()
    if not cleaned:
        raise ValueError("Research query cannot be empty.")

    depth_norm = "detailed" if depth == "detailed" else "brief"

    response = client.models.generate_content(
        model=model,
        contents=(
            f"Research the following topic and produce a {depth_norm}, factual synthesis "
            f"strictly grounded in Google Search results:\n{cleaned}"
        ),
        config=types.GenerateContentConfig(
            system_instruction="You are OBSYRA's research module. Return accurate, grounded findings.",
            tools=[types.Tool(google_search=types.GoogleSearch())],
        ),
    )

    findings = (response.text or "").strip()
    citations: list[dict[str, str]] = []
    seen: set[str] = set()

    candidates = getattr(response, "candidates", None) or []
    for candidate in candidates:
        grounding = getattr(candidate, "grounding_metadata", None)
        chunks = getattr(grounding, "grounding_chunks", None) or []
        for chunk in chunks:
            web = getattr(chunk, "web", None)
            uri = getattr(web, "uri", None) if web else None
            title = getattr(web, "title", None) if web else None
            if uri and uri.startswith(("http://", "https://")) and uri not in seen:
                seen.add(uri)
                citations.append({"title": title or uri, "url": uri})

    usage = getattr(response, "usage_metadata", None)
    return {
        "query": cleaned,
        "depth": depth_norm,
        "findings": findings,
        "sources_count": len(citations),
        "sources": citations,
        "_usage": {
            "input_tokens": getattr(usage, "prompt_token_count", 0) or 0,
            "output_tokens": getattr(usage, "candidates_token_count", 0) or 0,
            "total_tokens": getattr(usage, "total_token_count", 0) or 0,
            "api_reported": usage is not None,
        },
    }
