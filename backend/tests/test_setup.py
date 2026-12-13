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


@pytest.mark.parametrize("allowed,existing,valid", [(None, None, False), (False, False, False), (True, True, True), (True, None, True)])
def test_optional_household_rules(plan, request_body, allowed, existing, valid):
    plan["optional_household_alternative"] = "If a white sheet is available, try bouncing light off it."
    request_body["inventory"]["creative"] = {"household_alternatives": allowed, "existing_equipment_only": existing}
    if valid:
        assert validate(plan, request_body).optional_household_alternative
    else:
        assert validate(plan, request_body).optional_household_alternative is None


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


def intent_reply(plan):
    data = deepcopy(plan)
    for obj in data["objects"]:
        source = obj.pop("source")
        item_id = obj.pop("item_id", None)
        obj["resource"] = f"item:{item_id}" if source == "inventory" else source
        obj["key"] = obj.pop("id")
        if obj["resource"] == "fixed_surface":
            obj["resource"] = "surface"
        for key in ("category", "fixed", "role"):
            obj.pop(key, None)
    if "lens_id" in data:
        lens = data.pop("lens_id")
        if lens:
            data["lens_resource"] = f"item:{lens}"
    return json.dumps(data)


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
    gateway = Gateway("{}", intent_reply(plan))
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
        gateway = Gateway(intent_reply(plan), GatewayTimeout())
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


def test_significant_prop_cannot_disappear_or_become_invented_inventory(plan, request_body):
    request_body["analysis"]["elements"] = [
        {"id": "pet", "label": "Animal", "role": "subject", "evidence": "The animal sits inside the container.",
         "confidence": "high", "relation": "inside", "related_id": "container"},
        {"id": "container", "label": "Fabric container", "role": "prop", "evidence": "Its rim frames the animal.",
         "confidence": "high"},
    ]
    request = SetupRequest.model_validate(request_body)
    def check():
        return validate_proposal(SetupProposal.model_validate(plan), request.inventory, scene_bounds(request.inventory), request.analysis)

    with pytest.raises(ValueError, match="Account for each"):
        check()
    plan["reference_decisions"] = [
        {"reference_id": "pet", "status": "represented", "object_id": "subject", "explanation": "Use the subject."},
        {"reference_id": "container", "status": "unavailable", "explanation": "The fabric rim cannot frame the subject without a container."},
    ]
    assert check().reference_decisions[1].status == "unavailable"
    plan["reference_decisions"][1].update(status="substitute", object_id="box")
    plan["objects"].append(scene_object("prop", xy=(.5, .55), source="inventory", id="box", item_id="box", form="vessel"))
    plan["objects"][1]["relation"] = {"kind": "inside", "parent_id": "box"}
    with pytest.raises(ValueError, match="listed inventory"):
        check()
    del plan["objects"][1]["relation"]
    request.inventory.equipment.items.append(SetupRequest.model_validate({
        **request_body, "inventory": {"equipment": {"items": [{"id": "box", "category": "prop", "name": "Open box", "quantity": 1}]}}
    }).inventory.equipment.items[0])
    with pytest.raises(ValueError, match="Preserve significant"):
        check()
    plan["objects"][1]["relation"] = {"kind": "inside", "parent_id": "box"}
    assert check().scene.objects[1].relation.parent_id == "box"


def test_measured_collision_and_floating_geometry(plan, request_body):
    request_body["inventory"]["environment"] = {"dimensions": {"unit": "m", "width": 4, "length": 4, "height": 3}}
    request_body["inventory"]["equipment"]["items"] = [
        {"id": "blocks", "category": "prop", "name": "Blocks", "quantity": 2},
    ]
    dims = {"width": .4, "depth": .6, "height": .4}
    plan["objects"] += [
        scene_object("prop", xy=(2, 2), source="inventory", id="first", item_id="blocks", footprint=dims, base_elevation=0),
        scene_object("prop", xy=(2.15, 2), source="inventory", id="second", item_id="blocks", footprint=dims, base_elevation=0),
    ]
    with pytest.raises(ValueError, match="intersecting measured volumes"):
        validate(plan, request_body)
    plan["objects"][-1].update(x=3, base_elevation=.5)
    with pytest.raises(ValueError, match="support or container"):
        validate(plan, request_body)
    plan["objects"][-1].update(x=2, base_elevation=.4, relation={"kind": "on", "parent_id": "first"})
    assert validate(plan, request_body).scene.objects[-1].base_elevation == .4
    plan["objects"][-1]["base_elevation"] = .31
    with pytest.raises(ValueError, match="touch"):
        validate(plan, request_body)


