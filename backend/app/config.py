from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # OpenRouter
    openrouter_api_key: str = ""
    # Text-, Vision- und Analysemodell → Env: MODEL
    model: str = "google/gemini-3.8-flash"
    # Bildmodell für Produktbilder und Try-ons → Env: IMAGE_MODEL
    image_model: str = "google/gemini-nano-banana-2.1"
    # Kleines, günstiges Modell für einfache Aufgaben (Wunschliste: Titel/Marke aus Shopseiten) → Env: LIGHT_MODEL
    light_model: str = "google/gemini-3.5-flash-lite"

    # Datenbank: lokal SQLite, in Produktion Postgres via DATABASE_URL
    database_url: str = "sqlite:///./vesti.db"

    # Auth
    jwt_secret: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 30  # 30 Tage

    # S3-kompatibler Bildspeicher (z. B. Cloudflare R2). Ohne Bucket/Keys
    # werden Bilder wie bisher als Binaerdaten in der DB gespeichert.
    s3_endpoint_url: str = ""
    s3_bucket: str = ""
    s3_region: str = "auto"
    s3_key_prefix: str = "Vesti/"
    s3_access_key_id: str = ""
    s3_secret_access_key: str = ""

    # CORS: kommagetrennte Liste erlaubter Origins ("*" fuer alle)
    cors_origins: str = "*"

    @property
    def cors_origin_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
