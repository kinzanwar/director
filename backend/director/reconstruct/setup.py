from collections import Counter
import logging
from itertools import combinations
from math import cos, isclose, radians, sin
from typing import Annotated, Literal

from pydantic import Field, StringConstraints, model_validator

from director.analysis.schemas import ReferenceAnalysis
from director.reconstruct.schemas import CameraControl, Environment, EquipmentItem, Inventory, InventoryModel, Length, ShortText

logger = logging.getLogger(__name__)

REFERENCE_CATEGORIES = {
    "subject": {"subject"}, "prop": {"prop"}, "surface": {"background", "prop", "support"},
    "background": {"background"}, "light": {"light", "window"},
}

Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]
Coordinate = Annotated[float, Field(ge=0, allow_inf_nan=False)]
SceneId = Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]{0,47}$")]


class SetupRequest(InventoryModel):
    analysis: ReferenceAnalysis
    inventory: Inventory


class Footprint(InventoryModel):
    width: Length
    depth: Length
    height: Length | None = None


class SpatialRelation(InventoryModel):
    parent_id: SceneId
    kind: Literal["on", "inside", "mounted", "shapes", "covers", "beneath", "behind", "in_front_of", "beside", "attached"]


class SceneObject(InventoryModel):
    id: SceneId
    category: Literal["camera", "subject", "light", "window", "modifier", "background", "prop", "support"]
    label: ShortText
    short_label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=24)] | None = None
    appearance: Literal["person", "cat", "dog", "product", "basket", "table", "curtain"] | None = None
    form: Literal["block", "cylinder", "oval", "tapered", "plane", "vessel", "bottle", "plate", "group", "seated", "terrain"] | None = None
    size_hint: Literal["small", "medium", "large"] | None = None
    confidence: Literal["low", "medium", "high"] | None = None
    target_id: SceneId | None = None
    footprint: Footprint | None = None
    relation: SpatialRelation | None = None
    source: Literal["camera", "subject", "inventory", "window", "ambient", "fixed_surface"]
    item_id: ShortText | None = None
    x: Coordinate
    y: Coordinate
    heading: Annotated[float, Field(ge=0, lt=360, allow_inf_nan=False)]
    elevation: Coordinate | None = None
    base_elevation: Coordinate | None = None
    fixed: bool
    role: Literal["primary", "supplementary"] | None = None
    purpose: Note
    placement: Note
    reference_cue: Note


class CameraSetting(InventoryModel):
    control: CameraControl
    value: ShortText
    reason: Note


class ReferenceDecision(InventoryModel):
    reference_id: SceneId
    status: Literal["represented", "substitute", "unavailable", "unresolved"]
    object_id: SceneId | None = None
    explanation: Note


class SetupProposal(InventoryModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=56)] | None = None
    direction: Note
    strategy: Note
    framing: Note
    lens_id: ShortText | None = None
    settings: list[CameraSetting] = Field(default_factory=list, max_length=6)
    objects: list[SceneObject] = Field(min_length=2, max_length=18)
    reference_decisions: list[ReferenceDecision] = Field(default_factory=list, max_length=8)
    compromises: list[Note] = Field(min_length=1, max_length=5)
    clarifications: list[Note] = Field(default_factory=list, max_length=4)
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
    reference_decisions: list[ReferenceDecision] = Field(default_factory=list, max_length=8)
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


def validate_proposal(proposal: SetupProposal, inventory: Inventory, bounds: SceneBounds, analysis: ReferenceAnalysis | None = None) -> PhotographySetup:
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
    # Suggestions never participate in executable resource selection.
    alternative = proposal.optional_household_alternative if inventory.creative.household_alternatives is True else None
    if alternative:
        alternative = f"If separately available (optional): {alternative}"[:400]
    proposal = proposal.model_copy(update={"optional_household_alternative": alternative})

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
    if analysis is not None:
        proposal = repair_reference_mappings(proposal, analysis)
        validate_reference_decisions(proposal, analysis)
    return PhotographySetup(
        **proposal.model_dump(exclude={"objects"}),
        scene=Scene(bounds=bounds, objects=proposal.objects),
    )


