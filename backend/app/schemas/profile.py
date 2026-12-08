from typing import Literal
from pydantic import BaseModel, ConfigDict, Field, field_validator


class ProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    age: int | None = None
    sex: str | None = None
    height_cm: float | None = None
    weight_kg: float | None = None
    calorie_goal: float | None = None


class ProfileUpdate(BaseModel):
    age: int = Field(..., ge=10, le=120)
    sex: Literal["male", "female"]
    height_cm: float = Field(..., gt=50, le=260)
    weight_kg: float = Field(..., gt=20, le=400)
    calorie_goal: float = Field(..., ge=500, le=10000)

    @field_validator("sex", mode="before")
    @classmethod
    def normalize_sex(cls, v: str) -> str:
        if isinstance(v, str):
            return v.strip().lower()
        return v
