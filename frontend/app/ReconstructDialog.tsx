"use client";

import { useEffect, useState } from "react";
import {
  getReconstructQuestions,
  submitReconstruct,
  type Memory,
  type ReconstructQuestions,
  type ReconstructResult,
} from "@/lib/api";

type Props = {
  onClose: () => void;
  onSaved: (created: Memory[]) => void;
};

function localISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export default function ReconstructDialog({ onClose, onSaved }: Props) {
  const today = localISO(new Date());
  const [day, setDay] = useState(today);
  const [data, setData] = useState<ReconstructQuestions | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [unknown, setUnknown] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<ReconstructResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    getReconstructQuestions(day)
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load"));
  }, [day]);

  async function handleSave() {
    if (!data) return;
    setSaving(true);
    setError(null);
    try {
      const answers = data.questions.map((q) => ({
        question_id: q.id,
        text: texts[q.id] ?? "",
        unknown: !!unknown[q.id],
      }));
      const r = await submitReconstruct(day, answers);
      setResult(r);
      onSaved(r.created);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="animate-fade-up flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#0b0f1c] shadow-2xl">
        {/* header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/5 p-5">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-wider text-indigo-300/70">Reconstruct my day</p>
            <h3 className="font-display mt-1 text-2xl text-white">What happened today?</h3>
            <p className="mt-1 text-xs text-slate-500">
              Answer what you remember. Tick &ldquo;I don&apos;t remember&rdquo; for the rest — nothing is invented.
            </p>
          </div>
          <input
            type="date"
            value={day}
            max={today}
            onChange={(e) => setDay(e.target.value)}
            disabled={!!result}
            className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-xs text-slate-300 outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {result ? (
            <div className="space-y-4">
              <p className="text-sm text-emerald-300">
                ✓ Saved {result.created.length} {result.created.length === 1 ? "memory" : "memories"} for {result.day}.
              </p>
              {result.created.map((m) => (
                <div key={m.id} className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs">
                  <span className="text-slate-500">{m.memory_type}</span>
                  {m.confidence === "uncertain" && <span className="ml-2 text-amber-300">? unconfirmed</span>}
                  <p className="mt-0.5 text-slate-200">{m.title}</p>
                </div>
              ))}
              {result.unknown.length > 0 && (
                <div className="rounded-lg border border-amber-400/15 bg-amber-500/[0.05] px-3 py-2 text-xs text-amber-200/90">
                  <p className="font-medium">Left as unknown:</p>
                  <ul className="mt-1 list-inside list-disc">
                    {result.unknown.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : !data ? (
            <p className="text-xs text-slate-500">Loading…</p>
          ) : (
            <div className="space-y-5">
              {data.already_recorded.length > 0 && (
                <div className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs text-slate-400">
                  <p className="mb-1 font-medium text-slate-300">Already recorded that day:</p>
                  {data.already_recorded.map((m) => (
                    <p key={m.id}>• {m.title}</p>
                  ))}
                </div>
              )}

              {data.questions.map((q) => (
                <div key={q.id}>
                  <p className="mb-1.5 text-sm text-slate-200">{q.text}</p>
                  <textarea
                    rows={2}
                    value={texts[q.id] ?? ""}
                    disabled={!!unknown[q.id]}
                    onChange={(e) => setTexts({ ...texts, [q.id]: e.target.value })}
                    placeholder={unknown[q.id] ? "Marked as unknown" : "Type what you remember…"}
                    className="w-full resize-none rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-indigo-400/50 disabled:opacity-40"
                  />
                  <label className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                    <input
                      type="checkbox"
                      checked={!!unknown[q.id]}
                      onChange={(e) => setUnknown({ ...unknown, [q.id]: e.target.checked })}
                    />
                    I don&apos;t remember
                  </label>
                </div>
              ))}
            </div>
          )}

          {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}
        </div>

        {/* footer */}
        <div className="flex justify-end gap-2 border-t border-white/5 p-4">
          <button
            onClick={onClose}
            className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-400 transition hover:text-slate-200"
          >
            {result ? "Close" : "Cancel"}
          </button>
          {!result && (
            <button
              onClick={handleSave}
              disabled={saving || !data}
              className="bg-brand rounded-xl px-4 py-2 text-xs font-medium text-white shadow-lg shadow-indigo-500/20 transition hover:brightness-110 disabled:opacity-40"
            >
              {saving ? "Saving…" : "Save my day"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}