def repair_reference_mappings(proposal: SetupProposal, analysis: ReferenceAnalysis) -> SetupProposal:
    objects = {obj.id: obj for obj in proposal.objects}
    elements = {element.id: element for element in analysis.elements}
    decisions = {decision.reference_id: decision for decision in proposal.reference_decisions}
    if len(decisions) != len(proposal.reference_decisions) or decisions.keys() != elements.keys():
        return proposal

    def normalize(label: str) -> str:
        return " ".join(label.casefold().split())

    def matches_relationships(reference_id: str, candidate: SceneObject) -> bool:
        for element in analysis.elements:
            if element.confidence == "low" or not element.related_id or element.relation not in {"on", "inside"}:
                continue
            if reference_id == element.id:
                parent = objects.get(decisions[element.related_id].object_id or "")
                if parent and (not candidate.relation or candidate.relation.parent_id != parent.id
                               or candidate.relation.kind != element.relation):
                    return False
            if reference_id == element.related_id:
                child = objects.get(decisions[element.id].object_id or "")
                if child and (not child.relation or child.relation.parent_id != candidate.id
                              or child.relation.kind != element.relation):
                    return False
        return True

    for reference_id, decision in decisions.items():
        if decision.status not in {"represented", "substitute"}:
            continue
        element = elements[reference_id]
        expected = REFERENCE_CATEGORIES[element.role]
        target = objects.get(decision.object_id or "")
        if target and target.category in expected:
            continue
        # IDs are bounded slug fields. Do not log names, notes, evidence, or model replies.
        logger.warning("Reference mapping rejected: reference_id=%s target_object_id=%s expected_categories=%s actual_category=%s",
                       reference_id, decision.object_id, "|".join(sorted(expected)), target.category if target else "missing")
        claimed = {other.object_id for key, other in decisions.items() if key != reference_id}
        candidates = [obj for obj in objects.values() if obj.category in expected and obj.id not in claimed
                      and normalize(obj.label) == normalize(element.label)]
        if decision.status == "represented" and len(candidates) == 1 and matches_relationships(reference_id, candidates[0]):
            decisions[reference_id] = decision.model_copy(update={
                "object_id": candidates[0].id, "explanation": "Matched the existing scene object by name and role.",
            })
        else:
            decisions[reference_id] = ReferenceDecision(
                reference_id=reference_id, status="unresolved",
                explanation=f"Confirm whether {element.label} can be recreated with the planned equipment.",
            )
    return proposal.model_copy(update={"reference_decisions": list(decisions.values())})


def validate_reference_decisions(proposal: SetupProposal, analysis: ReferenceAnalysis) -> None:
    decisions = {decision.reference_id: decision for decision in proposal.reference_decisions}
    if len(decisions) != len(proposal.reference_decisions) or decisions.keys() != {element.id for element in analysis.elements}:
        raise ValueError("Account for each reference element exactly once.")
    objects = {obj.id: obj for obj in proposal.objects}
    for element in analysis.elements:
        decision = decisions[element.id]
        if decision.status in {"unavailable", "unresolved"}:
            if decision.object_id is not None:
                raise ValueError("An unavailable feature cannot reference a scene object.")
            continue
        obj = objects.get(decision.object_id or "")
        if obj is None or obj.category not in REFERENCE_CATEGORIES[element.role]:
            raise ValueError("Link represented or substituted elements to an object with the corresponding role.")
        if element.confidence != "low" and element.related_id and element.relation in {"inside", "on"}:
            parent = decisions[element.related_id]
            if parent.status not in {"unavailable", "unresolved"} and (
                obj.relation is None or obj.relation.parent_id != parent.object_id or obj.relation.kind != element.relation
            ):
                raise ValueError("Preserve significant support and containment relationships between represented elements.")


def axes(heading: float) -> tuple[tuple[float, float], tuple[float, float]]:
    theta = radians(heading)
    return (cos(theta), -sin(theta)), (sin(theta), cos(theta))


