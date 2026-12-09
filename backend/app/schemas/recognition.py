from pydantic import BaseModel

from app.schemas.food import FoodResponse


class RecognitionPrediction(BaseModel):
    """Single predicted food class with confidence and optional DB food match."""

    label: str
    display_label: str
    confidence: float
    food: FoodResponse | None = None


class RecognitionResponse(BaseModel):
    """Food recognition and editable portion estimates (does not save a meal)."""

    predictions: list[RecognitionPrediction]
    is_confident: bool
    status: str
    message: str
    model_id: str
    item_count: int | None = None
    count_source: str | None = None
    estimated_grams: float | None = None
    estimated_kcal: float | None = None
    saved: bool = False
