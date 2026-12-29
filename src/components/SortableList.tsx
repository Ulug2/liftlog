import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { GripVertical } from 'lucide-react';

const EDGE = 72; // px from the scroll area's edge where auto-scroll starts

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(p).overflowY) && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

/**
 * Drag-to-reorder list using pointer events (works with touch, no library).
 * Only the grip starts a drag, so scrolling and taps still work. Long lists scroll
 * when you drag near an edge. With a keyboard: focus a grip and press Up or Down.
 */
export function SortableList<T extends { id: string }>({
  items,
  label,
  onReorder,
  renderItem,
}: {
  items: T[];
  /** what the item is called, for screen readers */
  label: (item: T) => string;
  onReorder: (items: T[]) => void;
  renderItem: (item: T, handle: ReactNode) => ReactNode;
}) {
  const refs = useRef(new Map<string, HTMLDivElement>());
  const [drag, setDrag] = useState<{ id: string; from: number; to: number; dy: number } | null>(null);
  const geo = useRef<{ startY: number; y: number; rects: DOMRect[]; from: number; to: number; scroller: HTMLElement | null; startScroll: number; maxScroll: number; pointerId: number } | null>(null);
  const raf = useRef(0);
  const focusIndex = useRef<number | null>(null);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  useEffect(() => {
    // Moving a row in the DOM drops focus; put it back on the row's grip
    if (focusIndex.current == null) return;
    const it = items[focusIndex.current];
    focusIndex.current = null;
    if (it) refs.current.get(it.id)?.querySelector<HTMLElement>('.drag-handle')?.focus();
  }, [items]);

  const commit = (from: number, to: number) => {
    if (from === to || to < 0 || to >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next);
  };

  const update = () => {
    const g = geo.current;
    if (!g) return;
    const r = g.rects[g.from];
    const last = g.rects[g.rects.length - 1];
    const raw = g.y - g.startY + ((g.scroller?.scrollTop ?? 0) - g.startScroll);
    const dy = Math.max(g.rects[0].top - r.top - 8, Math.min(last.bottom - r.bottom + 8, raw));
    // Where it lands follows the finger; only the drawn offset is clamped (rows differ in height)
    const center = r.top + r.height / 2 + raw;
    let to = g.from;
    g.rects.forEach((rect, i) => {
      const mid = rect.top + rect.height / 2;
      if (i > g.from && center > mid) to = Math.max(to, i);
      if (i < g.from && center < mid) to = Math.min(to, i);
    });
    g.to = to;
    setDrag((d) => (d && d.dy === dy && d.to === to ? d : d && { ...d, dy, to }));
  };

  const autoScroll = () => {
    const g = geo.current;
    if (!g) return;
    if (g.scroller) {
      const box = g.scroller.getBoundingClientRect();
      const over = g.y > box.bottom - EDGE ? g.y - (box.bottom - EDGE) : g.y < box.top + EDGE ? g.y - (box.top + EDGE) : 0;
      if (over && Math.abs(g.y - g.startY) > 8) {
        // The dragged row can stretch the scroll area, so stop at the end it had before the drag
        g.scroller.scrollTop = Math.max(0, Math.min(g.maxScroll, g.scroller.scrollTop + Math.max(-10, Math.min(10, over / 5))));
        update();
      }
    }
    raf.current = requestAnimationFrame(autoScroll);
  };

  const onDown = (e: ReactPointerEvent<HTMLElement>, index: number) => {
    if (geo.current || e.button > 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const scroller = scrollParent(e.currentTarget);
    geo.current = {
      startY: e.clientY,
      y: e.clientY,
      rects: items.map((it) => refs.current.get(it.id)!.getBoundingClientRect()),
      from: index,
      to: index,
      scroller,
      startScroll: scroller?.scrollTop ?? 0,
      maxScroll: scroller ? scroller.scrollHeight - scroller.clientHeight : 0,
      pointerId: e.pointerId,
    };
    setDrag({ id: items[index].id, from: index, to: index, dy: 0 });
    navigator.vibrate?.(8);
    raf.current = requestAnimationFrame(autoScroll);
  };

  const onMove = (e: ReactPointerEvent<HTMLElement>) => {
    if (geo.current?.pointerId !== e.pointerId) return;
    geo.current.y = e.clientY;
    update();
  };

  const end = (e: ReactPointerEvent<HTMLElement>, save: boolean) => {
    const g = geo.current;
    if (g?.pointerId !== e.pointerId) return;
    cancelAnimationFrame(raf.current);
    geo.current = null;
    setDrag(null);
    if (g && save) commit(g.from, g.to);
  };

  const onKey = (e: KeyboardEvent, i: number) => {
    const to = e.key === 'ArrowUp' ? i - 1 : e.key === 'ArrowDown' ? i + 1 : null;
    if (to == null) return;
    e.preventDefault();
    if (to < 0 || to >= items.length) return;
    focusIndex.current = to;
    commit(i, to);
  };

  const shiftFor = (i: number) => {
    if (!drag || !geo.current) return 0;
    const h = geo.current.rects[drag.from].height;
    if (i === drag.from) return drag.dy;
    if (drag.from < drag.to && i > drag.from && i <= drag.to) return -h;
    if (drag.to < drag.from && i >= drag.to && i < drag.from) return h;
    return 0;
  };

  return (
    <div className={`sortable${drag ? ' is-sorting' : ''}`}>
      {items.map((item, i) => {
        const handle = (
          <button
            type="button"
            className="drag-handle"
            aria-label={`Move ${label(item)}, position ${i + 1} of ${items.length}. Drag, or press the up and down arrow keys.`}
            onPointerDown={(e) => onDown(e, i)}
            onPointerMove={onMove}
            onPointerUp={(e) => end(e, true)}
            onPointerCancel={(e) => end(e, false)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <GripVertical size={20} aria-hidden />
          </button>
        );
        return (
          <div
            key={item.id}
            ref={(el) => {
              if (el) refs.current.set(item.id, el);
              else refs.current.delete(item.id);
            }}
            className={`sortable-item${drag?.id === item.id ? ' dragging' : ''}`}
            style={{ transform: drag ? `translateY(${shiftFor(i)}px)` : undefined }}
          >
            {renderItem(item, handle)}
          </div>
        );
      })}
    </div>
  );
}
