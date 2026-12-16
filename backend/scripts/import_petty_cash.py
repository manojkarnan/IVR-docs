"""CLI script to import IVR Energy Petty Cash Excel workbook into the active database."""

import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
os.chdir(BACKEND_DIR)

from app.db.base import Base  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
import app.models  # noqa: F401, E402
from app.models.user import User, UserRole  # noqa: E402
from app.services.petty_cash_service import import_workbook_bytes  # noqa: E402


def main():
    xlsx_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(r"D:\IVR_Energy_Daily_Monthly_Petty_Cash.xlsx")
    if not xlsx_path.is_file():
        print(f"Workbook not found: {xlsx_path}")
        sys.exit(1)

    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        admin = db.query(User).filter(User.role == UserRole.admin).first()
        imported_by = admin.id if admin else None
        result = import_workbook_bytes(
            db,
            xlsx_path.read_bytes(),
            xlsx_path.name,
            imported_by=imported_by,
        )
        print(result.model_dump())
    finally:
        db.close()


if __name__ == "__main__":
    main()
