from pydantic import BaseModel

from app.schemas.food import FoodResponse


class RecognitionPrediction(BaseModel):
    """Single predicted food class with confidence and optional DB food match."""

    label: str
    display_label: str
    confidence: float
    food: FoodResponse | None = None


class RecognitionResponse(BaseModel):
    """Top-3 food recognition output (does not persist meal or image)."""

    predictions: list[RecognitionPrediction]
    is_confident: bool
    status: str
    message: str
    model_id: str
    saved: bool = False
