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
    FOOD101_FALLBACK_THRESHOLD,
    GENERAL_FOOD_MATCH_THRESHOLD,
    LOW_CONFIDENCE_THRESHOLD,
    ImageValidationError,
    detect_food_item_count,
    predict,
    predict_general,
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
    food_model_confidence = raw_predictions[0][1] if raw_predictions else 0.0
    model_id = settings.food_model_id
    if food_model_confidence < FOOD101_FALLBACK_THRESHOLD:
        food_names = list(db.scalars(select(Food.name).order_by(Food.name)).all())
        general_predictions = predict_general(image, food_names) if food_names else []
        matched_general_predictions: list[tuple[str, float]] = []
        matched_food_names: set[str] = set()
        for label, confidence in general_predictions:
            food = find_food_for_label(db, label, allow_partial=False)
            if food is not None and food.name not in matched_food_names:
                matched_general_predictions.append((food.name, confidence))
                matched_food_names.add(food.name)
        if (
            matched_general_predictions
            and matched_general_predictions[0][1] >= GENERAL_FOOD_MATCH_THRESHOLD
        ):
            raw_predictions = matched_general_predictions
            model_id = "openai/clip-vit-base-patch32"

    predictions: list[RecognitionPrediction] = []
    primary_food: Food | None = None
    for label, confidence in raw_predictions[:3]:
        matched_food = find_food_for_label(db, label)
        if not predictions:
            primary_food = matched_food
        predictions.append(
            RecognitionPrediction(
                label=label,
                display_label=label.replace("_", " ").title(),
                confidence=confidence,
                food=FoodResponse.model_validate(matched_food) if matched_food else None,
            )
        )

    detected_count = (
        detect_food_item_count(image, primary_food.name) if primary_food else None
    )
    item_count = detected_count or 1
    count_source = "vision" if detected_count else "serving_default"
    estimated_grams = (
        round(primary_food.default_serving_g * item_count, 1)
        if primary_food
        else None
    )
    estimated_kcal = (
        round(primary_food.kcal * estimated_grams / 100, 1)
        if primary_food and estimated_grams is not None
        else None
    )

    top_conf = predictions[0].confidence if predictions else 0.0
    needs_review = (
        model_id == settings.food_model_id
        and food_model_confidence < FOOD101_FALLBACK_THRESHOLD
    )
    is_confident = top_conf >= LOW_CONFIDENCE_THRESHOLD and not needs_review
    status_label = "ok" if is_confident else "not sure"
    if not is_confident:
        message = (
            "Not sure — low confidence or dish may not be in Food-101. "
            "Please confirm or search manually."
        )
    elif model_id != settings.food_model_id:
        message = (
            "Best match from CLIP across catalog foods. Please confirm the food and portion "
            "before logging."
        )
    else:
        message = (
            "Top predictions from Food-101 classifier (estimates only — confirm or edit below)."
        )

    return RecognitionResponse(
        predictions=predictions,
        is_confident=is_confident,
        status=status_label,
        message=message,
        model_id=model_id,
        item_count=item_count if primary_food else None,
        count_source=count_source if primary_food else None,
        estimated_grams=estimated_grams,
        estimated_kcal=estimated_kcal,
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