@pytest.mark.anyio
async def test_truncated_completion_gets_one_larger_compact_retry(plan, request_body):
    class RecordingGateway(Gateway):
        budgets = []

        async def complete(self, messages, *, max_tokens):
            self.budgets.append(max_tokens)
            return await super().complete(messages, max_tokens=max_tokens)

    gateway = RecordingGateway(InvalidGatewayResponse("truncated"), intent_reply(plan))
    result = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert result.direction == plan["direction"]
    assert gateway.budgets == [6000, 8500]
    assert "truncated" in gateway.calls[1][-1]["content"]


@pytest.mark.anyio
async def test_missing_reference_mapping_is_visible_and_never_creates_inventory(plan, request_body):
    request_body["analysis"]["elements"] = [
        {"id": "table", "label": "Backdrop table", "role": "surface",
         "evidence": "A narrow work surface supports the subject.", "confidence": "medium"},
    ]
    gateway = Gateway(intent_reply(plan))
    result = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert [obj.category for obj in result.scene.objects] == ["camera", "subject"]
    decision = result.reference_decisions[0]
    assert (decision.reference_id, decision.status, decision.object_id) == ("table", "unresolved", None)
    assert "Backdrop table" in decision.explanation
    assert len(gateway.calls) == 1


@pytest.mark.anyio
async def test_filtered_completion_does_not_retry(request_body):
    gateway = Gateway(InvalidGatewayResponse("filtered"))
    with pytest.raises(InvalidGatewayResponse, match="filtered"):
        await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert len(gateway.calls) == 1


@pytest.mark.anyio
@pytest.mark.parametrize(("object_id", "actual"), [(None, "missing"), ("gone", "missing"), ("camera", "camera")])
async def test_bad_mapping_is_repaired_by_unique_scene_name_and_role(plan, request_body, caplog, object_id, actual):
    request_body["analysis"]["elements"] = [
        {"id": "main-subject", "label": "Ceramic figure", "role": "subject",
         "evidence": "Private reference notes", "confidence": "high"},
    ]
    plan["objects"][1]["label"] = "ceramic  FIGURE"
    plan["reference_decisions"] = [
        {"reference_id": "main-subject", "status": "represented", "object_id": object_id,
         "explanation": "Private model explanation"},
    ]
    gateway = Gateway(intent_reply(plan))
    setup = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert setup.reference_decisions[0].object_id == "subject"
    assert len(gateway.calls) == 1
    assert f"reference_id=main-subject target_object_id={object_id} expected_categories=subject actual_category={actual}" in caplog.text
    assert "Private" not in caplog.text
    assert "Ceramic figure" not in caplog.text


@pytest.mark.anyio
async def test_incompatible_mapping_without_semantic_match_needs_confirmation(plan, request_body):
    request_body["analysis"]["elements"] = [
        {"id": "ridge", "label": "Distant ridge", "role": "background",
         "evidence": "The ridge defines the horizon.", "confidence": "high"},
    ]
    plan["reference_decisions"] = [
        {"reference_id": "ridge", "status": "represented", "object_id": "subject", "explanation": "Use the subject."},
    ]
    gateway = Gateway(intent_reply(plan))
    setup = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    decision = setup.reference_decisions[0]
    assert decision.status == "unresolved"
    assert decision.object_id is None
    assert "Distant ridge" in decision.explanation
    assert len(gateway.calls) == 1


