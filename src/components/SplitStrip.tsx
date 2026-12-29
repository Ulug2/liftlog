import { useEffect, useRef } from 'react';
import { useDb } from '../lib/db';
import type { SplitState } from '../lib/queries';
import { REST, shortName, slotLetter } from '../lib/rotation';

/** The whole split at a glance: what's done this round, what's next, where the rest days are. */
export function SplitStrip({ split, onPick }: { split: SplitState; onPick: (dayId: string) => void }) {
  const { tables } = useDb();
  const next = split.next?.index ?? -1;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    // Long splits scroll sideways; bring the next workout into view
    const el = list.current;
    const li = el?.children[next] as HTMLElement | undefined;
    if (el && li) el.scrollLeft = li.offsetLeft - el.offsetLeft - el.clientWidth / 2 + li.clientWidth / 2;
  }, [next]);
  const midRound = next > split.position; // otherwise the next workout starts a new round
  return (
    <ol className="split-strip" ref={list} aria-label="Your split">
      {split.slots.map((slot, i) => {
        if (slot === REST) {
          return (
            <li key={i} className="split-slot is-rest">
              <span className="split-slot__box">R</span>
              <span className="split-slot__name">Rest</span>
            </li>
          );
        }
        const name = shortName(tables.routine_days[slot]?.name ?? '');
        const done = midRound && split.done.includes(i);
        return (
          <li key={i}>
            <button
              className={`split-slot${i === next ? ' is-next' : ''}${done ? ' is-done' : ''}`}
              aria-current={i === next ? 'step' : undefined}
              aria-label={`${tables.routine_days[slot]?.name}${i === next ? ', next' : done ? ', done this round' : ''}`}
              onClick={() => onPick(slot)}
            >
              <span className="split-slot__box">{slotLetter(name)}</span>
              <span className="split-slot__name">{name.split(' ')[0]}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
