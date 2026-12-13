from io import BytesIO

import pytest
from PIL import Image

from director.analysis import images


def encode(image: Image.Image, format_name: str, **options) -> bytes:
    output = BytesIO()
    image.save(output, format=format_name, **options)
    return output.getvalue()


@pytest.mark.parametrize("format_name", ["JPEG", "PNG", "WEBP"])
def test_supported_formats(format_name):
    source = encode(Image.new("RGB", (20, 10), "#727650"), format_name)
    result = images.prepare_reference(source)
    assert (result.measurements.width, result.measurements.height) == (20, 10)
    with Image.open(BytesIO(result.jpeg)) as prepared:
        assert prepared.format == "JPEG"
        assert prepared.size == (20, 10)


@pytest.mark.parametrize("source", [b"", b"broken", b"<svg xmlns='http://www.w3.org/2000/svg'/>"])
def test_missing_corrupt_or_unsupported_image(source):
    with pytest.raises(images.InvalidImage):
        images.prepare_reference(source)


def test_unsupported_raster_format():
    gif = encode(Image.new("RGB", (8, 8)), "GIF")
    with pytest.raises(images.InvalidImage, match="Export it as JPEG, PNG, or WebP"):
        images.prepare_reference(gif)


def test_truncated_png_is_rejected():
    png = encode(Image.new("RGB", (16, 16)), "PNG")
    with pytest.raises(images.InvalidImage, match="could not be decoded"):
        images.prepare_reference(png[:-20])


def test_multi_picture_jpeg_uses_only_primary_frame():
    first = Image.new("RGB", (20, 10), "black")
    secondary = Image.new("RGB", (30, 16), "white")
    mpo = encode(first, "MPO", save_all=True, append_images=[secondary])
    with Image.open(BytesIO(mpo)) as original:
        assert original.format == "MPO"
        assert original.n_frames == 2
    result = images.prepare_reference(mpo)
    assert (result.measurements.width, result.measurements.height) == first.size
    assert result.measurements.palette[0].hex == "#000000"
    with Image.open(BytesIO(result.jpeg)) as prepared:
        assert prepared.format == "JPEG"
        assert not getattr(prepared, "is_animated", False)


def test_size_limit(monkeypatch):
    monkeypatch.setattr(images, "MAX_UPLOAD_BYTES", 16)
    with pytest.raises(images.InvalidImage, match="12 MiB"):
        images.prepare_reference(b"x" * 17)


@pytest.mark.parametrize("size", [(8193, 1), (5000, 5000)])
def test_dimension_limits(size):
    source = encode(Image.new("1", size), "PNG")
    with pytest.raises(images.InvalidImage, match="24 megapixels"):
        images.prepare_reference(source)


def test_animation_rejected():
    first = Image.new("RGB", (8, 8), "black")
    second = Image.new("RGB", (8, 8), "white")
    source = encode(first, "WEBP", save_all=True, append_images=[second])
    with pytest.raises(images.InvalidImage, match="still photograph"):
        images.prepare_reference(source)


def test_exif_orients_dimensions_before_resize_and_is_stripped():
    image = Image.new("RGB", (1800, 900), "#c8af7e")
    exif = image.getexif()
    exif[274] = 6
    result = images.prepare_reference(encode(image, "JPEG", exif=exif))
    assert (result.measurements.width, result.measurements.height) == (900, 1800)
    with Image.open(BytesIO(result.jpeg)) as prepared:
        assert prepared.size == (800, 1600)
        assert not prepared.getexif()


def test_fully_transparent_pixels_use_the_ivory_matte():
    image = Image.new("RGBA", (12, 12), (255, 0, 0, 0))
    result = images.prepare_reference(encode(image, "PNG"))
    assert result.measurements.palette[0].hex == "#F6F3EB"


def test_measured_palette_tones_and_contrast_are_deterministic():
    image = Image.new("RGB", (100, 10), "black")
    image.paste("white", (75, 0, 100, 10))
    measured = images.measure_image(image)
    assert measured == images.measure_image(image)
    assert [(entry.hex, entry.share) for entry in measured.palette] == [
        ("#000000", 0.75),
        ("#FFFFFF", 0.25),
    ]
    assert measured.luminance.model_dump(exclude={"histogram"}) == pytest.approx({
        "mean": 0.25, "shadows": 0.75, "midtones": 0, "highlights": 0.25, "contrast": 1,
    })


    histogram = measured.luminance.histogram
    assert histogram == [0.75, *([0.0] * 30), 0.25]


def test_flat_midtones_have_no_contrast():
    result = images.measure_image(Image.new("RGB", (1, 1), "#808080"))
    assert result.luminance.midtones == 1
    assert result.luminance.contrast == 0
