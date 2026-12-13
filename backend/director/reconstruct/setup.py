from collections import Counter
from math import cos, isclose, radians, sin
from typing import Annotated, Literal

from pydantic import Field, StringConstraints, model_validator

from director.analysis.schemas import ReferenceAnalysis
from director.reconstruct.schemas import CameraControl, Environment, EquipmentItem, Inventory, InventoryModel, Length, ShortText

Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
Coordinate = Annotated[float, Field(ge=0, allow_inf_nan=False)]
SceneId = Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]{0,47}$")]


class SetupRequest(InventoryModel):
    analysis: ReferenceAnalysis
    inventory: Inventory


class Footprint(InventoryModel):
    width: Length
    depth: Length


class SpatialRelation(InventoryModel):
    parent_id: SceneId
    kind: Literal["on", "inside", "mounted", "shapes", "covers"]


class SceneObject(InventoryModel):
    id: SceneId
    category: Literal["camera", "subject", "light", "window", "modifier", "background", "prop", "support"]
    label: ShortText
    short_label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)] | None = None
    appearance: Literal["person", "cat", "dog", "product", "basket", "table", "curtain"] | None = None
    footprint: Footprint | None = None
    relation: SpatialRelation | None = None
    source: Literal["camera", "subject", "inventory", "window", "ambient", "fixed_surface"]
    item_id: ShortText | None = None
    x: Coordinate
    y: Coordinate
    heading: Annotated[float, Field(ge=0, lt=360, allow_inf_nan=False)]
    elevation: Coordinate | None = None
    fixed: bool
    role: Literal["primary", "supplementary"] | None = None
    purpose: Note
    placement: Note
    reference_cue: Note


class CameraSetting(InventoryModel):
    control: CameraControl
    value: ShortText
    reason: Note


class SetupProposal(InventoryModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=56)] | None = None
    direction: Note
    strategy: Note
    framing: Note
    lens_id: ShortText | None = None
    settings: list[CameraSetting] = Field(max_length=6)
    objects: list[SceneObject] = Field(min_length=2, max_length=18)
    compromises: list[Note] = Field(min_length=1, max_length=5)
    clarifications: list[Note] = Field(max_length=4)
    clearance_check: Note | None = None
    optional_household_alternative: Note | None = None

    @model_validator(mode="after")
    def required_objects(self):
        if len({obj.id for obj in self.objects}) != len(self.objects):
            raise ValueError("Use unique scene object IDs.")
        counts = Counter(obj.category for obj in self.objects)
        if counts["camera"] != 1 or counts["subject"] != 1:
            raise ValueError("Include exactly one camera and one subject.")
        if len({setting.control for setting in self.settings}) != len(self.settings):
            raise ValueError("Use each camera control at most once.")
        return self


class SceneBounds(InventoryModel):
    unit: Literal["m", "ft", "relative"]
    width: Length
    depth: Length
    height: Length | None = None


class Scene(InventoryModel):
    bounds: SceneBounds
    objects: list[SceneObject] = Field(min_length=2, max_length=18)


class PhotographySetup(InventoryModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=56)] | None = None
    direction: Note
    strategy: Note
    framing: Note
    lens_id: ShortText | None
    settings: list[CameraSetting]
    scene: Scene
    compromises: list[Note]
    clarifications: list[Note]
    clearance_check: Note | None
    optional_household_alternative: Note | None


def scene_bounds(inventory: Inventory) -> SceneBounds:
    dimensions = inventory.environment.dimensions
    if dimensions.unit and dimensions.width is not None and dimensions.length is not None:
        return SceneBounds(
            unit=dimensions.unit, width=dimensions.width, depth=dimensions.length, height=dimensions.height,
        )
    return SceneBounds(unit="relative", width=1, depth=1)


