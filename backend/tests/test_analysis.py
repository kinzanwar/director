import asyncio
import json
from io import BytesIO

import httpx
import pytest
from PIL import Image

from director.analysis.agent import VisualAnalyst, parse_analysis
from director.config import Settings
from director.gateway import (
    GatewayBusy,
    GatewayClient,
    GatewayTimeout,
    GatewayUnavailable,
    InvalidGatewayResponse,
)
from director.main import app


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.fixture
async def api_client(anyio_backend):
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield client


@pytest.fixture
def analysis_payload():
    # Test-only fixture for validating the schema, independent of model output.
    return {
        "observations": {
            "lighting": "The left edge is brighter.",
            "shadows": "The visible shadow edge is soft.",
            "composition": "The object is centered.",
            "background": "The background is plain.",
            "color_temperature": "The colors appear warm.",
            "aesthetic": "A restrained still life.",
        },
        "inferences": {
            key: {"assessment": "Unclear", "evidence": "Only one edge is visible.", "confidence": "low"}
            for key in ("light_direction", "light_softness", "camera_perspective")
        },
    }


def test_accepts_structured_json_and_an_enclosing_json_fence(analysis_payload):
    raw = json.dumps(analysis_payload)
    expected = parse_analysis(raw)
    assert expected.model_dump() == {**analysis_payload, "elements": []}
    assert parse_analysis(f"```json\n{raw}\n```") == expected


@pytest.mark.parametrize("content", ["a paragraph", "{}", "[]", '{"observations":'])
def test_rejects_malformed_or_unstructured_model_text(content):
    with pytest.raises(InvalidGatewayResponse):
        parse_analysis(content)


@pytest.mark.parametrize("field", ["unknown_field", "invalid_confidence", "blank_note", "long_note"])
def test_rejects_invalid_structured_fields(analysis_payload, field):
    if field == "unknown_field":
        analysis_payload["observations"]["equipment"] = "Example"
    elif field == "invalid_confidence":
        analysis_payload["inferences"]["light_direction"]["confidence"] = "certain"
    else:
        analysis_payload["observations"]["lighting"] = {"blank_note": " ", "long_note": "a" * 321}[field]
    with pytest.raises(InvalidGatewayResponse):
        parse_analysis(json.dumps(analysis_payload))


def mock_settings():
    return Settings(
        _env_file=None,
        litellm_base_url="https://gateway.invalid/v1/",
        litellm_api_key="test-only",
        litellm_model="external/test-model",
    )


async def request_gateway(responder):
    async with httpx.AsyncClient(transport=httpx.MockTransport(responder)) as http:
        return await GatewayClient(http, mock_settings()).complete(
            [{"role": "user", "content": "test"}], max_tokens=100,
        )


def test_gateway_uses_configured_model_and_openai_chat_endpoint():
    def respond(request):
        assert request.url == "https://gateway.invalid/v1/chat/completions"
        assert request.headers["Authorization"] == "Bearer test-only"
        assert json.loads(request.content)["model"] == "external/test-model"
        return httpx.Response(200, json={"choices": [{"message": {"content": "reply"}}]})

    assert asyncio.run(request_gateway(respond)) == "reply"


@pytest.mark.parametrize(
    ("status", "error"), [(401, GatewayUnavailable), (500, GatewayUnavailable), (429, GatewayBusy)],
)
def test_gateway_http_errors_are_sanitized(status, error):
    with pytest.raises(error) as caught:
        asyncio.run(request_gateway(lambda _: httpx.Response(status, text="private upstream error")))
    assert "private upstream" not in str(caught.value)


@pytest.mark.parametrize(
    ("failure", "expected"), [(httpx.ReadTimeout, GatewayTimeout), (httpx.ConnectError, GatewayUnavailable)],
)
def test_gateway_network_failures(failure, expected):
    def respond(request):
        raise failure("test network failure", request=request)

    with pytest.raises(expected):
        asyncio.run(request_gateway(respond))


@pytest.mark.parametrize(("body", "reason"), [
    ("not json", "envelope"),
    ('{"choices":[]}', "envelope"),
    ('{"choices":[{"message":{"content":null}}]}', "empty"),
    ('{"choices":[{"finish_reason":"length","message":{"content":"truncated"}}]}', "truncated"),
    ('{"choices":[{"finish_reason":"length"}]}', "truncated"),
    ('{"choices":[{"finish_reason":"content_filter","message":{"content":null}}]}', "filtered"),
])
def test_gateway_rejects_unusable_completion(body, reason):
    with pytest.raises(InvalidGatewayResponse) as caught:
        asyncio.run(request_gateway(lambda _: httpx.Response(200, text=body)))
    assert caught.value.reason == reason


def test_gateway_accepts_text_parts_without_echoing_nontext_content():
    parts = [{"type": "text", "text": "first"}, {"type": "text", "text": "second"}]
    def respond(_):
        return httpx.Response(200, json={"choices": [{"message": {"content": parts}}]})
    assert asyncio.run(request_gateway(respond)) == "firstsecond"


def png_bytes():
    output = BytesIO()
    Image.new("RGB", (8, 6), "#707060").save(output, "PNG")
    return output.getvalue()


@pytest.mark.parametrize("declared_type", ["image/png", "image/jpeg", "application/octet-stream", None])
@pytest.mark.anyio
async def test_reference_endpoint_integrates_measurement_and_agent(analysis_payload, api_client, declared_type):
    class MockGateway:
        async def complete(self, messages, *, max_tokens):
            text, image = messages[1]["content"]
            assert '"width":8,"height":6' in text["text"]
            assert image["image_url"]["url"].startswith("data:image/jpeg;base64,")
            return json.dumps(analysis_payload)

    app.state.visual_analyst = VisualAnalyst(MockGateway())
    response = await api_client.post(
        "/api/reference/analysis", content=png_bytes(),
        headers={"Content-Type": declared_type} if declared_type else {},
    )
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    result = response.json()
    assert result["observations"] == analysis_payload["observations"]
    assert result["measurements"]["palette"] == [{"hex": "#707060", "share": 1.0}]


@pytest.mark.parametrize(
    ("error", "status"), [
        (GatewayTimeout, 504), (GatewayUnavailable, 502), (GatewayBusy, 503), (InvalidGatewayResponse, 502),
    ],
)
@pytest.mark.anyio
async def test_reference_endpoint_maps_gateway_failures(error, status, api_client):
    class FailingAnalyst:
        async def analyze(self, reference):
            raise error("upstream detail")

    app.state.visual_analyst = FailingAnalyst()
    response = await api_client.post(
        "/api/reference/analysis", content=png_bytes(), headers={"Content-Type": "image/png"},
    )
    assert response.status_code == status
    assert "upstream detail" not in response.text


@pytest.mark.anyio
async def test_reference_endpoint_rejects_invalid_uploads(monkeypatch, api_client):
    monkeypatch.setattr("director.api.analysis.MAX_UPLOAD_BYTES", 16)

    async def oversized_chunks():
        yield b"x" * 8
        yield b"x" * 9

    route = "/api/reference/analysis"
    cases = [
        (b"invalid", "text/plain", 415),
        (b"invalid", "image/png", 422),
        (b"GIF89a", "image/jpeg", 422),
        (b"x" * 17, "image/png", 413),
        (oversized_chunks(), "image/png", 413),
    ]
    for content, media_type, status in cases:
        response = await api_client.post(route, content=content, headers={"Content-Type": media_type})
        assert response.status_code == status
