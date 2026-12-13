from collections import Counter
from dataclasses import dataclass
from typing import Annotated

from pydantic import Field, StringConstraints, field_validator, model_validator

from director.reconstruct.schemas import Inventory, InventoryModel, ShortText
from director.reconstruct.setup import (
    CameraSetting, Coordinate, Note, ReferenceDecision, SceneBounds, SceneId, SceneObject, SetupProposal,
    SpatialRelation,
)

ResourceKey = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=125)]
SHARED_ANCHOR = {"on", "inside", "mounted", "covers", "attached", "beneath"}


class PlacementIntent(InventoryModel):
    @model_validator(mode="before")
    @classmethod
    def ignore_derived_fields(cls, value):
        if isinstance(value, dict):
            return {key: field for key, field in value.items()
                    if key not in {"source", "category", "fixed", "item_id", "role"}}
        return value

    resource: ResourceKey
    key: SceneId | None = None
    # Only subject labels are used. Confirmed resources always use their catalog label.
    label: ShortText | None = None
    x: Coordinate | None = None
    y: Coordinate | None = None
    heading: Annotated[float, Field(ge=0, lt=360, allow_inf_nan=False)] = 0
    elevation: Coordinate | None = None
    relation: SpatialRelation | None = None
    target_id: SceneId | None = None
    placement: Note
    purpose: Note
    reference_cue: Note | None = None


class SetupIntent(InventoryModel):
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=56)] | None = None
    direction: Note
    strategy: Note
    framing: Note
    lens_resource: ResourceKey | None = None
    settings: list[CameraSetting] = Field(default_factory=list, max_length=6)
    objects: list[PlacementIntent] = Field(min_length=2, max_length=18)
    reference_decisions: list[ReferenceDecision] = Field(default_factory=list, max_length=8)
    compromises: list[Note] = Field(min_length=1, max_length=5)
    clarifications: list[Note] = Field(default_factory=list, max_length=4)
    clearance_check: Note | None = None
    optional_household_alternative: Annotated[str, StringConstraints(strip_whitespace=True, max_length=320)] | None = None

    @field_validator("optional_household_alternative", mode="before")
    @classmethod
    def omit_unusable_suggestion(cls, value):
        if isinstance(value, str) and 0 < len(value.strip()) <= 320:
            return value.strip()
        return None


@dataclass(frozen=True)
class Resource:
    key: str
    label: str
    category: str
    source: str
    quantity: int
    item_id: str | None = None


def resource_catalog(inventory: Inventory) -> list[Resource]:
    env, equipment = inventory.environment, inventory.equipment
    kind = equipment.camera_type or "camera"
    camera_label = equipment.camera_model or (kind.title() if kind in {"smartphone", "mirrorless", "compact"} else "Camera")
    resources = [
        Resource("camera", camera_label, "camera", "camera", 1),
        Resource("subject", "Subject", "subject", "subject", 1),
    ]
    windows = any(item.id == "light:Window light" for item in equipment.items)
    if env.windows == "available" or (env.windows is None and windows):
        resources.append(Resource("window", "Window", "window", "window", 4 if env.window_placement == "multiple" else 1))
    if env.location == "outdoor":
        resources.append(Resource("daylight", "Daylight", "light", "ambient", 1))
    if env.fixed_surfaces:
        resources.append(Resource("surface", env.fixed_surfaces[:120], "background", "fixed_surface", 1))
    resources.extend(
        Resource(f"item:{item.id}", item.name, item.category, "inventory", item.quantity, item.id)
        for item in equipment.items if item.id != "light:Window light"
    )
    return resources


def catalog_lookup(resources: list[Resource], key: str) -> Resource:
    exact = next((resource for resource in resources if resource.key == key), None)
    if exact:
        return exact
    name = " ".join(key.casefold().split())
    named = [resource for resource in resources if " ".join(resource.label.casefold().split()) == name]
    if len(named) == 1:
        return named[0]
    raise ValueError("Use an available resource key or an unambiguous exact catalog name.")


def resolve_intent(intent: SetupIntent, inventory: Inventory, bounds: SceneBounds, catalog: list[Resource]) -> SetupProposal:
    counts: Counter[str] = Counter()
    categories: Counter[str] = Counter()
    placements: dict[str, tuple[PlacementIntent, Resource]] = {}
    aliases: dict[str, str] = {}
    for placement in intent.objects:
        resource = catalog_lookup(catalog, placement.resource)
        if resource.category == "lens":
            raise ValueError("Set a lens through lens_resource, not as a scene object.")
        counts[resource.key] += 1
        if counts[resource.key] > resource.quantity:
            raise ValueError("Use no more copies of each resource than the inventory provides.")
        categories[resource.category] += 1
        scene_id = resource.category if resource.category in {"camera", "subject"} else f"{resource.category}-{categories[resource.category]}"
        placements[scene_id] = (placement, resource)
        if placement.key:
            if placement.key in aliases:
                raise ValueError("Use unique placement keys.")
            aliases[placement.key] = scene_id

    if any(key in placements and key != scene_id for key, scene_id in aliases.items()):
        raise ValueError("Use placement keys that do not refer to another object.")

    def object_id(key: str) -> str:
        result = aliases.get(key, key)
        if result not in placements:
            raise ValueError("Use an existing placement key for physical relationships and aim targets.")
        return result

    resolved: dict[str, tuple[float, float]] = {}

    def coordinates(scene_id: str, visiting: frozenset[str] = frozenset()) -> tuple[float, float]:
        if scene_id in resolved:
            return resolved[scene_id]
        if scene_id in visiting:
            raise ValueError("Object relationships cannot form a cycle.")
        placement, _ = placements[scene_id]
        if placement.x is not None and placement.y is not None:
            position = (placement.x, placement.y)
        elif placement.x is None and placement.y is None and placement.relation and placement.relation.kind in SHARED_ANCHOR:
            position = coordinates(object_id(placement.relation.parent_id), visiting | {scene_id})
        else:
            raise ValueError("Supply both coordinates for each object without a shared physical anchor.")
        resolved[scene_id] = position
        return position

    objects = []
    primary_assigned = False
    for scene_id, (placement, resource) in placements.items():
        x, y = coordinates(scene_id)
        relation = placement.relation
        role = None
        if resource.category in {"window", "light"}:
            role = "supplementary" if primary_assigned else "primary"
            primary_assigned = True
        objects.append(SceneObject(
            id=scene_id, category=resource.category, source=resource.source,
            label=(placement.label if resource.source == "subject" and placement.label else resource.label),
            item_id=resource.item_id, fixed=resource.source in {"window", "ambient", "fixed_surface"},
            x=x, y=y, heading=placement.heading,
            elevation=placement.elevation if bounds.unit != "relative" else None,
            relation=SpatialRelation(parent_id=object_id(relation.parent_id), kind=relation.kind) if relation else None,
            target_id=object_id(placement.target_id) if placement.target_id else None,
            role=role,
            purpose=placement.purpose, placement=placement.placement,
            reference_cue=placement.reference_cue or "Use the reference to check the proposed placement.",
        ))

    lens = catalog_lookup(catalog, intent.lens_resource) if intent.lens_resource else None
    if lens and lens.category != "lens":
        raise ValueError("Use a confirmed lens for lens_resource.")
    decisions = [
        decision.model_copy(update={"object_id": aliases.get(decision.object_id, decision.object_id)})
        for decision in intent.reference_decisions
    ]
    return SetupProposal(
        **intent.model_dump(exclude={"objects", "lens_resource", "reference_decisions"}),
        objects=objects, lens_id=lens.item_id if lens else None, reference_decisions=decisions,
    )
