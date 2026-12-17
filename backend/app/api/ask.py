import math
import os

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.services.match_analyst import AnalystError, AnalystUnavailable, answer_question
from app.services.rate_limit import RateLimiter


router = APIRouter(prefix="/api", tags=["analyst"])

rate_limiter = RateLimiter(
    max_requests=int(os.environ.get("ASK_RATE_LIMIT_REQUESTS", "10")),
    window_seconds=float(os.environ.get("ASK_RATE_LIMIT_WINDOW_SECONDS", "600")),
)


class AskRequest(BaseModel):
    match_id: int = Field(ge=1)
    question: str = Field(min_length=3, max_length=500)


def client_ip(request: Request) -> str:
    # Behind Vercel or Render the client address arrives in X-Forwarded-For.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


@router.post("/ask")
def ask(body: AskRequest, request: Request) -> dict:
    retry_after = rate_limiter.check(client_ip(request))
    if retry_after:
        raise HTTPException(
            status_code=429,
            detail="Too many questions. Try again later.",
            headers={"Retry-After": str(math.ceil(retry_after))},
        )

    try:
        result = answer_question(body.match_id, body.question.strip())
    except ValueError:
        raise HTTPException(status_code=404, detail=f"Match not found for match_id: {body.match_id}")
    except AnalystUnavailable:
        raise HTTPException(status_code=503, detail="The analyst is not configured on this server.")
    except AnalystError as error:
        raise HTTPException(status_code=502, detail=str(error))

    data = result.to_dict()
    data.pop("question")
    return data
