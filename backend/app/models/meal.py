from datetime import datetime, timezone
from typing import TYPE_CHECKING

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base

if TYPE_CHECKING:
    from app.models.food import Food
    from app.models.user import User


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Meal(Base):
    """User-logged meal with portion size and estimated nutrition."""

    __tablename__ = "meals"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    food_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("foods.id", ondelete="RESTRICT"), index=True, nullable=False
    )
    grams: Mapped[float] = mapped_column(Float, nullable=False)
    kcal: Mapped[float] = mapped_column(Float, nullable=False)
    protein_g: Mapped[float] = mapped_column(Float, nullable=False)
    carbs_g: Mapped[float] = mapped_column(Float, nullable=False)
    fat_g: Mapped[float] = mapped_column(Float, nullable=False)
    image_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    eaten_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utc_now, index=True, nullable=False
    )

    user: Mapped["User"] = relationship(back_populates="meals")
    food: Mapped["Food"] = relationship(lazy="joined")

    @property
    def food_name(self) -> str:
        return self.food.name if self.food else ""

    @property
    def food_source(self) -> str:
        return self.food.source if self.food else ""

