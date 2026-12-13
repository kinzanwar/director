import asyncio
from typing import Literal

import httpx

from director.config import Settings


class GatewayError(Exception):
    """The configured gateway could not complete the request."""


class GatewayUnavailable(GatewayError):
    pass


class GatewayTimeout(GatewayError):
    pass


class GatewayBusy(GatewayError):
    pass


class InvalidGatewayResponse(GatewayError):
    def __init__(self, reason: Literal["invalid", "truncated", "empty", "envelope", "filtered"] = "invalid"):
        super().__init__(reason)
        self.reason = reason


class GatewayClient:
    def __init__(self, http: httpx.AsyncClient, settings: Settings):
        self.http = http
        self.settings = settings

    async def complete(self, messages: list[dict], *, max_tokens: int) -> str:
        base = self.settings.litellm_base_url
        key = self.settings.litellm_api_key
        if not base or not key or not base.get_secret_value() or not key.get_secret_value():
            raise GatewayUnavailable

        url = base.get_secret_value().rstrip("/") + "/chat/completions"
        try:
            if httpx.URL(url).scheme not in {"http", "https"}:
                raise GatewayUnavailable
            async with asyncio.timeout(75):
                response = await self.http.post(
                    url,
                    headers={"Authorization": f"Bearer {key.get_secret_value()}"},
                    json={
                        "model": self.settings.litellm_model,
                        "messages": messages,
                        "max_tokens": max_tokens,
                    },
                )
        except (TimeoutError, httpx.TimeoutException):
            raise GatewayTimeout from None
        except (httpx.RequestError, httpx.InvalidURL):
            raise GatewayUnavailable from None

        if response.status_code == 429:
            raise GatewayBusy
        if not response.is_success:
            raise GatewayUnavailable

        try:
            choice = response.json()["choices"][0]
            finish = choice.get("finish_reason")
            if finish == "length":
                raise InvalidGatewayResponse("truncated")
            if finish == "content_filter":
                raise InvalidGatewayResponse("filtered")
            message = choice["message"]
            if not isinstance(message, dict):
                raise InvalidGatewayResponse("envelope")
            if message.get("refusal"):
                raise InvalidGatewayResponse("filtered")
            content = message.get("content")
            if isinstance(content, list) and all(isinstance(part, dict) and part.get("type") == "text"
                                                  and isinstance(part.get("text"), str) for part in content):
                content = "".join(part["text"] for part in content)
            if content is None or isinstance(content, str) and not content.strip():
                raise InvalidGatewayResponse("empty")
            if not isinstance(content, str):
                raise InvalidGatewayResponse("envelope")
            return content
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise InvalidGatewayResponse("envelope") from None
