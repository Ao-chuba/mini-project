from collections import defaultdict
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.database import get_db
from app.models.activity import Activity
from app.models.meal import Meal
from app.models.user import User
from app.schemas.dashboard import (
    DashboardDayPoint,
    DashboardResponse,
    DashboardTotals,
)
from app.services.energy import (
    calculate_bmr,
    calculate_daily_expenditure,
    calculate_energy_balance,
)

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _to_utc_date(dt: datetime) -> date:
    if dt.tzinfo is None:
        return dt.date()
    return dt.astimezone(timezone.utc).date()


@router.get("", response_model=DashboardResponse)
def get_dashboard(
    range_param: Literal["day", "week"] = Query(default="day", alias="range"),
    anchor_date: date | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardResponse:
    """Return estimated intake, expenditure, energy balance, and trends for day or week."""
    end_date = anchor_date or datetime.now(timezone.utc).date()
    num_days = 1 if range_param == "day" else 7
    start_date = end_date - timedelta(days=num_days - 1)

    start_dt = datetime.combine(start_date, time.min, tzinfo=timezone.utc)
    end_dt = datetime.combine(end_date, time.max, tzinfo=timezone.utc)

    meals = list(
        db.scalars(
            select(Meal).where(
                Meal.user_id == current_user.id,
                Meal.eaten_at >= start_dt,
                Meal.eaten_at <= end_dt,
            )
        ).all()
    )
    activities = list(
        db.scalars(
            select(Activity).where(
                Activity.user_id == current_user.id,
                Activity.done_at >= start_dt,
                Activity.done_at <= end_dt,
            )
        ).all()
    )

    profile_complete = all(
        v is not None
        for v in (
            current_user.age,
            current_user.sex,
            current_user.height_cm,
            current_user.weight_kg,
        )
    )
    bmr_kcal = (
        calculate_bmr(
            weight_kg=current_user.weight_kg,
            height_cm=current_user.height_cm,
            age=current_user.age,
            sex=current_user.sex,
        )
        if profile_complete
        else None
    )

    meals_by_day: dict[date, list[Meal]] = defaultdict(list)
    for meal in meals:
        meals_by_day[_to_utc_date(meal.eaten_at)].append(meal)

    activities_by_day: dict[date, list[Activity]] = defaultdict(list)
    for act in activities:
        activities_by_day[_to_utc_date(act.done_at)].append(act)

    daily_points: list[DashboardDayPoint] = []
    for offset in range(num_days):
        day = start_date + timedelta(days=offset)
        day_meals = meals_by_day[day]
        day_acts = activities_by_day[day]

        day_intake = round(sum(m.kcal for m in day_meals), 2)
        day_protein = round(sum(m.protein_g for m in day_meals), 2)
        day_carbs = round(sum(m.carbs_g for m in day_meals), 2)
        day_fat = round(sum(m.fat_g for m in day_meals), 2)
        day_act_kcal = round(sum(a.kcal for a in day_acts), 2)

        if bmr_kcal is not None:
            day_exp = calculate_daily_expenditure(bmr_kcal, [a.kcal for a in day_acts])
            day_bal = calculate_energy_balance(day_intake, day_exp)
        else:
            day_exp = None
            day_bal = None

        daily_points.append(
            DashboardDayPoint(
                date=day,
                label=day.strftime("%b %d"),
                intake_kcal=day_intake,
                protein_g=day_protein,
                carbs_g=day_carbs,
                fat_g=day_fat,
                activity_kcal=day_act_kcal,
                expenditure_kcal=day_exp,
                energy_balance_kcal=day_bal,
            )
        )

    total_intake = round(sum(p.intake_kcal for p in daily_points), 2)
    total_protein = round(sum(p.protein_g for p in daily_points), 2)
    total_carbs = round(sum(p.carbs_g for p in daily_points), 2)
    total_fat = round(sum(p.fat_g for p in daily_points), 2)
    total_activity_kcal = round(sum(p.activity_kcal for p in daily_points), 2)

    if bmr_kcal is not None:
        resting_exp = round(bmr_kcal * 1.2 * num_days, 2)
        total_exp = round(resting_exp + total_activity_kcal, 2)
        total_balance = calculate_energy_balance(total_intake, total_exp)
    else:
        resting_exp = None
        total_exp = None
        total_balance = None

    return DashboardResponse(
        range=range_param,
        start_date=start_date,
        end_date=end_date,
        profile_complete=profile_complete,
        bmr_kcal=bmr_kcal,
        calorie_goal=current_user.calorie_goal,
        totals=DashboardTotals(
            intake_kcal=total_intake,
            protein_g=total_protein,
            carbs_g=total_carbs,
            fat_g=total_fat,
            activity_kcal=total_activity_kcal,
            resting_expenditure_kcal=resting_exp,
            total_expenditure_kcal=total_exp,
            energy_balance_kcal=total_balance,
            meal_count=len(meals),
            activity_count=len(activities),
        ),
        daily=daily_points,
    )
