from pydantic_settings import BaseSettings
from pydantic import field_validator
from typing import Dict, Any, List, Optional, Union


class Settings(BaseSettings):
    APP_NAME: str = "LeadFlow CRM"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = False

    # Active database URL (SQLite locally or Supabase PostgreSQL)
    DATABASE_URL: str = "sqlite:///./leadflow_dev.db"
    SUPABASE_URL: Optional[str] = None
    SUPABASE_PUBLISHABLE_KEY: Optional[str] = None
    SUPABASE_RPC_SECRET: Optional[str] = None

    SECRET_KEY: str
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 15
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    # Section 6-digit PIN & Payroll access controls (bcrypt hashes only)
    MATERIAL_SPEC_PIN_HASH: Optional[str] = None
    PETTY_CASH_PIN_HASH: Optional[str] = None
    PAYROLL_ACCOUNTS_JSON: Optional[str] = None
    SECTION_ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    SECTION_PIN_MAX_ATTEMPTS: int = 5
    SECTION_PIN_LOCKOUT_SECONDS: int = 300
    SECTION_PIN_RATE_LIMIT_MAX: int = 15
    SECTION_PIN_RATE_LIMIT_WINDOW_SECONDS: int = 60
    TRUSTED_PROXY_IPS: str = ""

    BACKEND_CORS_ORIGINS: Union[str, List[str]] = []

    # WhatsApp Cloud API (Meta Business Platform)
    WHATSAPP_ENABLED: bool = False
    WHATSAPP_API_URL: str = "https://graph.facebook.com/v18.0"
    WHATSAPP_PHONE_NUMBER_ID: str = ""
    WHATSAPP_ACCESS_TOKEN: str = ""
    WHATSAPP_TEMPLATE_NAME: str = ""  # Approved template name (if using templates)

    @field_validator("BACKEND_CORS_ORIGINS", mode="before")
    @classmethod
    def assemble_cors_origins(cls, v: Union[str, List[str]]) -> List[str]:
        if isinstance(v, str):
            return [i.strip() for i in v.split(",") if i.strip()]
        return v

    def active_database_url(self) -> str:
        """Return configured SQLite or Supabase PostgreSQL URL."""
        url = (self.DATABASE_URL or "sqlite:///./leadflow_dev.db").strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg2://" + url[len("postgres://"):]
        if url.startswith("postgresql://"):
            return "postgresql+psycopg2://" + url[len("postgresql://"):]
        return url

    def database_connect_args(self) -> Dict[str, Any]:
        """Return dialect-specific driver connect_args."""
        url = self.active_database_url()
        if url.startswith("sqlite"):
            return {"check_same_thread": False, "timeout": 15}
        args: Dict[str, Any] = {"connect_timeout": 10}
        if "sslmode=" not in url:
            args["sslmode"] = "require"
        return args

    def validate_production_secrets(self) -> None:
        """Reject weak or placeholder JWT secrets when DEBUG is disabled."""
        if not self.DEBUG:
            key = (self.SECRET_KEY or "").strip()
            if len(key) < 32 or "please-change-in-production" in key or "dev-super-secret" in key:
                raise RuntimeError(
                    "Insecure SECRET_KEY configured with DEBUG=False. Set a strong 32+ char SECRET_KEY."
                )

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