@pytest.mark.anyio
@pytest.mark.parametrize("invalid", ["geometry", "unsupported", "missing-camera", "relationship"])
async def test_mapping_repair_does_not_rescue_invalid_scene(plan, request_body, invalid):
    request_body["analysis"]["elements"] = [
        {"id": "lead", "label": "Subject", "role": "subject", "evidence": "Visible", "confidence": "high"},
    ]
    plan["reference_decisions"] = [
        {"reference_id": "lead", "status": "represented", "object_id": "gone", "explanation": "Wrong ID"},
    ]
    if invalid == "geometry":
        plan["objects"][1]["x"] = 1.5
    elif invalid == "unsupported":
        plan["objects"].append(scene_object("prop", source="inventory", item_id="unowned", xy=(.4, .4)))
    elif invalid == "missing-camera":
        plan["objects"][0].update(id="other", category="prop", source="inventory")
    else:
        plan["objects"][1]["relation"] = {"kind": "inside", "parent_id": "camera"}
    gateway = Gateway(intent_reply(plan), intent_reply(plan))
    with pytest.raises(InvalidGatewayResponse):
        await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert len(gateway.calls) == 2


@pytest.mark.anyio
async def test_two_same_name_candidates_do_not_get_guessed(plan, request_body):
    request_body["analysis"]["elements"] = [
        {"id": "vessel", "label": "Vase", "role": "prop", "evidence": "Visible on the side.", "confidence": "high"},
    ]
    request_body["inventory"]["equipment"]["items"] = [
        {"id": "vases", "name": "Vase", "category": "prop", "quantity": 2},
    ]
    plan["objects"] += [
        scene_object("prop", xy=(.3, .4), source="inventory", id="vase-left", item_id="vases", label="Vase"),
        scene_object("prop", xy=(.7, .4), source="inventory", id="vase-right", item_id="vases", label="Vase"),
    ]
    plan["reference_decisions"] = [
        {"reference_id": "vessel", "status": "represented", "object_id": "gone", "explanation": "Wrong ID"},
    ]
    setup = await StudioDirector(Gateway(intent_reply(plan))).generate(SetupRequest.model_validate(request_body))
    assert setup.reference_decisions[0].status == "unresolved"
    assert len(setup.scene.objects) == 4


@pytest.mark.anyio
async def test_resolver_keeps_nested_plan_and_separates_optional_household_idea(plan, request_body):
    request_body["inventory"] = {
        "equipment": {"camera_type": "smartphone", "items": [
            {"id": "gear-1", "name": "Fabric container", "category": "prop", "quantity": 1},
        ]},
        "environment": {"fixed_surfaces": "Work table", "windows": "available", "window_placement": "behind"},
        "creative": {"existing_equipment_only": True, "household_alternatives": True},
    }
    intent = json.loads(intent_reply(plan))
    intent["optional_household_alternative"] = "Try a white towel to bounce more light."
    subject = intent["objects"][1]
    subject.pop("x")
    subject.pop("y")
    subject["relation"] = {"kind": "inside", "parent_id": "container"}
    intent["objects"] += [
        {"resource": "surface", "key": "worktop", "x": .5, "y": .6, "placement": "Use the work table.", "purpose": "Support the container."},
        {"resource": "fabric  CONTAINER", "key": "container", "relation": {"kind": "on", "parent_id": "worktop"},
         "placement": "Set it on the worktop.", "purpose": "Frame the subject."},
        {"resource": "window", "item_id": "gear-1", "source": "inventory", "fixed": False, "x": .5, "y": 1,
         "placement": "Leave the window in place.", "purpose": "Backlight the subject."},
    ]
    gateway = Gateway(json.dumps(intent))
    setup = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    objects = {obj.id: obj for obj in setup.scene.objects}
    assert len(gateway.calls) == 1
    assert objects["window-1"].source == "window"
    assert objects["window-1"].fixed is True
    assert objects["window-1"].item_id is None
    assert objects["subject"].relation.parent_id == "prop-1"
    assert objects["prop-1"].relation.parent_id == "background-1"
    assert (objects["subject"].x, objects["subject"].y) == (.5, .6)
    assert {obj.item_id for obj in objects.values()} == {None, "gear-1"}
    assert "If separately available" in setup.optional_household_alternative
    assert "towel" in setup.optional_household_alternative


