from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from director.analysis.agent import VisualAnalyst
from director.api.analysis import router as analysis_router
from director.api.health import router as health_router
from director.api.inventory import router as inventory_router
from director.config import Settings
from director.gateway import GatewayClient
from director.reconstruct.agent import StudioDirector


@asynccontextmanager
async def lifespan(app: FastAPI):
    timeout = httpx.Timeout(65, connect=10, pool=5)
    async with httpx.AsyncClient(timeout=timeout) as http:
        gateway = GatewayClient(http, Settings())
        app.state.visual_analyst = VisualAnalyst(gateway)
        app.state.studio_director = StudioDirector(gateway)
        yield


app = FastAPI(title="Director API", version="0.1.0", lifespan=lifespan)
app.include_router(health_router, prefix="/api")
app.include_router(analysis_router, prefix="/api")
app.include_router(inventory_router, prefix="/api")
