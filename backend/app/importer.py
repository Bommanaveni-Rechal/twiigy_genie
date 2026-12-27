from sqlalchemy.orm import Session

from .dataset import INJECTION, load
from .models import Base, Dish, Restaurant


def import_dataset(db: Session) -> tuple[int, int]:
    restaurants, dishes = load()
    Base.metadata.create_all(db.get_bind())
    for row in restaurants:
        db.merge(Restaurant(
            id=row["id"], name=row["name"], city=row["city"], cuisine=row["cuisine"],
            description=row["description"], lat=row["lat"], lng=row["lng"], rating=row["rating"],
            open_hours=row["open_hours"], is_open=row["is_open"], price_band=row["price_band"],
            description_flagged=bool(INJECTION.search(row["description"] or "")),
        ))
    for row in dishes:
        db.merge(Dish(**row))
    db.commit()
    return len(restaurants), len(dishes)