@pytest.mark.anyio
@pytest.mark.parametrize("resource", ["item:unknown", "White towel", "ambiguous light"])
async def test_unconfirmed_or_ambiguous_executable_resource_is_rejected(plan, request_body, resource):
    request_body["inventory"]["creative"] = {"existing_equipment_only": True, "household_alternatives": True}
    request_body["inventory"]["equipment"]["items"] = [
        {"id": name, "name": "Ambiguous light", "category": "light", "quantity": 1} for name in ("left", "right")
    ]
    intent = json.loads(intent_reply(plan))
    intent["objects"].append({"resource": resource, "x": .2, "y": .7, "purpose": "Add light.", "placement": "Set it beside the subject."})
    gateway = Gateway(json.dumps(intent), json.dumps(intent))
    with pytest.raises(InvalidGatewayResponse):
        await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert len(gateway.calls) == 2


@pytest.mark.anyio
async def test_unusable_optional_suggestion_does_not_block_setup(plan, request_body):
    intent = json.loads(intent_reply(plan))
    intent["optional_household_alternative"] = {"unrecognized": "Optional idea"}
    gateway = Gateway(json.dumps(intent))
    result = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    assert result.optional_household_alternative is None
    assert len(gateway.calls) == 1


@pytest.mark.anyio
@pytest.mark.parametrize("mode", ["shared-anchor", "no-anchor", "ambiguous", "wrong-relationship"])
async def test_confirmed_reference_prop_alignment(plan, request_body, mode):
    elements = [
        {"id": "subject", "label": "Ceramic vessel", "role": "subject", "relation": "inside", "related_id": "tray"},
        {"id": "tray", "label": "Display tray", "role": "prop", "relation": "on", "related_id": "table"},
        {"id": "table", "label": "Work table", "role": "surface"},
    ]
    request_body["analysis"]["elements"] = [
        {**element, "evidence": "Visible in the arranged still life.", "confidence": "high"} for element in elements
    ]
    request_body["inventory"]["environment"] = {"fixed_surfaces": "Work table"}
    items = [
        {"id": "custom-tray", "name": "Display-tray", "category": "prop", "quantity": 1},
        {"id": "spare", "name": "Spare vase", "category": "prop", "quantity": 1},
    ]
    if mode == "ambiguous":
        items.append({**items[0], "id": "second-tray"})
    request_body["inventory"]["equipment"]["items"] = items
    intent = json.loads(intent_reply(plan))
    table_y = .7 if mode == "no-anchor" else .55
    intent["objects"].append({
        "resource": "surface", "key": "table", "x": .5, "y": table_y,
        "placement": "Use the table.", "purpose": "Support the still life.",
    })
    intent["reference_decisions"] = [
        {"reference_id": "subject", "status": "represented", "object_id": "subject", "explanation": "Use the vessel."},
    ]
    if mode == "wrong-relationship":
        intent["objects"].append({
            "resource": "item:custom-tray", "key": "tray", "x": .5, "y": .55,
            "relation": {"kind": "on", "parent_id": "table"},
            "placement": "Place the tray on the table.", "purpose": "Recreate the layout.",
        })
    gateway = Gateway(json.dumps(intent))
    setup = await StudioDirector(gateway).generate(SetupRequest.model_validate(request_body))
    inputs = json.loads(gateway.calls[0][1]["content"])["inputs"]
    assert inputs["confirmed_reference_matches"].get("tray") == (None if mode == "ambiguous" else "item:custom-tray")
    assert "spare" not in str(inputs["confirmed_reference_matches"])
    assert all(obj.item_id != "spare" for obj in setup.scene.objects)
    decisions = {decision.reference_id: decision for decision in setup.reference_decisions}
    subject = next(obj for obj in setup.scene.objects if obj.category == "subject")
    tray = next((obj for obj in setup.scene.objects if obj.item_id == "custom-tray"), None)
    if mode == "shared-anchor":
        assert tray and tray.relation.kind == "on"
        assert tray.relation.parent_id == decisions["table"].object_id
        assert subject.relation.kind == "inside" and subject.relation.parent_id == tray.id
        assert decisions["tray"].status == "represented"
    else:
        assert bool(tray) == (mode == "wrong-relationship")
        assert decisions["tray"].status == "unresolved"
        assert "Confirm" in decisions["tray"].explanation
    assert len(gateway.calls) == 1
