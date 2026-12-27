from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore")
    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173,https://kzain001.github.io"


settings = Settings()
