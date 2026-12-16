import base64
import binascii
from typing import Annotated

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import Field, ValidationError
from starlette.concurrency import run_in_threadpool

from director.analysis.images import MAX_UPLOAD_BYTES, InvalidImage, PreparedReference, prepare_reference
from director.api.gateway_errors import gateway_http_error
from director.gateway import GatewayError
from director.reconstruct.schemas import InventoryModel
from director.refine.critic import ComparisonResult, CritiqueContext

router = APIRouter()
MAX_ENCODED = 4 * ((MAX_UPLOAD_BYTES + 2) // 3)
MAX_REQUEST = 2 * MAX_ENCODED + 128 * 1024
EncodedImage = Annotated[str, Field(min_length=4, max_length=MAX_ENCODED)]


class ComparisonInput(InventoryModel):
    reference: EncodedImage
    attempt: EncodedImage
    context: CritiqueContext | None = None


def prepare_pair(payload: ComparisonInput) -> tuple[PreparedReference, PreparedReference]:
    prepared = []
    for label in ("reference", "attempt"):
        try:
            data = base64.b64decode(getattr(payload, label), validate=True)
            if len(data) > MAX_UPLOAD_BYTES:
                raise HTTPException(413, f"The {label} photograph exceeds 12 MiB.")
            prepared.append(prepare_reference(data))
        except (InvalidImage, binascii.Error, ValueError) as error:
            message = str(error) if isinstance(error, InvalidImage) else "Choose a readable image."
            raise HTTPException(422, f"Check the {label} photograph. {message}") from None
    return prepared[0], prepared[1]


@router.post("/refine/comparison", response_model=ComparisonResult, tags=["refine"])
async def compare_photographs(request: Request, response: Response) -> ComparisonResult:
    if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(415, "Send the comparison as JSON.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_REQUEST:
            raise HTTPException(413, "Choose photographs up to 12 MiB each.")
        data.extend(chunk)
    try:
        payload = await run_in_threadpool(ComparisonInput.model_validate_json, data)
    except ValidationError:
        raise HTTPException(422, "Check both photographs and try the comparison again.") from None
    del data
    reference, attempt = await run_in_threadpool(prepare_pair, payload)
    context = payload.context
    del payload
    try:
        result = await request.app.state.photographic_critic.compare(reference, attempt, context)
    except GatewayError as error:
        raise gateway_http_error(error, "Photograph comparison") from None
    response.headers["Cache-Control"] = "no-store"
    return result
