from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

Note = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=320)]
Fraction = Annotated[float, Field(ge=0, le=1)]


class PaletteSwatch(BaseModel):
    hex: Annotated[str, Field(pattern=r"^#[0-9A-F]{6}$")]
    share: Fraction


class Luminance(BaseModel):
    mean: Fraction
    shadows: Fraction
    midtones: Fraction
    highlights: Fraction
    contrast: Fraction
    histogram: Annotated[list[Fraction], Field(min_length=32, max_length=32)]


class Measurements(BaseModel):
    width: int
    height: int
    palette: list[PaletteSwatch]
    luminance: Luminance


class Observations(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    lighting: Note
    shadows: Note
    composition: Note
    background: Note
    color_temperature: Note
    aesthetic: Note


class Estimate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    assessment: Note
    evidence: Note
    confidence: Literal["low", "medium", "high"]


class Inferences(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    light_direction: Estimate
    light_softness: Estimate
    camera_perspective: Estimate


ElementId = Annotated[str, Field(pattern=r"^[a-z][a-z0-9-]{0,47}$")]


class ReferenceElement(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    id: ElementId
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    role: Literal["subject", "prop", "surface", "background", "light"]
    evidence: Note
    confidence: Literal["low", "medium", "high"]
    relation: Literal["inside", "on", "behind", "in_front_of", "beside"] | None = None
    related_id: ElementId | None = None


class VisualAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    observations: Observations
    inferences: Inferences
    elements: list[ReferenceElement] = Field(default_factory=list, max_length=8)

    @model_validator(mode="after")
    def validate_elements(self):
        ids = {element.id for element in self.elements}
        if len(ids) != len(self.elements):
            raise ValueError("Reference element IDs must be unique.")
        for element in self.elements:
            if (element.related_id is None) != (element.relation is None) or (
                element.related_id is not None and (element.related_id not in ids or element.related_id == element.id)
            ):
                raise ValueError("Reference relationships must point to another listed element.")
        return self


class ReferenceAnalysis(VisualAnalysis):
    measurements: Measurements
