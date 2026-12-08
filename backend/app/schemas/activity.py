from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class ActivityTypeResponse(BaseModel):
    """Reference activity type with Compendium MET value."""

    type: str
    label: str
    met: float
    description: str
    source: str


class ActivityCreate(BaseModel):
    """Payload to log a physical activity session."""

    type: str = Field(..., min_length=1, max_length=64)
    minutes: float = Field(..., gt=0, le=1440)
    met: float | None = Field(default=None, ge=1.0, le=25.0)
    done_at: datetime | None = None


class ActivityResponse(BaseModel):
    """Logged activity record with estimated energy burned."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    type: str
    minutes: float
    met: float
    kcal: float
    done_at: datetime
    is_estimate: bool = True
