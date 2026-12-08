import csv
from functools import lru_cache
from pathlib import Path

from app.config import BACKEND_DIR

DEFAULT_ACTIVITIES_CSV = BACKEND_DIR / "data" / "activities.csv"


@lru_cache
def load_activity_catalog(csv_path: Path | None = None) -> list[dict]:
    """Load standard activity MET catalog from CSV."""
    path = csv_path or DEFAULT_ACTIVITIES_CSV
    if not path.exists():
        raise FileNotFoundError(f"Activities CSV not found at {path}")

    items: list[dict] = []
    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            raw_type = row["type"].strip().lower()
            if not raw_type:
                continue
            items.append(
                {
                    "type": raw_type,
                    "label": raw_type.replace("_", " ").title(),
                    "met": float(row["met"]),
                    "description": row["description"].strip(),
                    "source": row["source"].strip(),
                }
            )
    return items


def normalize_activity_type(activity_type: str) -> str:
    return activity_type.strip().lower().replace(" ", "_")


def get_met_for_activity(activity_type: str) -> float | None:
    """Look up MET value for a known activity type."""
    normalized = normalize_activity_type(activity_type)
    for item in load_activity_catalog():
        if item["type"] == normalized:
            return item["met"]
    return None


def calculate_bmr(weight_kg: float, height_cm: float, age: int, sex: str) -> float:
    """Estimate Basal Metabolic Rate using the Mifflin-St Jeor equation."""
    if weight_kg <= 0 or height_cm <= 0 or age <= 0:
        raise ValueError("Weight, height, and age must be positive.")
    normalized_sex = sex.strip().lower()
    base = 10.0 * weight_kg + 6.25 * height_cm - 5.0 * age
    if normalized_sex == "male":
        return round(base + 5.0, 2)
    if normalized_sex == "female":
        return round(base - 161.0, 2)
    raise ValueError("Sex must be 'male' or 'female'.")


def calculate_activity_kcal(met: float, weight_kg: float, minutes: float) -> float:
    """
    Estimate net activity energy expenditure:
    activity_kcal = (MET - 1) * 3.5 * kg / 200 * minutes
    Subtracting 1 MET avoids double-counting resting energy.
    """
    if met < 1.0:
        raise ValueError("MET must be at least 1.0.")
    if weight_kg <= 0:
        raise ValueError("Weight must be greater than zero.")
    if minutes <= 0:
        raise ValueError("Duration in minutes must be greater than zero.")
    kcal = (met - 1.0) * 3.5 * weight_kg / 200.0 * minutes
    return round(kcal, 2)


def calculate_daily_expenditure(bmr: float, activity_kcal_values: list[float]) -> float:
    """Estimate total daily expenditure: BMR * 1.2 + sum(activity_kcal)."""
    if bmr <= 0:
        raise ValueError("BMR must be greater than zero.")
    return round(bmr * 1.2 + sum(activity_kcal_values), 2)


def calculate_energy_balance(intake_kcal: float, daily_expenditure: float) -> float:
    """Estimate daily energy balance: intake_kcal - daily_expenditure."""
    return round(intake_kcal - daily_expenditure, 2)
