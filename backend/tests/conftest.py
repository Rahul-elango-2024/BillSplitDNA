import shutil
import tempfile
from collections.abc import Generator

import psycopg
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine.url import make_url
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.core.config import get_settings
from app.core.database import Base, get_db
from app.main import app


def _ensure_test_database() -> str:
    """Create an isolated *_test PostgreSQL database without touching the dev database."""
    settings = get_settings()
    dev_url = make_url(settings.database_url)
    test_db_name = f"{dev_url.database}_test"
    assert test_db_name != dev_url.database and test_db_name.endswith("_test")

    with psycopg.connect(
        host=dev_url.host or "localhost",
        port=dev_url.port or 5432,
        user=dev_url.username,
        password=dev_url.password,
        dbname="postgres",
        autocommit=True,
    ) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (test_db_name,))
            if cur.fetchone() is None:
                cur.execute(f'CREATE DATABASE "{test_db_name}"')

    return dev_url.set(database=test_db_name).render_as_string(hide_password=False)


TEST_DATABASE_URL = _ensure_test_database()
test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True, future=True)
TestingSessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=test_engine,
    class_=Session,
)


@pytest.fixture(scope="session", autouse=True)
def setup_test_schema() -> Generator[None, None, None]:
    """Create schema once on the isolated test database and isolate upload dir."""
    settings = get_settings()
    orig_upload_dir = settings.upload_dir
    temp_uploads = tempfile.mkdtemp(prefix="billsplit_test_uploads_")
    settings.upload_dir = temp_uploads

    Base.metadata.drop_all(bind=test_engine)
    Base.metadata.create_all(bind=test_engine)
    try:
        yield
    finally:
        settings.upload_dir = orig_upload_dir
        shutil.rmtree(temp_uploads, ignore_errors=True)
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Provide a clean test database session per test by truncating test tables beforehand."""
    with test_engine.begin() as conn:
        table_names = ", ".join(f'"{t.name}"' for t in reversed(Base.metadata.sorted_tables))
        conn.execute(text(f"TRUNCATE TABLE {table_names} RESTART IDENTITY CASCADE"))

    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """FastAPI TestClient wired to the isolated test PostgreSQL session."""

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