def validate_proposal(proposal: SetupProposal, inventory: Inventory, bounds: SceneBounds) -> PhotographySetup:
    validate_relationships(proposal.objects, bounds)
    equipment = inventory.equipment
    environment = inventory.environment
    items = {item.id: item for item in equipment.items}
    used: Counter[str] = Counter()
    if proposal.lens_id is not None:
        lens = items.get(proposal.lens_id)
        if lens is None or lens.category != "lens":
            raise ValueError("Use a listed lens ID or null.")
        used[lens.id] += 1
    if any(setting.control not in equipment.camera_controls for setting in proposal.settings):
        raise ValueError("Use only explicitly confirmed camera controls.")

    subject = next(obj for obj in proposal.objects if obj.category == "subject")
    camera = next(obj for obj in proposal.objects if obj.category == "camera")
    if (subject.x, subject.y) == (camera.x, camera.y):
        raise ValueError("Place the camera and subject at distinct positions.")
    if environment.movement_restrictions and not proposal.clearance_check:
        raise ValueError("Include a clearance check for the user's placement restrictions.")
    if proposal.optional_household_alternative and (
        inventory.creative.household_alternatives is not True or inventory.creative.existing_equipment_only is True
    ):
        raise ValueError("Leave unconfirmed household alternatives out of this plan.")

    window_count = 0
    lighting_roles: Counter[str] = Counter()
    for obj in proposal.objects:
        if obj.x > bounds.width or obj.y > bounds.depth:
            raise ValueError("Keep all coordinates within the supplied scene boundaries.")
        if obj.elevation is not None and (
            bounds.unit == "relative" or (bounds.height is not None and obj.elevation > bounds.height)
        ):
            raise ValueError("Omit numeric elevations for relative scenes and respect a known ceiling.")
        if obj.fixed != (obj.source in {"window", "ambient", "fixed_surface"}):
            raise ValueError("Mark stationary environmental features fixed and proposed equipment movable.")

        required_category = {"camera": "camera", "subject": "subject", "window": "window", "ambient": "light",
                             "fixed_surface": "background"}.get(obj.source)
        if required_category and obj.category != required_category:
            raise ValueError("Match the object category to its source.")
        if obj.source == "inventory":
            item = items.get(obj.item_id or "")
            if item is None or item.category != obj.category or obj.category == "lens":
                raise ValueError("Use a listed inventory ID of the corresponding category.")
            if item.id == "light:Window light":
                raise ValueError("Represent window light as a fixed window with no inventory assignment.")
            used[item.id] += 1
        elif obj.item_id is not None:
            raise ValueError("Only inventory objects may carry an item ID.")

        if obj.source == "window":
            window_count += 1
            validate_window(obj, subject, environment, items, bounds)
        if obj.source == "ambient" and environment.location != "outdoor":
            raise ValueError("Use ambient daylight only as a conditional source outdoors.")
        if obj.source == "fixed_surface" and not environment.fixed_surfaces:
            raise ValueError("Only use fixed surfaces described in the inventory.")

        if obj.category in {"light", "window"}:
            if obj.role is None:
                raise ValueError("Assign each light a primary or supplementary role.")
            lighting_roles[obj.role] += 1
        elif obj.role is not None:
            raise ValueError("Only lights and windows may have lighting roles.")

    if sum(obj.source == "ambient" for obj in proposal.objects) > 1:
        raise ValueError("Represent outdoor ambient daylight as one source.")
    if window_count and environment.window_placement is None and not proposal.clarifications:
        raise ValueError("Ask the photographer to confirm which wall holds the window.")
    if window_count > 1 and environment.window_placement != "multiple":
        raise ValueError("Use at most one window unless multiple directions are confirmed.")
    if lighting_roles["primary"] != int(bool(lighting_roles)):
        raise ValueError("Use exactly one primary light when including lighting objects.")
    if not lighting_roles and not proposal.clarifications:
        raise ValueError("Ask a targeted lighting question when no light source is confirmed.")
    if any(count > items[item_id].quantity for item_id, count in used.items()):
        raise ValueError("Use no more copies of each item than the inventory provides.")
    return PhotographySetup(
        **proposal.model_dump(exclude={"objects"}),
        scene=Scene(bounds=bounds, objects=proposal.objects),
    )


def validate_relationships(objects: list[SceneObject], bounds: SceneBounds) -> None:
    by_id = {obj.id: obj for obj in objects}
    categories = {
        "on": ({"subject", "prop", "camera", "light"}, {"background", "prop"}),
        "inside": ({"subject", "prop"}, {"prop"}),
        "mounted": ({"camera", "light", "modifier"}, {"support"}),
        "shapes": ({"modifier"}, {"light"}),
        "covers": ({"modifier"}, {"window"}),
    }

    for obj in objects:
        if obj.footprint:
            theta = radians(obj.heading)
            hx = (abs(cos(theta)) * obj.footprint.width + abs(sin(theta)) * obj.footprint.depth) / 2
            hy = (abs(sin(theta)) * obj.footprint.width + abs(cos(theta)) * obj.footprint.depth) / 2
            if (obj.x - hx < -1e-8 or obj.x + hx > bounds.width + 1e-8
                or obj.y - hy < -1e-8 or obj.y + hy > bounds.depth + 1e-8):
                raise ValueError("Keep supplied footprints inside the working area; omit footprints for boundary features.")
        relation = obj.relation
        if relation is None:
            continue
        parent = by_id.get(relation.parent_id)
        if parent is None or parent is obj:
            raise ValueError("Attach each object to a different, existing parent object.")
        allowed_child, allowed_parent = categories[relation.kind]
        if obj.category not in allowed_child or parent.category not in allowed_parent:
            raise ValueError("Match the relationship to the child and parent equipment categories.")
        if relation.kind in {"on", "inside", "mounted", "covers"}:
            dx, dy = obj.x - parent.x, obj.y - parent.y
            theta = radians(parent.heading)
            if parent.footprint and relation.kind in {"on", "inside"}:
                if (abs(dx * cos(theta) - dy * sin(theta)) > parent.footprint.width / 2
                    or abs(dx * sin(theta) + dy * cos(theta)) > parent.footprint.depth / 2):
                    raise ValueError("Align a supported or contained object with its supporting footprint.")
            elif abs(dx) > 1e-7 or abs(dy) > 1e-7:
                raise ValueError("Use a shared center for attached, contained, or supported objects without a footprint.")
        seen = {obj.id}
        ancestor = parent
        while ancestor is not None:
            if ancestor.id in seen:
                raise ValueError("Object relationships cannot form a cycle.")
            seen.add(ancestor.id)
            ancestor = by_id.get(ancestor.relation.parent_id) if ancestor.relation else None


def validate_window(
    obj: SceneObject,
    subject: SceneObject,
    environment: Environment,
    items: dict[str, EquipmentItem],
    bounds: SceneBounds,
) -> None:
    if environment.windows == "none" or (
        environment.windows != "available" and "light:Window light" not in items
    ):
        raise ValueError("Only use an available window.")
    if not any(isclose(value, edge, abs_tol=1e-8) for value, edge in (
        (obj.x, 0), (obj.x, bounds.width), (obj.y, 0), (obj.y, bounds.depth),
    )):
        raise ValueError("Anchor a fixed window on a scene boundary.")
    side = environment.window_placement
    # Near and far are with respect to the camera-side coordinate convention.
    if (side == "front" and not (obj.y == 0 and obj.y < subject.y)
        or side == "behind" and not (obj.y == bounds.depth and obj.y > subject.y)
        or side == "side" and not isclose(abs(obj.x - bounds.width / 2), bounds.width / 2, abs_tol=1e-8)):
        raise ValueError("Keep the window on its confirmed side of the subject.")
