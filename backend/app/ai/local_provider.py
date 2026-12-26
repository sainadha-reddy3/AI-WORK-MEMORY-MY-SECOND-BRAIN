"""
Local provider — everything runs on this machine.

  * embed()                → multilingual embedding model (search)
  * structure_memory()     → deterministic rules (fast, never invents)
  * answer_from_memories() → the local LLM via Ollama, which writes the
                             answer from the user's memories only.
                             Falls back to rules if Ollama is unreachable.

No network calls leave this machine.
"""

from functools import lru_cache

from app.ai.base import AIProvider, MemoryAnswer, StructuredMemory
from app.ai.mock_provider import MockProvider
from app.ai.ollama_provider import OllamaProvider
from app.core.config import settings

MODEL_NAME = settings.embedding_model

# Stored with every vector, so vectors from different models are never
# compared with each other by mistake.
EMBEDDING_ID = f"local:{MODEL_NAME.split('/')[-1]}"


@lru_cache(maxsize=1)
def _load_model():
    """Load the embedding model once and keep it in memory."""
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(MODEL_NAME)


class LocalProvider(AIProvider):
    name = "local"
    embedding_id = EMBEDDING_ID

    def __init__(self) -> None:
        # Structuring stays rule-based: instant, and it never invents
        # topics that would quietly pollute the memory store.
        self._rules = MockProvider()
        # Writing answers is the LLM's job. OllamaProvider already
        # refuses to answer without memories and falls back to rules
        # whenever the model is unreachable or returns nothing.
        self._writer = OllamaProvider()

    def is_available(self) -> bool:
        try:
            _load_model()
            return True
        except Exception:
            return False

    def structure_memory(self, text: str) -> StructuredMemory:
        return self._rules.structure_memory(text)

    def answer_from_memories(self, question: str, memories: list[dict]) -> MemoryAnswer:
        return self._writer.answer_from_memories(question, memories)

    def embed(self, text: str) -> list[float]:
        """Real semantic embedding — the reason this provider exists."""
        # E5 models expect a prefix. "query: " is the recommended choice
        # when the same function embeds both questions and memories.
        if "e5" in MODEL_NAME.lower():
            text = f"query: {text}"
        vector = _load_model().encode(text, normalize_embeddings=True)
        return vector.tolist()