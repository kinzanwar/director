import json
from copy import deepcopy

import httpx
import pytest

from director.gateway import GatewayTimeout, GatewayUnavailable, InvalidGatewayResponse
from director.main import app
from director.reconstruct.agent import StudioDirector
from director.reconstruct.setup import SetupProposal, SetupRequest, scene_bounds, validate_proposal


def scene_object(category, *, xy, source=None, **options):
    return {
        "id": category, "category": category, "source": source or category, "label": category.capitalize(),
        "x": xy[0], "y": xy[1], "heading": 0, "fixed": False,
        "purpose": "Keep the subject distinct.", "placement": "Align with the edge.",
        "reference_cue": "The face sits high in the frame.", **options,
    }


@pytest.fixture
def plan():
    return {
        "direction": "Directional portrait", "strategy": "Arrange the subject first.", "framing": "Chest-up crop.",
        "settings": [], "objects": [
            scene_object("camera", xy=(0.5, 0.2)),
            scene_object("subject", xy=(0.5, 0.55), heading=180),
        ],
        "compromises": ["The shadows may be flatter."], "clarifications": ["Which light is usable in the space?"],
    }


@pytest.fixture
def request_body():
    note = "The upper-right of the frame is illuminated."
    return {
        "analysis": {
            "observations": dict.fromkeys(("lighting", "shadows", "composition", "background", "color_temperature", "aesthetic"), note),
            "inferences": {
                name: {"assessment": "Possible sidelight", "evidence": note, "confidence": "low"}
                for name in ("light_direction", "light_softness", "camera_perspective")
            },
            "measurements": {
                "width": 10, "height": 10, "palette": [{"hex": "#222222", "share": 1}],
                "luminance": {"histogram": [1, *([0] * 31)], "mean": 0, "shadows": 1, "midtones": 0, "highlights": 0, "contrast": 0},
            },
        },
        "inventory": {"equipment": {"camera_type": "smartphone"}},
    }


def validate(plan, body):
    request = SetupRequest.model_validate(body)
    return validate_proposal(SetupProposal.model_validate(plan), request.inventory, scene_bounds(request.inventory))


def test_phone_relative_and_conditional_light(plan, request_body):
    setup = validate(plan, request_body)
    assert setup.scene.bounds.unit == "relative"
    assert setup.settings == []
    assert setup.clarifications
    plan["settings"] = [{"control": "iso", "value": "100", "reason": "Reduce noise."}]
    with pytest.raises(ValueError, match="confirmed camera controls"):
        validate(plan, request_body)


def test_professional_uses_confirmed_gear_with_measured_bounds(plan, request_body):
    request_body["inventory"] = {
        "equipment": {
            "camera_type": "mirrorless", "camera_controls": ["aperture"],
            "items": [
                {"id": "prime", "category": "lens", "name": "85 mm", "quantity": 1},
                {"id": "led", "category": "light", "name": "LED", "quantity": 1},
            ],
        },
        "environment": {"dimensions": {"unit": "m", "width": 3, "length": 4, "height": 2.5}},
    }
    plan["lens_id"] = "prime"
    plan["settings"] = [{"control": "aperture", "value": "f/4", "reason": "Keep the eyes sharp."}]
    light = scene_object("light", xy=(2, 1), source="inventory", item_id="led", elevation=2, role="primary")
    plan["objects"].append(light)
    setup = validate(plan, request_body)
    assert setup.scene.bounds.model_dump() == {"unit": "m", "width": 3, "depth": 4, "height": 2.5}
    plan["objects"].append({**light, "id": "fill", "role": "supplementary"})
    with pytest.raises(ValueError, match="copies"):
        validate(plan, request_body)
    plan["objects"].pop()
    light["elevation"] = 3
    with pytest.raises(ValueError, match="ceiling"):
        validate(plan, request_body)


