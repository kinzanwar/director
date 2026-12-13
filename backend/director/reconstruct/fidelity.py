"""Align structured reference evidence with the executable scene."""
import re
from collections import Counter
from math import isclose

from director.analysis.schemas import ReferenceAnalysis
from director.reconstruct.intent import Resource
from director.reconstruct.setup import (
    REFERENCE_CATEGORIES, ReferenceDecision, SceneBounds, SceneObject, SetupProposal,
    SetupRequest, SpatialRelation, validate_proposal,
)


def confirmed_matches(analysis: ReferenceAnalysis, catalog: list[Resource]) -> dict[str, Resource]:
    def words(label: str) -> list[str]:
        return re.findall(r"[^\W_]+", label.casefold())

    matches = {}
    for element in analysis.elements:
        label = words(element.label)
        if element.confidence == "low" or not label:
            continue
        candidates = [
            resource for resource in catalog
            if resource.source in {"inventory", "fixed_surface", "window"}
            and resource.category in REFERENCE_CATEGORIES[element.role]
            and label == words(resource.label)
        ]
        if len(candidates) == 1:
            matches[element.id] = candidates[0]
    counts = Counter(resource.key for resource in matches.values())
    return {key: resource for key, resource in matches.items() if counts[resource.key] == 1}


def align_matched_resources(
    proposal: SetupProposal, request: SetupRequest, bounds: SceneBounds, matches: dict[str, Resource],
) -> SetupProposal:
    if not matches:
        return proposal
    # Only repair optional fidelity after establishing that the proposed physical setup is valid.
    validate_proposal(proposal, request.inventory, bounds)
    objects = {obj.id: obj for obj in proposal.objects}
    decisions = {decision.reference_id: decision for decision in proposal.reference_decisions}
    if len(decisions) != len(proposal.reference_decisions):
        return proposal
    elements = {element.id: element for element in request.analysis.elements}

    def set_decision(key: str, obj: SceneObject | None, explanation: str) -> None:
        decisions[key] = ReferenceDecision(
            reference_id=key, status="represented" if obj else "unresolved",
            object_id=obj.id if obj else None, explanation=explanation,
        )

    def mapped(key: str) -> SceneObject | None:
        obj = objects.get(decisions[key].object_id or "")
        return obj if obj and obj.category in REFERENCE_CATEGORIES[elements[key].role] else None

    for key, resource in matches.items():
        candidates = [
            obj for obj in objects.values()
            if obj.item_id == resource.item_id and obj.source == resource.source and obj.category == resource.category
        ]
        current = mapped(key)
        if current in candidates:
            continue
        if len(candidates) == 1:
            set_decision(key, candidates[0], "Matched the confirmed resource in the scene.")
        else:
            set_decision(key, None, f"Confirm placement of the listed {resource.label}; the setup has no clear placement for this reference element.")

    for key, resource in matches.items():
        element = elements[key]
        if mapped(key) or resource.category != "prop" or bounds.unit != "relative" or len(objects) >= 18:
            continue
        if any(obj.item_id == resource.item_id for obj in objects.values()):
            continue
        # A supported prop with a single contained child has a safe anchor only when
        # both existing placements already agree and the child's support is compatible.
        if element.relation != "on" or not element.related_id:
            continue
        parent = mapped(element.related_id)
        children = [child for child in elements.values() if child.related_id == key and child.confidence != "low"]
        if not parent or len(children) != 1 or children[0].relation != "inside":
            continue
        child = mapped(children[0].id)
        if not child or (child.relation and child.relation != SpatialRelation(parent_id=parent.id, kind="on")):
            continue
        if not (isclose(child.x, parent.x, abs_tol=1e-7) and isclose(child.y, parent.y, abs_tol=1e-7)):
            continue
        scene_id = next(f"prop-{index}" for index in range(1, 19) if f"prop-{index}" not in objects)
        prop = SceneObject(
            id=scene_id, category="prop", source="inventory", item_id=resource.item_id,
            label=resource.label, x=child.x, y=child.y, heading=0, fixed=False,
            relation=SpatialRelation(parent_id=parent.id, kind="on"),
            placement=f"Place {resource.label} on {parent.label} at the planned subject position.",
            purpose="Restore the container visible in the reference.",
            reference_cue=element.evidence,
        )
        contained = child.model_copy(update={"relation": SpatialRelation(parent_id=prop.id, kind="inside")})
        candidate = {**objects, child.id: contained, prop.id: prop}
        try:
            validate_proposal(proposal.model_copy(update={"objects": list(candidate.values())}), request.inventory, bounds)
        except ValueError:
            continue
        objects = candidate
        set_decision(key, prop, "Placed the confirmed prop at the shared support and subject position.")

    for element in elements.values():
        parent_id = element.related_id
        if element.confidence == "low" or not parent_id or not ({element.id, parent_id} & matches.keys()):
            continue
        child, parent = mapped(element.id), mapped(parent_id)
        if not child or not parent:
            continue
        dx, dy = child.x - parent.x, child.y - parent.y
        if element.relation == "behind":
            preserved = dy > 0
        elif element.relation == "in_front_of":
            preserved = dy < 0
        elif element.relation == "beside":
            preserved = abs(dx) > 1e-7 and abs(dx) >= abs(dy)
        else:
            preserved = bool(child.relation and child.relation.kind == element.relation and child.relation.parent_id == parent.id)
        if not preserved:
            key = element.id if element.id in matches else parent_id
            set_decision(key, None, f"Confirm how {element.label} relates to {elements[parent_id].label}; the current scene does not reproduce that reference placement.")

    return proposal.model_copy(update={"objects": list(objects.values()), "reference_decisions": list(decisions.values())})