def rectangles_overlap(a: SceneObject, b: SceneObject) -> bool:
    assert a.footprint and b.footprint
    ax, ay = axes(a.heading)
    bx, by = axes(b.heading)
    dx, dy = (b.x - a.x, b.y - a.y)
    for x, y in (ax, ay, bx, by):
        def radius(obj: SceneObject, width_axis, depth_axis):
            return (
                abs(x * width_axis[0] + y * width_axis[1]) * obj.footprint.width
                + abs(x * depth_axis[0] + y * depth_axis[1]) * obj.footprint.depth
            ) / 2
        if abs(x * dx + y * dy) >= radius(a, ax, ay) + radius(b, bx, by) - 1e-8:
            return False
    return True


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
        if obj.target_id and (obj.target_id == obj.id or obj.target_id not in by_id):
            raise ValueError("A facing target must be a different scene object.")
        if obj.footprint:
            theta = radians(obj.heading)
            hx = (abs(cos(theta)) * obj.footprint.width + abs(sin(theta)) * obj.footprint.depth) / 2
            hy = (abs(sin(theta)) * obj.footprint.width + abs(cos(theta)) * obj.footprint.depth) / 2
            if (obj.x - hx < -1e-8 or obj.x + hx > bounds.width + 1e-8
                or obj.y - hy < -1e-8 or obj.y + hy > bounds.depth + 1e-8):
                raise ValueError("Keep supplied footprints inside the working area; omit footprints for boundary features.")
        relation = obj.relation
        if obj.base_elevation is not None:
            if bounds.unit == "relative":
                raise ValueError("Omit absolute base heights in relative scenes.")
            if bounds.height is not None and obj.footprint and obj.footprint.height is not None and (
                obj.base_elevation + obj.footprint.height > bounds.height + 1e-8
            ):
                raise ValueError("Keep the full object volume below a known ceiling.")
            if obj.base_elevation > 0 and obj.source in {"inventory", "subject"} and obj.category in {"subject", "prop", "support", "background"} and (
                relation is None or relation.kind not in {"on", "inside", "mounted", "attached"}
            ):
                raise ValueError("Give elevated physical props and subjects a support or container.")
        if relation is None:
            continue
        parent = by_id.get(relation.parent_id)
        if parent is None or parent is obj:
            raise ValueError("Attach each object to a different, existing parent object.")
        if relation.kind in {"behind", "in_front_of", "beside", "beneath", "attached"}:
            dx, dy = obj.x - parent.x, obj.y - parent.y
            bad = (
                (relation.kind == "behind" and dy <= 0)
                or (relation.kind == "in_front_of" and dy >= 0)
                or (relation.kind == "beside" and (abs(dx) <= 1e-7 or abs(dx) < abs(dy)))
                or (relation.kind in {"beneath", "attached"} and (abs(dx) > 1e-7 or abs(dy) > 1e-7))
                or (relation.kind == "beneath" and obj.elevation is not None and parent.elevation is not None and obj.elevation >= parent.elevation)
            )
            if bad:
                raise ValueError("Keep directional and attached relationships consistent with scene coordinates.")
        else:
            allowed_child, allowed_parent = categories[relation.kind]
            if obj.category not in allowed_child or parent.category not in allowed_parent:
                raise ValueError(
                    f"Match the relationship to the child and parent equipment categories: "
                    f"{obj.category} cannot use {relation.kind} with {parent.category}."
                )
        if relation.kind in {"on", "inside", "mounted", "covers"}:
            dx, dy = obj.x - parent.x, obj.y - parent.y
            theta = radians(parent.heading)
            if parent.footprint and relation.kind in {"on", "inside"}:
                relative_heading = radians(obj.heading - parent.heading)
                child_x = child_y = 0
                if obj.footprint and relation.kind == "inside":
                    child_x = (abs(cos(relative_heading)) * obj.footprint.width + abs(sin(relative_heading)) * obj.footprint.depth) / 2
                    child_y = (abs(sin(relative_heading)) * obj.footprint.width + abs(cos(relative_heading)) * obj.footprint.depth) / 2
                if (abs(dx * cos(theta) - dy * sin(theta)) + child_x > parent.footprint.width / 2 + 1e-8
                    or abs(dx * sin(theta) + dy * cos(theta)) + child_y > parent.footprint.depth / 2 + 1e-8):
                    raise ValueError("Align a supported or contained object with its supporting footprint.")
            elif abs(dx) > 1e-7 or abs(dy) > 1e-7:
                raise ValueError("Use a shared center for attached, contained, or supported objects without a footprint.")
        if obj.base_elevation is not None and parent.base_elevation is not None and parent.footprint and parent.footprint.height is not None:
            top = parent.base_elevation + parent.footprint.height
            if relation.kind == "on" and abs(obj.base_elevation - top) > 1e-6:
                raise ValueError("A placed object must touch the measured supporting surface.")
            if relation.kind == "inside" and not parent.base_elevation <= obj.base_elevation <= top:
                raise ValueError("A contained object's base must remain inside the container.")
        if relation.kind in {"on", "inside", "mounted"} and (
            obj.elevation is not None and parent.elevation is not None and obj.elevation < parent.elevation
        ):
            raise ValueError("A supported object cannot be lower than its support.")
        seen = {obj.id}
        ancestor = parent
        while ancestor is not None:
            if ancestor.id in seen:
                raise ValueError("Object relationships cannot form a cycle.")
            seen.add(ancestor.id)
            ancestor = by_id.get(ancestor.relation.parent_id) if ancestor.relation else None

    measured = [obj for obj in objects if obj.footprint and obj.footprint.height is not None and obj.base_elevation is not None]
    def intentional_group(obj: SceneObject) -> str:
        while obj.relation and obj.relation.kind in {"on", "inside", "mounted", "attached", "covers", "shapes"}:
            obj = by_id[obj.relation.parent_id]
        return obj.id
    for a, b in combinations(measured, 2):
        if intentional_group(a) == intentional_group(b):
            continue
        if min(a.base_elevation + a.footprint.height, b.base_elevation + b.footprint.height) > max(a.base_elevation, b.base_elevation) + 1e-8 and rectangles_overlap(a, b):
            raise ValueError("Separate unrelated objects with intersecting measured volumes.")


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
