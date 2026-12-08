from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    """Application settings loaded from environment variables / .env file."""

    secret_key: str = "dev-only-override-via-env"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 10080
    database_url: str = f"sqlite:///{(BACKEND_DIR / 'app.db').as_posix()}"
    food_model_id: str = "nateraw/food"
    upload_dir: str = str(BACKEND_DIR / "uploads")
    max_image_size_mb: int = 5
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
