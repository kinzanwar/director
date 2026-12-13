from fastapi import APIRouter, HTTPException, Request, Response
from starlette.concurrency import run_in_threadpool

from director.analysis.agent import VisualAnalyst
from director.analysis.images import MAX_UPLOAD_BYTES, UPLOAD_TYPES, InvalidImage, prepare_reference
from director.analysis.schemas import ReferenceAnalysis
from director.gateway import GatewayBusy, GatewayTimeout, GatewayUnavailable, InvalidGatewayResponse

router = APIRouter()


@router.post(
    "/reference/analysis",
    response_model=ReferenceAnalysis,
    tags=["analysis"],
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {
                media_type: {"schema": {"type": "string", "format": "binary"}}
                for media_type in UPLOAD_TYPES
            },
        },
    },
)
async def analyze_reference(request: Request, response: Response) -> ReferenceAnalysis:
    media_type = request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
    if media_type and media_type not in UPLOAD_TYPES:
        raise HTTPException(415, "Choose a JPEG, PNG, or WebP photograph.")

    # Check the actual stream size even when Content-Length is missing.
    declared_length = request.headers.get("content-length", "").lstrip("0")
    if declared_length.isdecimal() and (len(declared_length) > 8 or int(declared_length) > MAX_UPLOAD_BYTES):
        raise HTTPException(413, "Choose a photograph smaller than or equal to 12 MiB.")

    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Choose a photograph smaller than or equal to 12 MiB.")
        data.extend(chunk)

    analyst: VisualAnalyst = request.app.state.visual_analyst
    try:
        reference = await run_in_threadpool(prepare_reference, bytes(data))
        analysis = await analyst.analyze(reference)
    except InvalidImage as exc:
        raise HTTPException(422, str(exc)) from None
    except GatewayTimeout:
        raise HTTPException(504, "Analysis timed out. Try analyzing the photograph again.") from None
    except GatewayBusy:
        raise HTTPException(503, "The analysis service is busy. Wait a moment and try again.") from None
    except GatewayUnavailable:
        raise HTTPException(502, "The analysis service is unavailable. Try again shortly.") from None
    except InvalidGatewayResponse:
        raise HTTPException(502, "The analysis service returned an incomplete or unreadable result. Try again.") from None

    response.headers["Cache-Control"] = "no-store"
    return analysis
