"""
Reconstruct My Day — a short guided interview at the end of a day.

Each answer becomes a memory dated to that day. Rules:
  * "I don't remember" leaves the slot UNKNOWN — nothing is invented
  * every memory records which question it answered
  * answers to the "not sure" question are always marked uncertain
"""

from datetime import date

from sqlalchemy.orm import Session

from app.models import Evidence, Memory
from app.schemas import MemoryCapture
from app.services.dates import local_today
from app.services.embedding_service import embed_memory
from app.services.memory_service import capture_memory, list_memories

QUESTIONS = [
    {"id": "morning", "text": "What did you work on in the morning?", "memory_type": None, "uncertain": False},
    {"id": "afternoon", "text": "What did you work on in the afternoon or evening?", "memory_type": None, "uncertain": False},
    {"id": "problems", "text": "Did anything break, fail or surprise you?", "memory_type": "incident", "uncertain": False},
    {"id": "solutions", "text": "Did you fix or solve anything? How?", "memory_type": "solution", "uncertain": False},
    {"id": "learned", "text": "What did you learn today?", "memory_type": "learning", "uncertain": False},
    {"id": "unsure", "text": "Anything you did but aren't sure about?", "memory_type": None, "uncertain": True},
]
BY_ID = {q["id"]: q for q in QUESTIONS}


class ReconstructError(ValueError):
    pass


def questions_for(db: Session, day: date) -> dict:
    """The questions, plus what's already recorded that day."""
    existing = list_memories(db, since=day, until=day, limit=50)
    return {
        "day": day,
        "questions": [{"id": q["id"], "text": q["text"]} for q in QUESTIONS],
        "already_recorded": [
            {"id": str(m.id), "title": m.title, "memory_type": m.memory_type} for m in existing
        ],
    }


def reconstruct_day(db: Session, day: date, answers: list[dict]) -> dict:
    """Turn answers into memories. Unknown or blank answers create nothing."""
    if day > local_today():
        raise ReconstructError("You can't reconstruct a day that hasn't happened yet.")

    created: list[Memory] = []
    unknown: list[str] = []
    skipped: list[str] = []

    for a in answers:
        q = BY_ID.get(a.get("question_id", ""))
        if q is None:
            continue
        text = (a.get("text") or "").strip()

        if a.get("unknown"):
            unknown.append(q["text"])
            continue
        if not text:
            skipped.append(q["text"])
            continue

        memory, _ = capture_memory(db, MemoryCapture(text=text, occurred_on=day))

        # The question tells us more than the words alone can.
        if q["memory_type"] and memory.memory_type == "note":
            memory.memory_type = q["memory_type"]
        if q["uncertain"]:
            memory.confidence = "uncertain"

        db.add(
            Evidence(
                memory_id=memory.id,
                source_type="user_typed",
                source_detail=f"Answered during Reconstruct My Day — question: “{q['text']}”",
                excerpt=text[:500],
            )
        )
        db.commit()
        db.refresh(memory)
        embed_memory(db, memory)
        created.append(memory)

    return {"day": day, "created": created, "unknown": unknown, "skipped": skipped}