from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
PracticalNotes = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1200)]
CameraControl = Literal["iso", "shutter", "aperture", "white_balance", "exposure_compensation", "exposure_lock"]
Length = Annotated[float, Field(gt=0, allow_inf_nan=False)]


class InventoryModel(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class EquipmentItem(InventoryModel):
    id: ShortText
    category: Literal["lens", "light", "modifier", "support", "background", "prop"]
    name: ShortText
    quantity: Annotated[int, Field(ge=1, le=999)]


class Equipment(InventoryModel):
    camera_type: Literal["smartphone", "dslr", "mirrorless", "compact", "other"] | None = None
    camera_model: ShortText | None = None
    camera_controls: Annotated[list[CameraControl], Field(max_length=6)] = Field(default_factory=list)
    items: list[EquipmentItem] = Field(default_factory=list, max_length=80)

    @field_validator("items")
    @classmethod
    def unique_items(cls, items: list[EquipmentItem]) -> list[EquipmentItem]:
        if len({item.id for item in items}) != len(items):
            raise ValueError("Each inventory item must have a unique identifier.")
        return items


class Dimensions(InventoryModel):
    unit: Literal["m", "ft"] | None = None
    length: Length | None = None
    width: Length | None = None
    height: Length | None = None

    @field_validator("length", "width", "height")
    @classmethod
    def units_required(cls, value: float | None, info) -> float | None:
        if value is not None and info.data.get("unit") is None:
            raise ValueError("Choose meters or feet for measured dimensions.")
        return value


class Environment(InventoryModel):
    location: Literal["indoor", "outdoor"] | None = None
    available_space: Literal["compact", "moderate", "open"] | None = None
    dimensions: Dimensions = Field(default_factory=Dimensions)
    windows: Literal["available", "none"] | None = None
    window_placement: Literal["front", "side", "behind", "multiple"] | None = None
    ambient_control: Literal["yes", "partial", "no"] | None = None
    fixed_surfaces: PracticalNotes | None = None
    subject_type: Literal["person", "object", "food", "animal", "other"] | None = None
    subject_size: Literal["small", "medium", "large"] | None = None
    movement_restrictions: PracticalNotes | None = None

    @field_validator("window_placement")
    @classmethod
    def placement_requires_window(cls, value: str | None, info) -> str | None:
        if value is not None and info.data.get("windows") != "available":
            raise ValueError("Describe window placement only when a window is available.")
        return value


class CreativeConstraints(InventoryModel):
    existing_equipment_only: bool | None = None
    household_alternatives: bool | None = None
    priority: Literal["similarity", "simplicity", "balanced"] | None = None
    notes: PracticalNotes | None = None


class Inventory(InventoryModel):
    equipment: Equipment = Field(default_factory=Equipment)
    environment: Environment = Field(default_factory=Environment)
    creative: CreativeConstraints = Field(default_factory=CreativeConstraints)
