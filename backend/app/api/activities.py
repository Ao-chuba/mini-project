from datetime import date, datetime, time, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models.activity import Activity
from app.models.user import User
from app.schemas.activity import ActivityCreate, ActivityResponse, ActivityTypeResponse
from app.services.energy import (
    calculate_activity_kcal,
    get_met_for_activity,
    load_activity_catalog,
    normalize_activity_type,
)

router = APIRouter(prefix="/activities", tags=["activities"])


@router.get("/types", response_model=list[ActivityTypeResponse])
def list_activity_types() -> list[dict]:
    """Return supported activity types and Compendium MET values."""
    return load_activity_catalog()


@router.get("", response_model=list[ActivityResponse])
def list_activities(
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[Activity]:
    """List physical activities logged by the authenticated user."""
    stmt = select(Activity).where(Activity.user_id == current_user.id)
    if start_date is not None:
        start_dt = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
        stmt = stmt.where(Activity.done_at >= start_dt)
    if end_date is not None:
        end_dt = datetime.combine(end_date, time.max, tzinfo=timezone.utc)
        stmt = stmt.where(Activity.done_at <= end_dt)

    stmt = stmt.order_by(Activity.done_at.desc(), Activity.id.desc()).limit(limit)
    return list(db.scalars(stmt).all())


@router.post("", response_model=ActivityResponse, status_code=status.HTTP_201_CREATED)
def create_activity(
    payload: ActivityCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Activity:
    """Log a physical activity session and compute estimated energy burned."""
    if current_user.weight_kg is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please complete your profile (weight) before logging activities.",
        )

    normalized_type = normalize_activity_type(payload.type)
    met = payload.met if payload.met is not None else get_met_for_activity(normalized_type)
    if met is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unknown activity type '{payload.type}'. Provide a valid type or custom MET.",
        )

    kcal = calculate_activity_kcal(
        met=met,
        weight_kg=current_user.weight_kg,
        minutes=payload.minutes,
    )

    done_at = payload.done_at or datetime.now(timezone.utc)
    if done_at.tzinfo is None:
        done_at = done_at.replace(tzinfo=timezone.utc)

    activity = Activity(
        user_id=current_user.id,
        type=normalized_type,
        minutes=payload.minutes,
        met=met,
        kcal=kcal,
        done_at=done_at,
    )
    db.add(activity)
    db.commit()
    db.refresh(activity)
    return activity


@router.delete("/{activity_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_activity(
    activity_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Delete a logged activity belonging to the authenticated user."""
    activity = db.scalar(
        select(Activity).where(
            Activity.id == activity_id, Activity.user_id == current_user.id
        )
    )
    if activity is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Activity not found.",
        )
    db.delete(activity)
    db.commit()
