"""Optional LLM extraction refinement provider abstraction.

The Phase 2 ClaimIt pipeline is deterministic-first and runs completely offline
without an LLM or API key. This module provides an optional interface that
only activates if explicitly enabled and an API key is supplied via environment
variables (never hardcoded).
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from abc import ABC, abstractmethod
from typing import Any


class BaseLLMProvider(ABC):
    """Abstract base class for optional natural-language eligibility/benefit enrichment."""

    @property
    @abstractmethod
    def enabled(self) -> bool:
        """Whether this provider is configured and ready."""

    @abstractmethod
    def refine_complex_eligibility(
        self,
        *,
        scheme_name: str,
        eligibility_text: str,
        deterministic_eligibility: dict[str, Any],
    ) -> dict[str, Any] | None:
        """Optionally propose clarifications for complex conditions; returns None on skip/failure."""


class NoOpLLMProvider(BaseLLMProvider):
    """Default deterministic fallback provider used when no API key/flag is active."""

    @property
    def enabled(self) -> bool:
        return False

    def refine_complex_eligibility(
        self,
        *,
        scheme_name: str,
        eligibility_text: str,
        deterministic_eligibility: dict[str, Any],
    ) -> dict[str, Any] | None:
        return None


class GeminiEnvLLMProvider(BaseLLMProvider):
    """Optional Google Gemini JSON refinement provider reading `GEMINI_API_KEY` from env."""

    def __init__(self, *, env_var: str = "GEMINI_API_KEY", model: str = "gemini-2.0-flash") -> None:
        self._api_key = os.environ.get(env_var, "").strip()
        self._model = model

    @property
    def enabled(self) -> bool:
        return bool(self._api_key)

    def refine_complex_eligibility(
        self,
        *,
        scheme_name: str,
        eligibility_text: str,
        deterministic_eligibility: dict[str, Any],
    ) -> dict[str, Any] | None:
        if not self.enabled or not eligibility_text.strip():
            return None

        endpoint = (
            f"https://generativelanguage.googleapis.com/v1beta/models/{self._model}:generateContent"
            f"?key={self._api_key}"
        )
        prompt = (
            "You are extracting strict government scheme eligibility conditions in JSON.\n"
            f"Scheme: {scheme_name}\n"
            "Do NOT invent any number, age, income, state, or caste not explicitly written.\n"
            "Return JSON with optional keys: orBranches (list), unverifiedConditions (list), notes (list).\n\n"
            f"Eligibility Text:\n{eligibility_text[:4000]}\n"
        )
        payload = json.dumps(
            {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.0},
            }
        ).encode("utf-8")

        req = urllib.request.Request(
            endpoint,
            data=payload,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                body = json.loads(resp.read().decode("utf-8"))
            text = body["candidates"][0]["content"]["parts"][0]["text"]
            parsed = json.loads(text)
            return parsed if isinstance(parsed, dict) else None
        except (urllib.error.URLError, KeyError, IndexError, json.JSONDecodeError, TimeoutError):
            return None


def get_llm_provider(*, use_llm: bool = False) -> BaseLLMProvider:
    """Return configured LLM provider when explicitly requested & key exists, else NoOp."""
    if not use_llm:
        return NoOpLLMProvider()
    provider = GeminiEnvLLMProvider()
    return provider if provider.enabled else NoOpLLMProvider()
