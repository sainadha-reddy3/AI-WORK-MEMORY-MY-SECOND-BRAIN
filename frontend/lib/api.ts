/**
 * Backend API client.
 *
 * Every call to the backend goes through here, so changing the URL
 * or adding authentication later means editing one file.
 */

// Calls go to our own origin and are proxied to the backend by
// next.config.ts, which avoids cross-origin requests entirely — and
// lets the login cookie flow automatically.
const API_URL = "/api";

/* ---------- types ---------- */

export type Evidence = {
  id: string;
  source_type: string;
  source_detail: string | null;
  excerpt: string | null;
  attachment_id: string | null;
  created_at: string;
};

export type AttachmentBrief = {
  id: string;
  kind: string;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  extraction_method: string | null;
  extraction_confidence: number | null;
  text_confirmed: boolean;
};

export type Memory = {
  id: string;
  occurred_on: string;
  created_at: string;
  title: string;
  content: string;
  memory_type: string;
  confidence: string;
  topics: string[];
  project: string | null;
  language: string;
  raw_input: string | null;
  evidence: Evidence[];
  attachments: AttachmentBrief[];
};

export type MemoryCreate = {
  occurred_on: string;
  title: string;
  content: string;
  memory_type?: string;
  confidence?: string;
  topics?: string[];
  language?: string;
};

export type CapturePreview = {
  provider: string;
  ai_available: boolean;
  title: string;
  memory_type: string;
  confidence: string;
  topics: string[];
  language: string;
  uncertainty_markers: string[];
};

export type CaptureResult = {
  memory: Memory;
  preview: CapturePreview;
};

export type DateFilter = {
  label: string;
  since: string;
  until: string;
};

export type AskResponse = {
  question: string;
  has_recorded_memory: boolean;
  answer: string;
  general_knowledge: string | null;
  sources: Memory[];
  provider: string;
  provider_available: boolean;
  date_filter: DateFilter | null;
};

export type TopicSummary = {
  topic: string;
  count: number;
  last_seen: string;
};

export type RelatedTopic = {
  topic: string;
  shared_memories: number;
};

export type TopicHistory = {
  topic: string;
  total: number;
  first_seen: string | null;
  last_seen: string | null;
  uncertain_count: number;
  timeline: Memory[];
  by_type: Record<string, Memory[]>;
  related_topics: RelatedTopic[];
};

export type UploadedAttachment = AttachmentBrief & {
  memory_id: string | null;
  sha256: string;
  created_at: string;
};

export type UploadResult = {
  attachment: UploadedAttachment;
  memory: Memory;
};

export type AttachmentText = {
  id: string;
  original_filename: string;
  kind: string;
  content_type: string;
  extraction_method: string | null;
  extraction_confidence: number | null;
  text_confirmed: boolean;
  text: string | null;
};

export type Transcript = {
  text: string;
  language: string;
  language_probability: number;
  duration: number;
  confidence: number | null;
  unclear_segments: number;
  script_mismatch: boolean;
  script_converted: string | null;
  model: string;
};

/* ---------- helpers ---------- */

// Every backend call goes through here. If the session is missing or
// expired, the backend answers 401 — we send the browser to /login.
async function request(input: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init);
  if (res.status === 401 && typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) {
    window.location.href = "/login";
    throw new Error("Please log in.");
  }
  return res;
}

// Turn an error response into a readable message. FastAPI puts the
// reason in `detail`, which is far more useful than the raw body.
async function errorMessage(res: Response, fallback: string): Promise<string> {
  const body = await res.text();
  try {
    const parsed = JSON.parse(body);
    if (typeof parsed.detail === "string") return parsed.detail;
  } catch {
    // not JSON — fall through
  }
  return `${fallback} (${res.status})`;
}

/* ---------- auth ---------- */

