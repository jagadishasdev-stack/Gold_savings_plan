import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { cn } from '@/utils/cn';

/**
 * Minimal drag-and-drop list (HTML5 DnD) with up/down buttons as the keyboard
 * and touch-friendly alternative.
 */
export function SortableList<T>({ items, getKey, onChange, render, disabled }: { items: T[]; getKey: (t: T) => string; onChange: (next: T[]) => void; render: (t: T, index: number) => React.ReactNode; disabled?: boolean }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length || from === to) return;
    const next = [...items];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    onChange(next);
  };
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
      {items.map((t, i) => (
        <li
          key={getKey(t)}
          draggable={!disabled}
          onDragStart={() => setDrag(i)}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(i);
          }}
          onDragEnd={() => {
            setDrag(null);
            setOver(null);
          }}
          onDrop={() => {
            if (drag !== null) move(drag, i);
            setDrag(null);
            setOver(null);
          }}
          className={cn('flex items-center gap-3 px-3 py-3 sm:px-4', drag === i && 'opacity-40', over === i && drag !== null && drag !== i && 'bg-brand-soft/40')}
        >
          {!disabled && <GripVertical className="size-4 shrink-0 cursor-grab text-muted" aria-hidden />}
          <div className="min-w-0 flex-1">{render(t, i)}</div>
          {!disabled && (
            <div className="flex shrink-0 flex-col">
              <button type="button" className="rounded p-0.5 text-muted hover:text-ink disabled:opacity-30" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label="Move up">
                <ArrowUp className="size-3.5" />
              </button>
              <button type="button" className="rounded p-0.5 text-muted hover:text-ink disabled:opacity-30" onClick={() => move(i, i + 1)} disabled={i === items.length - 1} aria-label="Move down">
                <ArrowDown className="size-3.5" />
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
