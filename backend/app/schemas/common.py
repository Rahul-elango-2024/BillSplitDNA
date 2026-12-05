from pydantic import BaseModel


class MessageResponse(BaseModel):
    """Consistent JSON message response."""

    detail: str
