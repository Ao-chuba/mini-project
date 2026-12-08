from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class MealCreate(BaseModel):
    """Payload to log a meal for the current user."""

    food_id: int = Field(..., gt=0)
    grams: float = Field(..., gt=0, le=5000)
    eaten_at: datetime | None = None
    image_path: str | None = Field(default=None, max_length=500)


class MealResponse(BaseModel):
    """Logged meal record with estimated nutrition."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    food_id: int
    food_name: str
    food_source: str
    grams: float
    kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float
    image_path: str | None = None
    eaten_at: datetime
    is_estimate: bool = True
