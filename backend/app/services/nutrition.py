import csv
from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import BACKEND_DIR
from app.models.food import Food

DEFAULT_FOODS_CSV = BACKEND_DIR / "data" / "foods.csv"


def seed_foods(db: Session, csv_path: Path | None = None) -> int:
    """Seed reference foods from CSV if not already present. Returns count inserted."""
    path = csv_path or DEFAULT_FOODS_CSV
    if not path.exists():
        raise FileNotFoundError(f"Foods CSV not found at {path}")

    existing_names = {name.lower() for name in db.scalars(select(Food.name)).all()}
    to_insert: list[Food] = []

    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            name = row["name"].strip()
            if not name or name.lower() in existing_names:
                continue
            existing_names.add(name.lower())
            to_insert.append(
                Food(
                    name=name,
                    kcal=float(row["kcal"]),
                    protein_g=float(row["protein_g"]),
                    carbs_g=float(row["carbs_g"]),
                    fat_g=float(row["fat_g"]),
                    default_serving_g=float(row["default_serving_g"]),
                    source=row["source"].strip(),
                )
            )

    if to_insert:
        db.add_all(to_insert)
        db.commit()
    return len(to_insert)


def calculate_nutrition(food: Food, grams: float) -> dict[str, float]:
    """Calculate estimated nutrition for a portion in grams: value_per_100g * grams / 100."""
    if grams <= 0:
        raise ValueError("Portion grams must be greater than zero.")
    factor = grams / 100.0
    return {
        "kcal": round(food.kcal * factor, 2),
        "protein_g": round(food.protein_g * factor, 2),
        "carbs_g": round(food.carbs_g * factor, 2),
        "fat_g": round(food.fat_g * factor, 2),
    }


def search_foods(db: Session, query: str = "", limit: int = 30) -> list[Food]:
    """Search foods by name (case-insensitive, supports underscores or spaces)."""
    normalized = query.strip().replace("_", " ").lower()
    stmt = select(Food)

    if normalized:
        tokens = [tok for tok in normalized.split() if tok]
        for token in tokens:
            stmt = stmt.where(Food.name.ilike(f"%{token}%"))
        results = list(db.scalars(stmt).all())
        results.sort(
            key=lambda f: (
                0 if f.name.lower() == normalized else (1 if f.name.lower().startswith(normalized) else 2),
                f.name.lower(),
            )
        )
        return results[:limit]

    stmt = stmt.order_by(Food.name.asc()).limit(limit)
    return list(db.scalars(stmt).all())


def find_food_for_label(
    db: Session, label: str, *, allow_partial: bool = True
) -> Food | None:
    """Match a classifier label (e.g. 'chicken_curry' or 'Granny Smith') to food."""
    normalized = label.strip().replace("_", " ").lower()
    if not normalized:
        return None
    exact = db.scalar(select(Food).where(func.lower(Food.name) == normalized))
    if exact is not None:
        return exact
    if not allow_partial:
        return None
    matches = search_foods(db, normalized, limit=1)
    return matches[0] if matches else None
