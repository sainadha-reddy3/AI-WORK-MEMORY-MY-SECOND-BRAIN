"""Meeting memory API: extract a preview, then save what the user kept."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

# Same database dependency the Reconstruct routes already use.
from app.api.reconstruct import get_db
from app.schemas import MemoryRead
from app.services.meeting_service import MeetingError, extract, save_meeting

router = APIRouter(prefix="/meetings", tags=["meetings"])


class ExtractRequest(BaseModel):
    transcript: str


class MeetingItem(BaseModel):
    text: str
    speaker: str | None = None


class ActionItem(MeetingItem):
    owner: str = "not stated"
    due: str | None = None


class ExtractResult(BaseModel):
    people: list[str]
    decisions: list[MeetingItem]
    actions: list[ActionItem]
    questions: list[MeetingItem]


class SaveRequest(BaseModel):
    title: str = ""
    day: date
    transcript: str
    people: list[str] = Field(default_factory=list)
    decisions: list[str] = Field(default_factory=list)
    actions: list[ActionItem] = Field(default_factory=list)
    questions: list[str] = Field(default_factory=list)


@router.post("/extract", response_model=ExtractResult)
def extract_meeting(body: ExtractRequest):
    try:
        return extract(body.transcript)
    except MeetingError as e:
        raise HTTPException(status_code=400, detail=str(e))


@router.post("", response_model=MemoryRead)
def create_meeting(body: SaveRequest, db: Session = Depends(get_db)):
    try:
        return save_meeting(
            db,
            title=body.title,
            day=body.day,
            transcript=body.transcript,
            people=body.people,
            decisions=body.decisions,
            actions=[a.model_dump() for a in body.actions],
            questions=body.questions,
        )
    except MeetingError as e:
        raise HTTPException(status_code=400, detail=str(e))