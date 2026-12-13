import httpx
import pytest
from pydantic import ValidationError

from director.main import app
from director.reconstruct.schemas import Inventory


def test_empty_and_smartphone_only_inventories_keep_unknowns():
    empty = Inventory()
    assert empty.equipment.camera_type is None
    assert empty.equipment.items == []
    assert empty.environment.dimensions.model_dump() == {
        "unit": None, "length": None, "width": None, "height": None,
    }
    assert empty.creative.existing_equipment_only is None

    phone = Inventory.model_validate({"equipment": {"camera_type": "smartphone"}})
    assert phone.equipment.camera_type == "smartphone"
    assert phone.equipment.camera_model is None
    assert phone.equipment.items == []


def test_professional_inventory_can_mix_presets_and_custom_items():
    inventory = Inventory.model_validate({
        "equipment": {
            "camera_type": "mirrorless",
            "camera_model": " Custom camera body ",
            "items": [
                {"id": "lens-1", "category": "lens", "name": " 50 mm lens ", "quantity": 1},
                {"id": "light-1", "category": "light", "name": "Continuous LED", "quantity": 2},
                {"id": "prop-1", "category": "prop", "name": "陶器 — ceramic cup", "quantity": 1},
            ],
        },
        "environment": {
            "location": "indoor",
            "dimensions": {"unit": "m", "length": 3.25},
            "windows": "available",
            "window_placement": "side",
        },
        "creative": {"existing_equipment_only": True, "household_alternatives": False, "priority": "similarity"},
    })
    assert inventory.equipment.camera_model == "Custom camera body"
    assert [item.name for item in inventory.equipment.items] == ["50 mm lens", "Continuous LED", "陶器 — ceramic cup"]
    assert inventory.environment.dimensions.width is None
    assert inventory.environment.dimensions.length == 3.25
    assert inventory.creative.household_alternatives is False


@pytest.mark.parametrize("row", [
    {"id": "x", "category": "light", "name": "Lamp", "quantity": 0},
    {"id": "x", "category": "prop", "name": "Lamp", "quantity": 1000},
    {"id": "x", "category": "prop", "name": "Lamp", "quantity": 1.5},
    {"id": "x", "category": "prop", "name": "Lamp", "quantity": "1"},
    {"id": "x", "category": "lens", "name": " ", "quantity": 1},
    {"id": "x", "category": "lens", "name": "A" * 121, "quantity": 1},
    {"id": "x", "category": "unrecognized", "name": "Lamp", "quantity": 1},
])
def test_invalid_equipment_rows(row):
    with pytest.raises(ValidationError):
        Inventory.model_validate({"equipment": {"items": [row]}})


def test_duplicate_ids_and_oversized_lists_are_invalid():
    row = {"id": "custom-id", "category": "background", "name": "Backdrop", "quantity": 1}
    with pytest.raises(ValidationError, match="unique identifier"):
        Inventory.model_validate({"equipment": {"items": [row, row]}})
    with pytest.raises(ValidationError, match="at most 80 items"):
        Inventory.model_validate({"equipment": {"items": [{**row, "id": str(i)} for i in range(81)]}})


@pytest.mark.parametrize("environment", [
    {"dimensions": {"width": 2}},
    {"dimensions": {"unit": "cm", "width": 2}},
    {"dimensions": {"unit": "ft", "width": -2}},
    {"dimensions": {"unit": "m", "width": 0}},
    {"dimensions": {"unit": "m", "width": float("inf")}},
    {"windows": "none", "window_placement": "side"},
    {"window_placement": "front"},
    {"unexpected": True},
])
def test_invalid_environment(environment):
    with pytest.raises(ValidationError):
        Inventory.model_validate({"environment": environment})


@pytest.mark.parametrize("creative", [
    {"existing_equipment_only": "yes"},
    {"priority": "professional"},
    {"notes": "A" * 1201},
])
def test_invalid_creative_constraints(creative):
    with pytest.raises(ValidationError):
        Inventory.model_validate({"creative": creative})


@pytest.fixture
def anyio_backend():
    return "asyncio"


@pytest.mark.anyio
async def test_inventory_endpoint_uses_schema():
    route = "/api/reconstruct/inventory/validate"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as http:
        response = await http.post(route, json={"equipment": {"camera_type": "smartphone"}})
        assert response.status_code == 200
        assert response.json()["equipment"]["camera_type"] == "smartphone"
        response = await http.post(route, json={"equipment": {"camera_type": "brand"}})
        assert response.status_code == 422
