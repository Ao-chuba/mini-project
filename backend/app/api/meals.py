from datetime import date, datetime, time, timezone

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.config import get_settings
from app.database import get_db
from app.models.food import Food
from app.models.meal import Meal
from app.models.user import User
from app.schemas.food import FoodResponse
from app.schemas.meal import MealCreate, MealResponse
from app.schemas.recognition import RecognitionPrediction, RecognitionResponse
from app.services.nutrition import calculate_nutrition, find_food_for_label
from app.services.recognition import (
    LOW_CONFIDENCE_THRESHOLD,
    ImageValidationError,
    predict,
    validate_and_load_image,
)

router = APIRouter(prefix="/meals", tags=["meals"])


@router.post("/recognize", response_model=RecognitionResponse)
async def recognize_meal_photo(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RecognitionResponse:
    """Classify a food photo into top-3 candidate foods without saving anything."""
    _ = current_user  # Ensures authenticated access
    settings = get_settings()
    file_bytes = await file.read()

    try:
        image = validate_and_load_image(
            file_bytes=file_bytes,
            content_type=file.content_type,
            max_size_mb=settings.max_image_size_mb,
        )
    except ImageValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail) from exc

    raw_predictions = predict(image)
    predictions: list[RecognitionPrediction] = []
    for label, confidence in raw_predictions[:3]:
        matched_food = find_food_for_label(db, label)
        predictions.append(
            RecognitionPrediction(
                label=label,
                display_label=label.replace("_", " ").title(),
                confidence=confidence,
                food=FoodResponse.model_validate(matched_food) if matched_food else None,
            )
        )

    top_conf = predictions[0].confidence if predictions else 0.0
    is_confident = top_conf >= LOW_CONFIDENCE_THRESHOLD
    status_label = "ok" if is_confident else "not sure"
    message = (
        "Top predictions from Food-101 classifier (estimates only — confirm or edit below)."
        if is_confident
        else "Not sure — low confidence or dish may not be in Food-101. Please confirm or search manually."
    )

    return RecognitionResponse(
        predictions=predictions,
        is_confident=is_confident,
        status=status_label,
        message=message,
        model_id=settings.food_model_id,
        saved=False,
    )


@router.get("", response_model=list[MealResponse])
def list_meals(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Meal]:
    """List meals logged by the authenticated user."""
    stmt = select(Meal).where(Meal.user_id == current_user.id)
    if start_date is not None:
        start_dt = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
        stmt = stmt.where(Meal.eaten_at >= start_dt)
    if end_date is not None:
        end_dt = datetime.combine(end_date, time.max, tzinfo=timezone.utc)
        stmt = stmt.where(Meal.eaten_at <= end_dt)

    stmt = stmt.order_by(Meal.eaten_at.desc(), Meal.id.desc()).limit(limit)
    return list(db.scalars(stmt).all())


@router.post("", response_model=MealResponse, status_code=status.HTTP_201_CREATED)
def create_meal(
    payload: MealCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Meal:
    """Log a meal with portion in grams and calculated estimated nutrition."""
    food = db.get(Food, payload.food_id)
    if food is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Food item not found.",
        )

    nutrients = calculate_nutrition(food, payload.grams)
    eaten_at = payload.eaten_at or datetime.now(timezone.utc)
    if eaten_at.tzinfo is None:
        eaten_at = eaten_at.replace(tzinfo=timezone.utc)

    meal = Meal(
        user_id=current_user.id,
        food_id=food.id,
        grams=payload.grams,
        kcal=nutrients["kcal"],
        protein_g=nutrients["protein_g"],
        carbs_g=nutrients["carbs_g"],
        fat_g=nutrients["fat_g"],
        image_path=payload.image_path,
        eaten_at=eaten_at,
    )
    db.add(meal)
    db.commit()
    db.refresh(meal)
    return meal


@router.delete("/{meal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_meal(
    meal_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a meal belonging to the authenticated user."""
    meal = db.scalar(
        select(Meal).where(Meal.id == meal_id, Meal.user_id == current_user.id)
    )
    if meal is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Meal not found.",
        )
    db.delete(meal)
    db.commit()
