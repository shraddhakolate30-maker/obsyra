"""Text Summarization Tool for OBSYRA."""

from __future__ import annotations

import re
from typing import Any

from google import genai
from google.genai import types


def summarize_text(
    client: genai.Client,
    model: str,
    text: str,
    style: str = "bullets",
    max_sentences: int = 3,
) -> dict[str, Any]:
    """Summarize user-provided text via Gemini and compute real compression statistics."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Input text cannot be empty.")
    if len(cleaned) > 20_000:
        raise ValueError("Input text exceeds 20,000 character limit.")

    style_norm = style if style in {"bullets", "executive", "key_points"} else "bullets"
    clamped_max = max(1, min(7, int(max_sentences)))

    source_words = len(cleaned.split())
    source_sentences = len([s for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()])

    response = client.models.generate_content(
        model=model,
        contents=(
            f"Summarize the following text in '{style_norm}' format using at most "
            f"{clamped_max} concise points/sentences. Preserve factual accuracy.\n\n"
            f"SOURCE TEXT:\n{cleaned}"
        ),
        config=types.GenerateContentConfig(
            system_instruction="You are a concise summarization engine. Return only the summary.",
        ),
    )

    summary = (response.text or "").strip()
    summary_words = len(summary.split())
    compression_pct = (
        max(0, round((1 - summary_words / source_words) * 100))
        if source_words > 0
        else 0
    )

    usage = getattr(response, "usage_metadata", None)
    return {
        "style": style_norm,
        "summary": summary,
        "source_word_count": source_words,
        "source_sentence_count": source_sentences,
        "summary_word_count": summary_words,
        "compression_pct": compression_pct,
        "estimated_reading_seconds": max(5, round((source_words / 220) * 60)),
        "_usage": {
            "input_tokens": getattr(usage, "prompt_token_count", 0) or 0,
            "output_tokens": getattr(usage, "candidates_token_count", 0) or 0,
            "total_tokens": getattr(usage, "total_token_count", 0) or 0,
            "api_reported": usage is not None,
        },
    }
