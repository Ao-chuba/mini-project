from pydantic import BaseModel, ConfigDict


class FoodResponse(BaseModel):
    """Reference food item with per-100g estimated nutrition."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float
    default_serving_g: float
    source: str
