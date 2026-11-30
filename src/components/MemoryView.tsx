import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Download, Edit3, Plus, Search, Trash2, Check, X } from 'lucide-react';
import type { MemoryCategory, MemoryRecord } from '../core/types.ts';

interface MemoryViewProps {
  memories: MemoryRecord[];
  automaticMemoryEnabled: boolean;
  dbBackend: string;
  dbHealthy: boolean;
  onToggleAutoMemory: (enabled: boolean) => void;
  onAddMemory: (category: MemoryCategory, content: string) => Promise<void>;
  onUpdateMemory: (id: string, category: MemoryCategory, content: string) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
  onClearAllMemories: () => Promise<void>;
}

const CATEGORIES: Array<{ id: 'all' | MemoryCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'preference', label: 'Preferences' },
  { id: 'interest', label: 'Interests' },
  { id: 'project', label: 'Projects' },
  { id: 'context', label: 'Context' },
  { id: 'adaptive_behavior', label: 'Adaptive' },
];

export const MemoryView: React.FC<MemoryViewProps> = ({
  memories,
  automaticMemoryEnabled,
  dbBackend,
  dbHealthy,
  onToggleAutoMemory,
  onAddMemory,
  onUpdateMemory,
  onDeleteMemory,
  onClearAllMemories,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>('all');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('interest');
  const [newContent, setNewContent] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCategory, setEditCategory] = useState<MemoryCategory>('interest');
  const [editContent, setEditContent] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = memories.filter((m) => {
    const matchCat = categoryFilter === 'all' || m.category === categoryFilter;
    const matchSearch =
      !search.trim() ||
      m.content.toLowerCase().includes(search.trim().toLowerCase());
    return matchCat && matchSearch;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    await onAddMemory(newCategory, newContent.trim());
    setNewContent('');
  };

  const startEdit = (m: MemoryRecord) => {
    setEditingId(m.id);
    setEditCategory(m.category);
    setEditContent(m.content);
  };

  const saveEdit = async (id: string) => {
    if (!editContent.trim()) return;
    await onUpdateMemory(id, editCategory, editContent.trim());
    setEditingId(null);
  };

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-100">
              Adaptive Long-Term Memory
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {dbBackend} · {dbHealthy ? 'Connected' : 'Unavailable'} · {memories.length} stored facts
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="glass-surface pressable inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-2xl px-3.5 py-2 text-xs font-medium text-slate-100">
              <input
                type="checkbox"
                checked={automaticMemoryEnabled}
                onChange={(e) => onToggleAutoMemory(e.target.checked)}
                className="h-4 w-4 accent-cyan-400"
              />
              <span>Automatic Learning</span>
            </label>

            <button
              type="button"
              onClick={() => {
                const blob = new Blob(
                  [JSON.stringify({ exportedAt: new Date().toISOString(), memories }, null, 2)],
                  { type: 'application/json' }
                );
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'arsear-memories.json';
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="pressable glass-surface inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5 text-cyan-300" aria-hidden="true" />
              <span>Export</span>
            </button>

            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                disabled={memories.length === 0}
                className="pressable inline-flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-rose-400/35 bg-rose-500/12 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear All</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void onClearAllMemories();
                    setConfirmClear(false);
                  }}
                  className="pressable min-h-[44px] rounded-2xl bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400 whitespace-nowrap"
                >
                  Confirm Clear
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="pressable glass-surface min-h-[44px] rounded-2xl px-3.5 py-2 text-xs text-slate-300 hover:bg-white/10 whitespace-nowrap"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Add Memory Form */}
        <form
          onSubmit={handleAdd}
          className="mt-5 flex flex-col gap-2.5 border-t border-white/10 pt-5 sm:flex-row sm:items-center"
        >
          <label htmlFor="new-mem-cat" className="sr-only">
            Memory category
          </label>
          <select
            id="new-mem-cat"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            className="glass-input min-h-[44px] rounded-xl px-3 py-2 text-xs text-slate-100"
          >
            <option value="preference">Preference</option>
            <option value="interest">Interest</option>
            <option value="project">Project</option>
            <option value="context">Context</option>
            <option value="adaptive_behavior">Adaptive Behavior</option>
          </select>

          <label htmlFor="new-mem-content" className="sr-only">
            Memory fact
          </label>
          <input
            id="new-mem-content"
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Add a persistent fact (e.g. Prefers concise physics examples)..."
            className="glass-input min-h-[44px] flex-1 rounded-xl px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />

          <button
            type="submit"
            disabled={!newContent.trim()}
            className="pressable inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Save Memory</span>
          </button>
        </form>
      </section>

      {/* Search & Category Filter */}
      <section className="glass-panel rounded-3xl p-5 sm:p-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="glass-surface flex items-center gap-1 overflow-x-auto rounded-2xl p-1">
            {CATEGORIES.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`relative min-h-[40px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active ? 'text-slate-950 font-semibold' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mem-cat-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 35 }}
                      className="absolute inset-0 rounded-xl bg-cyan-400"
                    />
                  )}
                  <span className="relative z-10">{cat.label}</span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="memory-search" className="sr-only">
              Search saved memories
            </label>
            <input
              id="memory-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memories..."
              className="glass-input min-h-[44px] w-full rounded-xl py-2 pl-10 pr-3.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* Memory Rows */}
        <div className="mt-5 space-y-2.5">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No saved memories match this filter yet. Share preferences or interests in conversation and ARSEAR will extract them automatically.
            </p>
          ) : (
            filtered.map((m) => (
              <article
                key={m.id}
                className="glass-surface flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center"
              >
                {editingId === m.id ? (
                  <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                    <select
                      aria-label="Edit memory category"
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                      className="glass-input min-h-[44px] rounded-xl px-3 py-1.5 text-xs text-slate-100"
                    >
                      <option value="preference">Preference</option>
                      <option value="interest">Interest</option>
                      <option value="project">Project</option>
                      <option value="context">Context</option>
                      <option value="adaptive_behavior">Adaptive</option>
                    </select>
                    <input
                      aria-label="Edit memory content"
                      type="text"
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="glass-input min-h-[44px] flex-1 rounded-xl px-3 py-1.5 text-xs text-slate-100"
                    />
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        aria-label="Save memory edit"
                        onClick={() => void saveEdit(m.id)}
                        className="pressable inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-cyan-400 text-slate-950 hover:bg-cyan-300"
                      >
                        <Check className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel memory edit"
                        onClick={() => setEditingId(null)}
                        className="pressable glass-surface inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 hover:bg-white/10"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-100">{m.content}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        <span className="capitalize text-cyan-300">
                          {m.category.replace('_', ' ')}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {new Date(m.updatedAt).toLocaleString()}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        aria-label={`Edit memory: ${m.content}`}
                        onClick={() => startEdit(m)}
                        className="pressable inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 hover:bg-white/10 hover:text-white"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete memory: ${m.content}`}
                        onClick={() => void onDeleteMemory(m.id)}
                        className="pressable inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-300 hover:bg-rose-500/20 hover:text-rose-200"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </>
                )}
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
