"""
Meeting memory — turn a pasted meeting transcript into one memory.

Rules (never invent anything):
  * every decision, action item and open question is a line copied
    word for word from the transcript
  * an action's owner is only filled in when the transcript says it
    ("I'll …" from a named speaker, or "Ravi will …"); otherwise "not stated"
  * on save, every item is checked against the transcript again —
    anything that isn't in it is refused
  * the full transcript is kept as evidence on the memory
"""

import re
from datetime import date

from sqlalchemy.orm import Session

from app.models import Evidence, Memory
from app.schemas import MemoryCapture
from app.services.dates import local_today
from app.services.embedding_service import embed_memory
from app.services.memory_service import capture_memory

MAX_TRANSCRIPT_CHARS = 100_000

# "Ravi: text", "[10:02] Ravi: text", "10:02 Ravi Kumar: text"
SPEAKER_RE = re.compile(r"^\s*(?:\[?\d{1,2}:\d{2}(?::\d{2})?\]?\s*)?([A-Za-z][A-Za-z .'-]{0,30}?)\s*:\s+(.+)$")

DECISION_WORDS = [
    "decided", "decision", "agreed", "we will go with", "we'll go with", "let's go with",
    "lets go with", "final call", "approved", "we will use", "we'll use", "conclusion",
]
ACTION_WORDS = [
    "action item", "todo", "to-do", "i will", "i'll", "will take", "will look into",
    "will fix", "will check", "will send", "will update", "will do", "can you", "could you",
    "please", "follow up", "follow-up", "assign", "owner",
]
DUE_RE = re.compile(
    r"\b(by|before|on|until)\s+(today|tonight|tomorrow|eod|end of day|end of week|next week|"
    r"monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d{1,2}(?:st|nd|rd|th)?\s+\w+)\b",
    re.IGNORECASE,
)
NAMED_OWNER_RE = re.compile(r"^([A-Z][a-z]+)\s+(?:will|to|should|is going to)\s+", re.UNICODE)
NOT_NAMES = {"we", "i", "you", "they", "it", "this", "that", "team", "everyone", "someone"}


class MeetingError(ValueError):
    pass


def _has(text: str, words: list[str]) -> bool:
    low = f" {text.lower()} "
    return any(w in low for w in words)


def _split(line: str) -> tuple[str | None, str]:
    m = SPEAKER_RE.match(line)
    if m and m.group(1).strip().lower() not in NOT_NAMES:
        return m.group(1).strip(), m.group(2).strip()
    return None, line.strip()


def _owner(speaker: str | None, said: str) -> str:
    low = said.lower()
    if speaker and (low.startswith("i will") or low.startswith("i'll") or " i'll " in f" {low} " or " i will " in f" {low} "):
        return speaker
    m = NAMED_OWNER_RE.match(said)
    if m and m.group(1).lower() not in NOT_NAMES:
        return m.group(1)
    return "not stated"


def extract(transcript: str) -> dict:
    """Find decisions, actions, questions and people. Lines are copied, never rewritten."""
    transcript = (transcript or "").strip()
    if not transcript:
        raise MeetingError("Paste a meeting transcript first.")
    if len(transcript) > MAX_TRANSCRIPT_CHARS:
        raise MeetingError("That transcript is too long (100,000 characters max).")

    people: list[str] = []
    decisions: list[dict] = []
    actions: list[dict] = []
    questions: list[dict] = []

    for raw in transcript.splitlines():
        if not raw.strip():
            continue
        speaker, said = _split(raw)
        if speaker and speaker not in people:
            people.append(speaker)
        if len(said) < 4:
            continue

        item = {"text": said, "speaker": speaker}
        if _has(said, DECISION_WORDS):
            decisions.append(item)
        elif _has(said, ACTION_WORDS):
            due = DUE_RE.search(said)
            actions.append({**item, "owner": _owner(speaker, said), "due": due.group(0) if due else None})
        elif said.endswith("?"):
            questions.append(item)

    return {"people": people, "decisions": decisions, "actions": actions, "questions": questions}


def _check(items: list[str], transcript: str, kind: str) -> None:
    for t in items:
        if t.strip() and t.strip() not in transcript:
            raise MeetingError(f"This {kind} isn't in the transcript, so it can't be saved: “{t[:80]}”")


def save_meeting(
    db: Session,
    *,
    title: str,
    day: date,
    transcript: str,
    people: list[str],
    decisions: list[str],
    actions: list[dict],
    questions: list[str],
) -> Memory:
    transcript = (transcript or "").strip()
    if not transcript:
        raise MeetingError("The transcript is empty.")
    if day > local_today():
        raise MeetingError("A meeting can't be dated in the future.")

    _check(decisions, transcript, "decision")
    _check([a.get("text", "") for a in actions], transcript, "action item")
    _check(questions, transcript, "question")
    _check(people, transcript, "name")

    title = (title or "").strip() or "Meeting"
    parts = [f"Meeting: {title}"]
    if people:
        parts.append("People: " + ", ".join(people))
    if decisions:
        parts.append("Decisions:\n" + "\n".join(f"- {d}" for d in decisions))
    if actions:
        lines = []
        for a in actions:
            extra = f" (owner: {a.get('owner') or 'not stated'}"
            extra += f", {a['due']})" if a.get("due") else ")"
            lines.append(f"- {a['text']}{extra}")
        parts.append("Action items:\n" + "\n".join(lines))
    if questions:
        parts.append("Open questions:\n" + "\n".join(f"- {q}" for q in questions))
    if len(parts) == 1:
        parts.append("No decisions, action items or open questions were picked from the transcript.")

    memory, _ = capture_memory(db, MemoryCapture(text="\n\n".join(parts), occurred_on=day))
    memory.memory_type = "meeting"
    memory.title = f"Meeting: {title}"[:200]

    db.add(
        Evidence(
            memory_id=memory.id,
            source_type="meeting_transcript",
            source_detail=f"Pasted meeting transcript — {title} ({day.isoformat()})",
            excerpt=transcript,
        )
    )
    db.commit()
    db.refresh(memory)
    embed_memory(db, memory)
    return memory