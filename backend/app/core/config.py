from functools import lru_cache
from typing import List
from urllib.parse import urlparse, urlunparse

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    app_name: str = "BillSplitDNA"
    app_env: str = "development"
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/billsplitdna"
    secret_key: str = "change-this-secret-key"
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 1440
    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:5174,http://127.0.0.1:5174"
    )
    tesseract_cmd: str = ""
    upload_dir: str = "uploads"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        """Return configured origins, keeping localhost and 127.0.0.1 loopback pairs consistent."""
        origins: List[str] = []
        seen: set[str] = set()

        def _add(val: str) -> None:
            if val not in seen:
                seen.add(val)
                origins.append(val)

        for raw in self.cors_origins.split(","):
            origin = raw.strip().rstrip("/")
            if not origin:
                continue
            _add(origin)
            parsed = urlparse(origin)
            if parsed.hostname in {"localhost", "127.0.0.1"}:
                alt_host = "127.0.0.1" if parsed.hostname == "localhost" else "localhost"
                netloc = f"{alt_host}:{parsed.port}" if parsed.port else alt_host
                _add(urlunparse((parsed.scheme, netloc, "", "", "", "")))

        return origins


@lru_cache
def get_settings() -> Settings:
    return Settings()
