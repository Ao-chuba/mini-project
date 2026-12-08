from datetime import date
from typing import Literal

from pydantic import BaseModel


class DashboardTotals(BaseModel):
    """Aggregated intake, expenditure, and balance estimates for a date range."""

    intake_kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float
    activity_kcal: float
    resting_expenditure_kcal: float | None = None
    total_expenditure_kcal: float | None = None
    energy_balance_kcal: float | None = None
    meal_count: int
    activity_count: int


class DashboardDayPoint(BaseModel):
    """Single day totals for dashboard trend charts."""

    date: date
    label: str
    intake_kcal: float
    protein_g: float
    carbs_g: float
    fat_g: float
    activity_kcal: float
    expenditure_kcal: float | None = None
    energy_balance_kcal: float | None = None


class DashboardResponse(BaseModel):
    """Dashboard summary and daily trend series (all values are estimates)."""

    range: Literal["day", "week"]
    start_date: date
    end_date: date
    profile_complete: bool
    bmr_kcal: float | None = None
    calorie_goal: float | None = None
    totals: DashboardTotals
    daily: list[DashboardDayPoint]
    is_estimate: bool = True
    notice: str = "All values are estimates; not medical advice."
