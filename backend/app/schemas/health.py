from typing import List

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    database_connected: bool
    tables: List[str]
    missing_tables: List[str]
