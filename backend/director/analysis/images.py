from dataclasses import dataclass
from io import BytesIO
from struct import error as StructError

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from director.analysis.schemas import Luminance, Measurements, PaletteSwatch

MAX_UPLOAD_BYTES = 12 * 1024 * 1024
MAX_EDGE = 8192
MAX_PIXELS = 24_000_000
INFERENCE_EDGE = 1600
SAMPLE_EDGE = 256
IMAGE_FORMATS = ("JPEG", "PNG", "WEBP")
UPLOAD_TYPES = ("image/jpeg", "image/png", "image/webp", "application/octet-stream")


class InvalidImage(ValueError):
    """The upload cannot be analyzed safely."""


@dataclass(frozen=True)
class PreparedReference:
    jpeg: bytes
    measurements: Measurements


def prepare_reference(data: bytes) -> PreparedReference:
    if not data or len(data) > MAX_UPLOAD_BYTES:
        raise InvalidImage("Choose an image between 1 byte and 12 MiB.")

    try:
        with Image.open(BytesIO(data), formats=IMAGE_FORMATS) as source:
            # Pillow may promote a JPEG with an MPF directory to MPO. Use its
            # primary JPEG only, without seeking to auxiliary frames.
            if source.format not in (*IMAGE_FORMATS, "MPO"):
                raise InvalidImage("Export the photograph as JPEG, PNG, or WebP.")
            width, height = source.size
            if max(width, height) > MAX_EDGE or width * height > MAX_PIXELS:
                raise InvalidImage("Use an image up to 8,192 pixels per side and 24 megapixels.")
            if source.format != "MPO" and getattr(source, "is_animated", False):
                raise InvalidImage("Choose a still photograph.")
            source.verify()

        with Image.open(BytesIO(data), formats=IMAGE_FORMATS) as source:
            oriented = ImageOps.exif_transpose(source)
            if "A" in oriented.getbands() or "transparency" in oriented.info:
                rgba = oriented.convert("RGBA")
                rgb = Image.new("RGB", rgba.size, (246, 243, 235))
                rgb.paste(rgba, mask=rgba.getchannel("A"))
            else:
                rgb = oriented.convert("RGB")
    except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
        raise InvalidImage("The image dimensions exceed the supported limit.") from exc
    except UnidentifiedImageError as exc:
        raise InvalidImage(
            "This file could not be decoded as a photograph. Export it as JPEG, PNG, or WebP."
        ) from exc
    except InvalidImage:
        raise
    except (OSError, SyntaxError, ValueError, OverflowError, EOFError, StructError) as exc:
        raise InvalidImage("This file could not be decoded as a photograph.") from exc

    measurements = measure_image(rgb)
    rgb.thumbnail((INFERENCE_EDGE, INFERENCE_EDGE), Image.Resampling.LANCZOS)
    rgb.info.clear()
    output = BytesIO()
    rgb.save(output, format="JPEG", quality=88)
    return PreparedReference(jpeg=output.getvalue(), measurements=measurements)


def measure_image(rgb: Image.Image) -> Measurements:
    sample = rgb.copy()
    sample.thumbnail((SAMPLE_EDGE, SAMPLE_EDGE), Image.Resampling.LANCZOS)
    swatches = sample.quantize(colors=5, method=Image.Quantize.MEDIANCUT)
    entries = swatches.getpalette()
    assert entries is not None
    counts = sorted(swatches.getcolors() or [], key=lambda item: (-item[0], item[1]))
    total = sample.width * sample.height
    palette = [
        PaletteSwatch(
            hex="#" + bytes(entries[index * 3:index * 3 + 3]).hex().upper(),
            share=count / total,
        )
        for count, index in counts
    ]

    srgb = np.asarray(sample, dtype=np.float64) / 255
    linear = np.where(srgb <= 0.04045, srgb / 12.92, ((srgb + 0.055) / 1.055) ** 2.4)
    values = np.clip(linear @ [0.2126, 0.7152, 0.0722], 0, 1)
    shadows = values < 0.18
    highlights = values >= 0.65
    low, high = np.percentile(values, [5, 95])
    return Measurements(
        width=rgb.width,
        height=rgb.height,
        palette=palette,
        luminance=Luminance(
            mean=float(values.mean()),
            shadows=float(shadows.mean()),
            midtones=float((~(shadows | highlights)).mean()),
            highlights=float(highlights.mean()),
            contrast=float(high - low),
            histogram=(np.histogram(values, bins=32, range=(0, 1))[0] / total).tolist(),
        ),
    )
