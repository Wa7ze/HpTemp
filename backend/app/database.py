from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, DeclarativeBase
from dotenv import load_dotenv
import os

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")

# Explicit connection pool. Neon closes idle connections, so recycle them
# before that happens; pre_ping drops any that died anyway. Timeouts stop one
# slow query or an unreachable DB from tying up a worker indefinitely.
_pg = DATABASE_URL.startswith("postgres")
# Neon's pooled ("-pooler") endpoint rejects the `options` startup parameter
_pooled = "-pooler" in DATABASE_URL
engine = create_engine(
    DATABASE_URL,
    pool_pre_ping=True,
    pool_size=int(os.getenv("DB_POOL_SIZE", "5")),
    max_overflow=int(os.getenv("DB_MAX_OVERFLOW", "10")),
    pool_recycle=280,
    pool_timeout=10,
    connect_args=(
        {"connect_timeout": 10}
        if _pooled else
        {"connect_timeout": 10, "options": "-c statement_timeout=30000"}
    ),
) if _pg else create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


class Base(DeclarativeBase):
    pass


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
