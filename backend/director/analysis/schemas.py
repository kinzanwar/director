from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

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


class VisualAnalysis(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    observations: Observations
    inferences: Inferences


class ReferenceAnalysis(VisualAnalysis):
    measurements: Measurements
