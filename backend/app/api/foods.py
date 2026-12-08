from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.schemas.food import FoodResponse
from app.services.nutrition import search_foods

router = APIRouter(prefix="/foods", tags=["foods"])


@router.get("", response_model=list[FoodResponse])
def list_foods(
    q: str = Query(default="", max_length=100),
    limit: int = Query(default=30, ge=1, le=200),
    db: Session = Depends(get_db),
) -> list[FoodResponse]:
    """Search reference foods by name."""
    return search_foods(db, query=q, limit=limit)