@pytest.mark.parametrize("allowed,existing,valid", [(None, None, False), (False, False, False), (True, True, False), (True, None, True)])
def test_optional_household_rules(plan, request_body, allowed, existing, valid):
    plan["optional_household_alternative"] = "If a white sheet is available, try bouncing light off it."
    request_body["inventory"]["creative"] = {"household_alternatives": allowed, "existing_equipment_only": existing}
    if valid:
        assert validate(plan, request_body).optional_household_alternative
    else:
        with pytest.raises(ValueError, match="household"):
            validate(plan, request_body)


def test_fixed_windows_and_movement(plan, request_body):
    environment = {"windows": "available", "window_placement": "side", "movement_restrictions": "Keep the hall clear."}
    request_body["inventory"]["environment"] = environment
    window = scene_object("window", xy=(0, 0.55), fixed=True, role="primary")
    plan["objects"].append(window)
    with pytest.raises(ValueError, match="clearance check"):
        validate(plan, request_body)
    plan["clearance_check"] = "Keep the camera and photographer clear of the hall."
    assert validate(plan, request_body).scene.objects[-1].fixed
    window["x"] = 0.1
    with pytest.raises(ValueError, match="boundary"):
        validate(plan, request_body)
    window["x"], window["y"] = 0.1, 0
    with pytest.raises(ValueError, match="confirmed side"):
        validate(plan, request_body)
    window["x"], window["fixed"] = 0, False
    with pytest.raises(ValueError, match="stationary"):
        validate(plan, request_body)


@pytest.mark.parametrize("change, message", [
    ({"x": 1.1}, "boundaries"), ({"heading": 360}, "less than 360"),
    ({"id": "subject"}, "unique"), ({"x": 0.5, "y": 0.55}, "distinct"),
])
def test_invalid_geometry(plan, request_body, change, message):
    plan["objects"][0].update(change)
    with pytest.raises(ValueError, match=message):
        validate(plan, request_body)


def test_unavailable_resources(plan, request_body):
    plan["objects"].append(scene_object("light", xy=(0.3, 0.4), source="inventory", item_id="unlisted", role="primary"))
    with pytest.raises(ValueError, match="listed inventory"):
        validate(plan, request_body)
    plan["objects"].pop()
    plan["clarifications"] = []
    with pytest.raises(ValueError, match="targeted lighting question"):
        validate(plan, request_body)


class Gateway:
    def __init__(self, *answers):
        self.answers = iter(answers)
        self.calls = []

    async def complete(self, messages, *, max_tokens):
        self.calls.append(deepcopy(messages))
        answer = next(self.answers)
        if isinstance(answer, Exception):
            raise answer
        return answer


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.anyio
async def test_agent_corrects_once_and_reuses_analysis(plan, request_body):
    gateway = Gateway("{}", json.dumps(plan))
    result = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert result.direction == plan["direction"]
    assert len(gateway.calls) == 2
    inputs = json.loads(gateway.calls[0][1]["content"])["inputs"]
    assert inputs["analysis"]["inferences"]["light_direction"]["confidence"] == "low"
    assert inputs["analysis"]["measurements"]["width"] == 10
    assert "Validation feedback" in gateway.calls[1][-1]["content"]


@pytest.mark.anyio
@pytest.mark.parametrize("answers, error, calls", [
    (["x", "[]"], InvalidGatewayResponse, 2),
    ([GatewayTimeout()], GatewayTimeout, 1),
    ([GatewayUnavailable()], GatewayUnavailable, 1),
])
async def test_bad_gateway_output_is_bounded(request_body, answers, error, calls):
    gateway = Gateway(*answers)
    with pytest.raises(error):
        await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert len(gateway.calls) == calls


