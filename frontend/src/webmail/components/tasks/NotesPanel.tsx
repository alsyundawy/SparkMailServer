import React, { useMemo, useState } from "react";
import { Pin, Plus, StickyNote, Trash2 } from "lucide-react";
import { useWebmail } from "../../WebmailContext";

const NOTE_COLORS = ["#2563EB", "#059669", "#D97706", "#DC2626"];

export function NotesPanel() {
  const ctx = useWebmail();
  const { notes } = ctx.state;

  const [noteTitle, setNoteTitle] = useState("");
  const [noteContent, setNoteContent] = useState("");
  const [noteColor, setNoteColor] = useState(NOTE_COLORS[0]);
  const [noteError, setNoteError] = useState("");

  const sortedNotes = useMemo(
    () =>
      [...notes].sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        return (
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
        );
      }),
    [notes],
  );

  const handleCreateNote = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!noteTitle.trim() && !noteContent.trim()) {
      setNoteError("Enter a title or note body.");
      return;
    }
    ctx.addNote({
      title: noteTitle.trim() || "Quick Note",
      content: noteContent.trim(),
      color: noteColor,
      pinned: false,
    });
    setNoteTitle("");
    setNoteContent("");
    setNoteError("");
  };

  return (
    <div className="space-y-5">
      <form
        onSubmit={handleCreateNote}
        noValidate
        className="p-4 sm:p-5 rounded-2xl bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={noteTitle}
            onChange={(e) => {
              setNoteTitle(e.target.value);
              setNoteError("");
            }}
            aria-label="Note title"
            placeholder="Note title..."
            className="flex-1 min-h-[42px] px-3.5 py-2 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
          />
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              {NOTE_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNoteColor(hex)}
                  aria-label={`Select color ${hex}`}
                  className={`w-6 h-6 rounded-md ${
                    noteColor === hex
                      ? "ring-2 ring-offset-2 ring-blue-600"
                      : "opacity-75"
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
            <button
              type="submit"
              className="min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Save</span>
            </button>
          </div>
        </div>
        <textarea
          rows={3}
          value={noteContent}
          onChange={(e) => {
            setNoteContent(e.target.value);
            setNoteError("");
          }}
          aria-label="Note content"
          placeholder="Write meeting notes, port references, or reminders..."
          className="w-full p-3 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl"
        />
        {noteError && (
          <p role="alert" className="text-xs text-red-600">
            {noteError}
          </p>
        )}
      </form>

      {sortedNotes.length === 0 ? (
        <div className="py-12 text-center border border-slate-200 dark:border-slate-800 rounded-2xl">
          <StickyNote className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm text-slate-500">No sticky notes saved yet.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {sortedNotes.map((note) => (
            <article
              key={note.id}
              className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: note.color }}
                    />
                    <h3 className="text-sm font-semibold truncate">
                      {note.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        ctx.updateNote(note.id, { pinned: !note.pinned })
                      }
                      aria-label={note.pinned ? "Unpin note" : "Pin note"}
                      className={`p-1.5 rounded-lg ${
                        note.pinned ? "text-blue-600" : "text-slate-400"
                      }`}
                    >
                      <Pin className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => ctx.deleteNote(note.id)}
                      aria-label={`Delete note ${note.title}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line">
                  {note.content}
                </p>
              </div>
              <p className="text-[11px] font-mono text-slate-400">
                {new Date(note.updatedAt).toLocaleDateString()}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
