import base64
import json
from io import BytesIO

import httpx
import pytest
from PIL import Image

from director.analysis.images import prepare_reference
from director.gateway import GatewayBusy, InvalidGatewayResponse
from director.main import app
from director.refine.critic import PhotographicCritic, compare_measurements


@pytest.fixture
def anyio_backend():
    return "asyncio"


def photo(color, size=(12, 8)):
    buffer = BytesIO()
    Image.new("RGB", size, color).save(buffer, format="PNG")
    return buffer.getvalue()


CRITIQUE = {
    "assessment": "The attempt is brighter across the frame.",
    "matches": [{"observation": "Both have an even field.", "evidence": "Neither has visible texture."}],
    "adjustments": [{"observation": "The attempt is lighter.", "evidence": "The reference field is black."}],
    "actions": [{"action": "Replace the pale background with a darker surface if available.",
                 "expected_improvement": "The field will sit closer to the reference tone."}],
}


class Gateway:
    def __init__(self, *answers):
        self.answers = iter(answers)
        self.calls = []

    async def complete(self, messages, *, max_tokens):
        self.calls.append(json.loads(json.dumps(messages)))
        response = next(self.answers)
        if isinstance(response, Exception):
            raise response
        return response


def test_measured_differences_use_attempt_minus_reference():
    comparison = compare_measurements(prepare_reference(photo("black")), prepare_reference(photo("white", (8, 16))))
    assert comparison.difference.mean == 1
    assert comparison.difference.contrast == 0
    assert comparison.difference.shadows == -1
    assert comparison.difference.midtones == 0
    assert comparison.difference.highlights == 1
    assert comparison.difference.aspect_ratio == -1
    assert comparison.reference_palette[0].hex == "#000000"
    assert comparison.attempt_palette[0].hex == "#FFFFFF"
    assert comparison.dominant_rgb_difference == (255, 255, 255)


@pytest.mark.anyio
@pytest.mark.parametrize("first", [None, "incomplete", InvalidGatewayResponse("truncated")])
async def test_critic_sends_both_images_and_bounds_recovery(first):
    gateway = Gateway(*([first] if first else []), json.dumps(CRITIQUE))
    critic = PhotographicCritic(gateway)
    result = await critic.compare(prepare_reference(photo("black")), prepare_reference(photo("white")), None)
    assert result.critique.model_dump() == CRITIQUE
    assert len(gateway.calls) == (2 if first else 1)
    content = gateway.calls[0][1]["content"]
    assert [part["text"] for part in content if part["type"] == "text"][1:] == ["REFERENCE", "ATTEMPT"]
    assert sum(part["type"] == "image_url" for part in content) == 2
    assert json.loads(content[0]["text"])["setup_context"] is None


@pytest.mark.anyio
@pytest.mark.parametrize(("answers", "count"), [(["{}", "{}"], 2), ([InvalidGatewayResponse("filtered")], 1)])
async def test_invalid_model_responses_never_produce_critique(answers, count):
    gateway = Gateway(*answers)
    critic = PhotographicCritic(gateway)
    with pytest.raises(InvalidGatewayResponse):
        await critic.compare(prepare_reference(photo("black")), prepare_reference(photo("white")), None)
    assert len(gateway.calls) == count


@pytest.mark.anyio
@pytest.mark.parametrize(("mode", "status"), [("valid", 200), ("invalid-image", 422), ("busy", 503)])
async def test_comparison_endpoint_validates_images_and_maps_gateway_errors(monkeypatch, mode, status):
    gateway = Gateway(GatewayBusy() if mode == "busy" else json.dumps(CRITIQUE))
    monkeypatch.setattr(app.state, "photographic_critic", PhotographicCritic(gateway), raising=False)
    def encode(value):
        return base64.b64encode(value).decode("ascii")

    payload = {"reference": encode(photo("black")), "attempt": encode(photo("white") if mode != "invalid-image" else b"invalid")}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post("/api/refine/comparison", json=payload)
    assert response.status_code == status
    if mode == "valid":
        assert response.headers["Cache-Control"] == "no-store"
        assert response.json()["critique"] == CRITIQUE
    if mode == "invalid-image":
        assert "attempt photograph" in response.json()["detail"]
        assert not gateway.calls
