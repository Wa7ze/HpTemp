"""Real-user monitoring sink: the frontend beacons Core Web Vitals here and
they are written to the server log (visible in Render's log viewer).
No external monitoring service needed."""
import logging

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field

from ..limiter import limiter

router = APIRouter()
log = logging.getLogger("rum")
logging.basicConfig(level=logging.INFO)


class Vital(BaseModel):
    name: str = Field(max_length=16)            # LCP, INP, CLS, FCP, TTFB
    value: float
    rating: str = Field("", max_length=24)      # good | needs-improvement | poor
    page: str = Field("", max_length=64)
    conn: str = Field("", max_length=16)        # effective connection type


@router.post("", status_code=204)
@limiter.limit("60/minute")
def report(request: Request, vital: Vital):
    log.info("rum %s=%.3f %s page=%s conn=%s",
             vital.name, vital.value, vital.rating, vital.page, vital.conn)
    return Response(status_code=204)
