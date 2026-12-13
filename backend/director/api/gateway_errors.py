from fastapi import HTTPException

from director.gateway import GatewayBusy, GatewayError, GatewayTimeout, InvalidGatewayResponse


def gateway_http_error(error: GatewayError, action: str) -> HTTPException:
    if isinstance(error, GatewayTimeout):
        return HTTPException(504, f"{action} timed out. Try again.")
    if isinstance(error, GatewayBusy):
        return HTTPException(503, "The model service is busy. Wait a moment and try again.")
    if isinstance(error, InvalidGatewayResponse):
        return HTTPException(502, ("Setup generation could not complete a valid plan. Your analysis and inventory are still available. "
                                   "Retry setup, or clarify which key props, surfaces, and lights you actually have."
                                   if action == "Setup generation" else f"{action} returned an invalid or incomplete result. Try again."))
    return HTTPException(502, "The model service is unavailable. Try again shortly.")
