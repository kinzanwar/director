from fastapi import APIRouter, Request, Response

from director.api.gateway_errors import gateway_http_error
from director.gateway import GatewayError
from director.reconstruct.agent import StudioDirector
from director.reconstruct.setup import PhotographySetup, SetupRequest
from director.reconstruct.schemas import Inventory

router = APIRouter()


@router.post("/reconstruct/inventory/validate", response_model=Inventory, tags=["reconstruct"])
def validate_inventory(inventory: Inventory) -> Inventory:
    return inventory


@router.post("/reconstruct/setup", response_model=PhotographySetup, tags=["reconstruct"])
async def generate_setup(payload: SetupRequest, request: Request, response: Response) -> PhotographySetup:
    try:
        director: StudioDirector = request.app.state.studio_director
        setup = await director.generate(payload)
    except GatewayError as error:
        raise gateway_http_error(error, "Setup generation") from None
    response.headers["Cache-Control"] = "no-store"
    return setup
