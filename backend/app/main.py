from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import activities, auth, dashboard, foods, meals, profile
from app.config import get_settings
from app.database import init_db


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Integrated AI Dietary Intake & Activity Tracking API",
        version="0.1.0",
        description=(
            "Estimates dietary intake from food photos and tracks physical activity. "
            "All values are estimates; not medical advice."
        ),
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(auth.router)
    app.include_router(profile.router)
    app.include_router(foods.router)
    app.include_router(meals.router)
    app.include_router(activities.router)
    app.include_router(dashboard.router)

    @app.get("/", tags=["health"])
    def root() -> dict[str, str]:
        return {
            "service": "NutriTrack AI API",
            "health": "/health",
            "docs": "/docs",
        }

    @app.get("/health", tags=["health"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