export async function login(password: string): Promise<void> {
  const res = await request(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Login failed"));
}

export async function logout(): Promise<void> {
  await request(`${API_URL}/auth/logout`, { method: "POST" });
}

/* ---------- memories ---------- */

export async function listMemories(): Promise<Memory[]> {
  const res = await request(`${API_URL}/memories`, { cache: "no-store" });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to load memories"));
  return res.json();
}

export async function createMemory(data: MemoryCreate): Promise<Memory> {
  const res = await request(`${API_URL}/memories`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to save memory"));
  return res.json();
}

// Create a memory from natural language. The AI proposes title, type
// and topics; the response includes what was inferred.
export async function captureMemory(text: string): Promise<CaptureResult> {
  const res = await request(`${API_URL}/memories/capture`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to save memory"));
  return res.json();
}

/* ---------- ask ---------- */

export async function askQuestion(question: string): Promise<AskResponse> {
  const res = await request(`${API_URL}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to ask"));
  return res.json();
}

/* ---------- topics ---------- */

export async function listTopics(): Promise<TopicSummary[]> {
  const res = await request(`${API_URL}/topics`, { cache: "no-store" });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to load topics"));
  return res.json();
}

export async function getTopicHistory(topic: string): Promise<TopicHistory> {
  const res = await request(`${API_URL}/topics/${encodeURIComponent(topic)}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to load topic"));
  return res.json();
}

/* ---------- attachments ---------- */

// Upload a file as evidence. An optional note describes it; an optional
// kind (e.g. "notebook_photo") says what sort of file it is.
export async function uploadAttachment(file: File, note?: string, kind?: string): Promise<UploadResult> {
  const form = new FormData();
  form.append("file", file);
  if (note && note.trim()) form.append("note", note.trim());
  if (kind) form.append("kind", kind);

  const res = await request(`${API_URL}/attachments`, { method: "POST", body: form });
  if (!res.ok) throw new Error(await errorMessage(res, "Upload failed"));
  return res.json();
}

// URL of the original file, exactly as uploaded.
export function attachmentUrl(id: string): string {
  return `${API_URL}/attachments/${id}/file`;
}

export async function getAttachmentText(id: string): Promise<AttachmentText> {
  const res = await request(`${API_URL}/attachments/${id}/text`, { cache: "no-store" });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to load text"));
  return res.json();
}

// Save the user's reviewed transcription. From then on it counts as confirmed.
export async function confirmAttachmentText(id: string, text: string): Promise<AttachmentText> {
  const res = await request(`${API_URL}/attachments/${id}/text`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to save text"));
  return res.json();
}

/* ---------- voice ---------- */

// Transcribe a recording locally with Whisper. Nothing is stored —
// the recording only becomes a memory when the user saves it.
export async function transcribeAudio(audio: Blob, language?: string): Promise<Transcript> {
  const form = new FormData();
  form.append("file", audio, "recording.webm");
  if (language && language !== "auto") form.append("language", language);

  const res = await request(`${API_URL}/voice/transcribe`, { method: "POST", body: form });
  if (!res.ok) throw new Error(await errorMessage(res, "Transcription failed"));
  return res.json();
}
/* ---------- reconstruct my day ---------- */

export type ReconstructQuestions = {
  day: string;
  questions: { id: string; text: string }[];
  already_recorded: { id: string; title: string; memory_type: string }[];
};

export type ReconstructAnswer = { question_id: string; text: string; unknown: boolean };

export type ReconstructResult = {
  day: string;
  created: Memory[];
  unknown: string[];
  skipped: string[];
};

export async function getReconstructQuestions(day: string): Promise<ReconstructQuestions> {
  const res = await request(`${API_URL}/reconstruct/questions?day=${day}`, { cache: "no-store" });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to load questions"));
  return res.json();
}

export async function submitReconstruct(day: string, answers: ReconstructAnswer[]): Promise<ReconstructResult> {
  const res = await request(`${API_URL}/reconstruct`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ day, answers }),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "Failed to save"));
  return res.json();
}