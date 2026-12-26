"""Reconstruct My Day endpoints."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.schemas import MemoryRead
from app.services.dates import local_today
from app.services.reconstruct_service import ReconstructError, questions_for, reconstruct_day

router = APIRouter(prefix="/reconstruct", tags=["reconstruct"])


class Answer(BaseModel):
    question_id: str
    text: str = Field(default="", max_length=5000)
    unknown: bool = False


class ReconstructRequest(BaseModel):
    day: date
    answers: list[Answer]


class ReconstructResult(BaseModel):
    day: date
    created: list[MemoryRead]
    unknown: list[str]
    skipped: list[str]


@router.get("/questions")
def get_questions(day: date | None = None, db: Session = Depends(get_db)):
    return questions_for(db, day or local_today())


@router.post("", response_model=ReconstructResult)
def submit(data: ReconstructRequest, db: Session = Depends(get_db)):
    try:
        return reconstruct_day(db, data.day, [a.model_dump() for a in data.answers])
    except ReconstructError as exc:
        raise HTTPException(status_code=422, detail=str(exc))