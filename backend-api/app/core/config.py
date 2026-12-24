"""
Application Configuration
"""
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List
import os

class Settings(BaseSettings):
    # Server
    HOST: str = "0.0.0.0"
    PORT: int = 3001
    DEBUG: bool = os.getenv("NODE_ENV", "development") != "production"
    
    # Database
    DB_HOST: str = "localhost"
    DB_PORT: int = 5432
    DB_NAME: str = "mediflow"
    DB_USER: str = "postgres"
    DB_PASSWORD: str = "postgres"
    DB_SSL: bool = False
    
    @property
    def DATABASE_URL(self) -> str:
        return f"postgresql://{self.DB_USER}:{self.DB_PASSWORD}@{self.DB_HOST}:{self.DB_PORT}/{self.DB_NAME}"
    
    # Redis
    REDIS_HOST: str = "localhost"
    REDIS_PORT: int = 6379
    
    # JWT
    JWT_SECRET: str = os.getenv("JWT_SECRET", "your-secret-key-change-in-production")
    JWT_ALGORITHM: str = "HS256"
    JWT_EXPIRATION_HOURS: int = 24
    
    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://localhost:3002",
        "http://localhost:8080",
        "http://localhost:8081",
        "http://localhost",
        "http://127.0.0.1:5173",
        "http://127.0.0.1:3002",
        "http://127.0.0.1:8080",
        "http://127.0.0.1:8081",
        "http://118.179.223.42:8081",
        "http://118.179.223.42:3005",
        "http://118.179.223.42:3019",
        "https://118.179.223.42:3443",
        "http://118.179.223.42",
    ]
    
    # MinIO
    MINIO_ENDPOINT: str = "localhost"
    MINIO_PORT: int = 9000
    MINIO_ACCESS_KEY: str = "minioadmin"
    MINIO_SECRET_KEY: str = "minioadmin123"
    MINIO_USE_SSL: bool = False
    MINIO_BUCKET: str = "mediflow"
    
    # Frontend URL
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:5173")

    # Medidata Hub Read-Only Master Data API
    MEDIDATA_ENABLED: bool = True
    MEDIDATA_API_URL: str = "http://103.168.140.89:9086/api/v1"
    MEDIDATA_USERNAME: str = "admin"
    MEDIDATA_PASSWORD: str = "admin123"
    MEDIDATA_TIMEOUT_SECONDS: float = 15.0
    MEDIDATA_CACHE_TTL_SECONDS: int = 60
    
    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=True,
        extra="ignore"
    )

settings = Settings()

