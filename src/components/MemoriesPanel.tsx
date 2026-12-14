import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { MemoryNote } from "../types/supriya";

interface MemoriesPanelProps {
  notes: MemoryNote[];
  onAddNote: (note: Omit<MemoryNote, "id" | "createdAt">) => void;
  onDeleteNote: (id: string) => void;
}

export function MemoriesPanel({
  notes,
  onAddNote,
  onDeleteNote,
}: MemoriesPanelProps) {
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [category, setCategory] = useState<"reminder" | "moment" | "preference">(
    "reminder"
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddNote({
      title: title.trim(),
      detail: detail.trim() || title.trim(),
      category,
    });
    setTitle("");
    setDetail("");
  };

  return (
    <div className="flex flex-col h-full">
      <form
        onSubmit={handleSubmit}
        className="p-4 border-b border-slate-800/80 space-y-2.5"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Add a reminder or preference..."
            className="flex-1 min-w-0 bg-[#06090F] border border-slate-800 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/70"
          />
          <select
            value={category}
            onChange={(e) =>
              setCategory(
                e.target.value as "reminder" | "moment" | "preference"
              )
            }
            aria-label="Memory category"
            className="bg-[#06090F] border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-cyan-500/70"
          >
            <option value="reminder">Reminder</option>
            <option value="moment">Moment</option>
            <option value="preference">Preference</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="Optional detail for Supriya to remember"
            className="flex-1 min-w-0 bg-[#06090F] border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/70"
          />
          <button
            type="submit"
            disabled={!title.trim()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Save
          </button>
        </div>
      </form>

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {notes.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm font-medium text-slate-300">
              No saved memories yet
            </p>
            <p className="mt-1.5 text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
              Ask Supriya during a call to remember something important, or save
              a note here so she carries it into your next session.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {notes.map((note) => {
              const formattedDate = new Date(note.createdAt).toLocaleDateString(
                undefined,
                {
                  month: "short",
                  day: "numeric",
                }
              );
              return (
                <div
                  key={note.id}
                  className="py-3.5 flex items-start justify-between gap-3 group"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span className="capitalize text-cyan-400/90">
                        {note.category}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {formattedDate}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-100">
                      {note.title}
                    </p>
                    {note.detail && note.detail !== note.title && (
                      <p className="mt-0.5 text-xs text-slate-400 leading-relaxed">
                        {note.detail}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteNote(note.id)}
                    aria-label={`Delete ${note.title}`}
                    className="p-1.5 rounded-md text-slate-500 hover:text-rose-400 hover:bg-slate-800/60 transition-colors shrink-0 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
