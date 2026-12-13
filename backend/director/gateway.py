import asyncio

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
    pass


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
            text = choice["message"]["content"]
            if choice.get("finish_reason") == "length" or not isinstance(text, str) or not text.strip():
                raise InvalidGatewayResponse
            return text
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise InvalidGatewayResponse from None
