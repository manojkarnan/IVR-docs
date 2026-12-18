"""Isolated local E2E test runner: starts temporary SQLite FastAPI + built Next.js, runs Playwright E2E."""

import importlib.util
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[3]
BACKEND_DIR = ROOT / "backend"
FRONTEND_DIR = ROOT / "frontend"

sys.path.insert(0, str(BACKEND_DIR))


def wait_http(url: str, timeout: float = 30.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as res:
                if res.status < 500:
                    return
        except Exception:
            time.sleep(0.4)
    raise RuntimeError(f"Timed out waiting for {url}")


def seed_temp_db(db_path: Path) -> None:
    os.environ["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
    os.environ.setdefault("SECRET_KEY", "e2e-test-secret-key-at-least-32-characters-long")
    os.environ.setdefault("DEBUG", "true")

    from app.core.security import get_password_hash
    from app.db.base import Base
    from app.db.session import SessionLocal, engine
    from app.main import seed_branches, seed_statuses
    from app.models.user import User, UserRole

    Base.metadata.create_all(bind=engine)

    mig_path = BACKEND_DIR / "alembic" / "versions" / "002_client_uniqueness_idempotency_and_rls.py"
    spec = importlib.util.spec_from_file_location("mig002", mig_path)
    mig002 = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mig002)

    from alembic.migration import MigrationContext
    from alembic.operations import Operations

    with engine.begin() as conn:
        ctx = MigrationContext.configure(conn)
        with Operations.context(ctx):
            mig002.upgrade()

    db = SessionLocal()
    try:
        seed_branches(db)
        seed_statuses(db)
        user = User(
            id=uuid.uuid4(),
            name="E2E Agent",
            email="agent.e2e@test.local",
            password_hash=get_password_hash("TestPass@123"),
            role=UserRole.user,
            branch="chennai",
            is_active=True,
        )
        db.add(user)
        db.commit()
    finally:
        db.close()
    engine.dispose()


def main() -> int:
    tmp_dir = Path(tempfile.mkdtemp(prefix="leadflow_e2e_"))
    db_path = tmp_dir / "e2e.db"
    backend_proc = None
    frontend_proc = None
    try:
        seed_temp_db(db_path)

        backend_env = os.environ.copy()
        backend_env["DATABASE_URL"] = f"sqlite:///{db_path.as_posix()}"
        backend_env["SECRET_KEY"] = "e2e-test-secret-key-at-least-32-characters-long"
        backend_env["DEBUG"] = "true"
        backend_env["BACKEND_CORS_ORIGINS"] = "http://127.0.0.1:3000,http://localhost:3000"

        backend_proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--host",
                "127.0.0.1",
                "--port",
                "8000",
            ],
            cwd=str(BACKEND_DIR),
            env=backend_env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        npx_cmd = "npx.cmd" if os.name == "nt" else "npx"
        frontend_proc = subprocess.Popen(
            [npx_cmd, "next", "start", "-p", "3000"],
            cwd=str(FRONTEND_DIR),
            env=os.environ.copy(),
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )

        wait_http("http://127.0.0.1:8000/api/health", timeout=30)
        wait_http("http://localhost:3000/login", timeout=30)

        res = subprocess.run(
            ["node", "tests/e2e/clients-new.spec.mjs"],
            cwd=str(FRONTEND_DIR),
            env=os.environ.copy(),
        )
        return res.returncode
    finally:
        for proc in (frontend_proc, backend_proc):
            if proc and proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
        shutil.rmtree(tmp_dir, ignore_errors=True)


if __name__ == "__main__":
    raise SystemExit(main())
