"""Vercel entrypoint for the MatchIQ API.

The FastAPI app lives in backend/app; this file puts backend/ on the import
path so the second Vercel project (root directory: repository root) can serve
it as one Python function. The static site is a separate Vercel project.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "backend"))

from app.main import app  # noqa: E402,F401