@pytest.mark.anyio
async def test_endpoint_validates_before_gateway(plan, request_body):
    async with app.router.lifespan_context(app):
        gateway = Gateway(json.dumps(plan), GatewayTimeout())
        app.state.studio_director = StudioDirector(gateway)
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
            route = "/api/reconstruct/setup"
            assert (await http.post(route, json={"inventory": {}})).status_code == 422
            assert gateway.calls == []
            assert (await http.post(route, json=request_body)).status_code == 200
            assert (await http.post(route, json=request_body)).status_code == 504


def test_nested_support_and_containment(plan, request_body):
    request_body["inventory"]["equipment"]["items"] = [
        {"id": "basket-inventory", "category": "prop", "name": "Fabric basket", "quantity": 1},
    ]
    request_body["inventory"]["environment"] = {"fixed_surfaces": "Dining table"}
    center = (0.5, 0.55)
    plan["objects"][1]["relation"] = {"parent_id": "basket", "kind": "inside"}
    plan["objects"] += [
        scene_object("background", xy=center, source="fixed_surface", id="table", fixed=True, appearance="table"),
        scene_object("prop", xy=center, source="inventory", id="basket", item_id="basket-inventory", appearance="basket",
                     relation={"parent_id": "table", "kind": "on"}),
    ]
    assert validate(plan, request_body).scene.objects[1].relation.kind == "inside"
    plan["objects"][1]["x"] = 0.8
    with pytest.raises(ValueError, match="shared center"):
        validate(plan, request_body)
    plan["objects"][1]["x"] = center[0]
    plan["objects"][1]["relation"]["parent_id"] = "missing"
    with pytest.raises(ValueError, match="existing parent"):
        validate(plan, request_body)


def test_footprint_and_relationship_cycle(plan, request_body):
    request_body["inventory"]["equipment"]["items"] = [
        {"id": "basket-inventory", "category": "prop", "name": "Basket", "quantity": 2},
    ]
    first = scene_object("prop", xy=(0.45, 0.55), source="inventory", id="basket", item_id="basket-inventory",
                         footprint={"width": 0.35, "depth": 0.16}, heading=90)
    second = scene_object("prop", xy=(0.45, 0.65), source="inventory", id="liner", item_id="basket-inventory",
                          relation={"parent_id": "basket", "kind": "inside"})
    plan["objects"] += [first, second]
    assert validate(plan, request_body).scene.objects[-1].relation.parent_id == "basket"
    second["x"] = 0.7
    with pytest.raises(ValueError, match="supporting footprint"):
        validate(plan, request_body)
    second["x"], second["y"] = first["x"], first["y"]
    first["relation"] = {"parent_id": "liner", "kind": "inside"}
    with pytest.raises(ValueError, match="cycle"):
        validate(plan, request_body)
    first.pop("relation")
    first["footprint"]["width"] = 3
    with pytest.raises(ValueError, match="footprints inside"):
        validate(plan, request_body)


def test_curtain_and_mounted_camera_require_the_confirmed_parent(plan, request_body):
    request_body["inventory"]["equipment"]["items"] = [
        {"id": "curtain", "category": "modifier", "name": "Curtain", "quantity": 1},
        {"id": "tripod", "category": "support", "name": "Tripod", "quantity": 1},
    ]
    request_body["inventory"]["environment"] = {"windows": "available", "window_placement": "side"}
    plan["objects"][0]["relation"] = {"parent_id": "tripod", "kind": "mounted"}
    plan["objects"] += [
        scene_object("window", xy=(0, 0.5), fixed=True, role="primary"),
        scene_object("modifier", xy=(0, 0.5), source="inventory", id="curtain", item_id="curtain",
                     relation={"parent_id": "window", "kind": "covers"}),
        scene_object("support", xy=(0.5, 0.2), source="inventory", id="tripod", item_id="tripod"),
    ]
    result = validate(plan, request_body)
    assert result.scene.objects[3].relation.kind == "covers"
    plan["objects"][3]["relation"]["parent_id"] = "tripod"
    with pytest.raises(ValueError, match="equipment categories"):
        validate(plan, request_body)
