"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { Memory } from "@/lib/api";

/* Meeting memory: paste a transcript → review what was found → save.
   Every item is a line copied from the transcript. Nothing is rewritten. */

type Item = { text: string; speaker: string | null };
type ActionItem = Item & { owner: string; due: string | null };
type Extracted = { people: string[]; decisions: Item[]; actions: ActionItem[]; questions: Item[] };

type Props = {
  onClose: () => void;
  onSaved: (memory: Memory) => void;
};

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  if (res.status === 401) {
    window.location.href = "/login";
    throw new Error("Please log in again.");
  }
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data.detail === "string") msg = data.detail;
    } catch {}
    throw new Error(msg);
  }
  return res.json();
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function MeetingDialog({ onClose, onSaved }: Props) {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState(todayISO());
  const [transcript, setTranscript] = useState("");
  const [found, setFound] = useState<Extracted | null>(null);
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Memory | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function handleExtract() {
    setBusy(true);
    setError(null);
    try {
      const result = await post<Extracted>("/meetings/extract", { transcript });
      setFound(result);
      const all: Record<string, boolean> = {};
      result.people.forEach((_, i) => (all[`p${i}`] = true));
      result.decisions.forEach((_, i) => (all[`d${i}`] = true));
      result.actions.forEach((_, i) => (all[`a${i}`] = true));
      result.questions.forEach((_, i) => (all[`q${i}`] = true));
      setKeep(all);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the transcript");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    if (!found) return;
    setBusy(true);
    setError(null);
    try {
      const memory = await post<Memory>("/meetings", {
        title,
        day,
        transcript,
        people: found.people.filter((_, i) => keep[`p${i}`]),
        decisions: found.decisions.filter((_, i) => keep[`d${i}`]).map((d) => d.text),
        actions: found.actions.filter((_, i) => keep[`a${i}`]),
        questions: found.questions.filter((_, i) => keep[`q${i}`]).map((q) => q.text),
      });
      setSaved(memory);
      onSaved(memory);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (k: string) => setKeep((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="animate-fade-up flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0f1c] shadow-2xl">
        {/* header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/5 p-5">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-indigo-300/70">Meeting memory</p>
            <h3 className="font-display mt-1 text-2xl text-white">
              {saved ? "Meeting saved" : found ? "Check what was found" : "Paste a meeting"}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Only lines from the transcript are used. Untick anything that&apos;s wrong.
            </p>
          </div>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-200" title="Close">
            ✕
          </button>
        </div>

        {/* body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {saved ? (
            <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] p-4">
              <p className="text-sm font-medium text-emerald-200">{saved.title}</p>
              <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-300">{saved.content}</p>
              <p className="mt-3 text-[11px] text-slate-500">The full transcript is kept as evidence on this memory.</p>
            </div>
          ) : !found ? (
            <>
              <div className="flex flex-wrap gap-3">
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Meeting name — e.g. Staging deploy sync"
                  className="min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-400/50"
                />
                <input
                  type="date"
                  value={day}
                  max={todayISO()}
                  onChange={(e) => setDay(e.target.value)}
                  className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-100 outline-none focus:border-indigo-400/50"
                />
              </div>
              <textarea
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                rows={14}
                placeholder={"Paste the transcript. Lines like “Ravi: we decided to…” work best.\n\nRavi: The ArgoCD sync keeps failing.\nSai: I'll fix values.yaml by tomorrow.\nPriya: We agreed to pin the chart to 1.4.2."}
                className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.03] p-3 font-mono text-[13px] leading-relaxed text-slate-100 outline-none focus:border-indigo-400/50"
              />
            </>
          ) : (
            <>
              <Section title="👥 People" empty="No speaker names found." count={found.people.length}>
                {found.people.map((p, i) => (
                  <Check key={p} on={keep[`p${i}`]} onToggle={() => toggle(`p${i}`)}>
                    {p}
                  </Check>
                ))}
              </Section>
              <Section title="✅ Decisions" empty="No decisions found." count={found.decisions.length}>
                {found.decisions.map((d, i) => (
                  <Check key={i} on={keep[`d${i}`]} onToggle={() => toggle(`d${i}`)} who={d.speaker}>
                    {d.text}
                  </Check>
                ))}
              </Section>
              <Section title="📌 Action items" empty="No action items found." count={found.actions.length}>
                {found.actions.map((a, i) => (
                  <Check key={i} on={keep[`a${i}`]} onToggle={() => toggle(`a${i}`)} who={a.speaker}>
                    {a.text}
                    <span className="ml-2 text-[11px] text-slate-500">
                      owner: <span className={a.owner === "not stated" ? "text-amber-300/80" : "text-slate-300"}>{a.owner}</span>
                      {a.due && <> · {a.due}</>}
                    </span>
                  </Check>
                ))}
              </Section>
              <Section title="❓ Open questions" empty="No open questions found." count={found.questions.length}>
                {found.questions.map((q, i) => (
                  <Check key={i} on={keep[`q${i}`]} onToggle={() => toggle(`q${i}`)} who={q.speaker}>
                    {q.text}
                  </Check>
                ))}
              </Section>
            </>
          )}

          {error && <p className="text-xs text-rose-300">{error}</p>}
        </div>

        {/* footer */}
        <div className="flex justify-end gap-2 border-t border-white/5 p-4">
          {saved ? (
            <button onClick={onClose} className="bg-brand rounded-xl px-4 py-2 text-xs font-medium text-white">
              Done
            </button>
          ) : found ? (
            <>
              <button
                onClick={() => setFound(null)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-400 transition hover:text-slate-200"
              >
                ← Edit transcript
              </button>
              <button
                onClick={handleSave}
                disabled={busy}
                className="bg-brand rounded-xl px-4 py-2 text-xs font-medium text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-40"
              >
                {busy ? "Saving…" : "Save meeting"}
              </button>
            </>
          ) : (
            <button
              onClick={handleExtract}
              disabled={busy || !transcript.trim()}
              className="bg-brand rounded-xl px-4 py-2 text-xs font-medium text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-40"
            >
              {busy ? "Reading…" : "Extract"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Section({ title, empty, count, children }: { title: string; empty: string; count: number; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2 text-xs font-semibold text-slate-300">{title}</h4>
      {count === 0 ? (
        <p className="text-[11px] text-slate-600">{empty}</p>
      ) : (
        <div className="space-y-1.5">{children}</div>
      )}
    </section>
  );
}

function Check({
  on,
  onToggle,
  who,
  children,
}: {
  on: boolean;
  onToggle: () => void;
  who?: string | null;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 text-sm transition ${
        on ? "border-white/10 bg-white/[0.03] text-slate-200" : "border-white/5 text-slate-600 line-through"
      }`}
    >
      <input type="checkbox" checked={on} onChange={onToggle} className="mt-1 accent-indigo-500" />
      <span>
        {who && <span className="mr-1.5 text-[11px] text-indigo-300/80">{who}:</span>}
        {children}
      </span>
    </label>
  );
}