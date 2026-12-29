import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Archive, Check, ChevronDown, ChevronRight, Copy, Ellipsis, Library, ListMinus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useDb } from '../../lib/db';
import { activeRoutine, dayExercises, isDayUsed, listRoutines, routineDays, splitState } from '../../lib/queries';
import {
  applySplit,
  archiveDay,
  createDay,
  createRoutine,
  deleteDay,
  duplicateDay,
  renameRoutine,
  restoreDay,
  setActiveRoutine,
  editSplit,
  restoreRotation,
} from '../../lib/actions';
import { matchTemplate, REST, slotLetter, SPLIT_TEMPLATES, type Slot, type SplitTemplate } from '../../lib/rotation';
import { ActionSheet, EmptyState, Field, Sheet, showToast } from '../../components/ui';
import { PageHeader } from '../../components/PageHeader';
import { HoldButton } from '../../components/HoldButton';
import { SortableList } from '../../components/SortableList';
import { dayMeta } from '../../utils/text';

interface SlotItem {
  id: string;
  slot: Slot;
  index: number;
}

export function RoutineScreen() {
  const db = useDb();
  const navigate = useNavigate();
  const location = useLocation();
  const routine = activeRoutine(db);
  const days = routineDays(db.tables, routine?.id);
  const archived = routineDays(db.tables, routine?.id, true);
  const split = splitState(db);
  const { slots } = split;
  const outside = days.filter((d) => !slots.includes(d.id));
  const [menu, setMenu] = useState<SlotItem | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(!!(location.state as { chooseSplit?: boolean } | null)?.chooseSplit);
  const [routineOpen, setRoutineOpen] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  // Repeated days need distinct, stable keys: "<day>#0", "<day>#1", …
  const seen = new Map<string, number>();
  const items: SlotItem[] = slots.map((slot, index) => {
    const n = seen.get(slot) ?? 0;
    seen.set(slot, n + 1);
    return { id: `${slot}#${n}`, slot, index };
  });

  const append = (slot: Slot) => editSplit((all) => [...all, { slot, from: null }]);
  const removeSlot = (index: number) => {
    if (!routine) return;
    const before = routine.rotation ?? null;
    editSplit((all) => all.filter((_, i) => i !== index));
    showToast('Removed from your split', { label: 'Undo', onClick: () => restoreRotation(routine.id, before) });
  };
  const day = (id: string) => db.tables.routine_days[id];
  const daySub = (id: string) => dayMeta(dayExercises(db.tables, id).length, day(id)?.description);
  const menuDay = menu && menu.slot !== REST ? day(menu.slot) : null;

  return (
    <div className="page">
      <PageHeader
        title={
          <button className="routine-title" onClick={() => setRoutineOpen(true)} aria-label={`${routine?.name ?? 'Routine'}, switch or rename`}>
            <span>{routine?.name ?? 'Routine'}</span>
            <ChevronDown size={20} className="faint" aria-hidden />
          </button>
        }
        subtitle={slots.length ? 'Trained top to bottom, then from the top again.' : undefined}
      >
        <Link to="/routine/exercises" className="tool-btn">
          <Library size={20} aria-hidden />
          Exercises
        </Link>
      </PageHeader>

      {slots.length === 0 ? (
        <EmptyState title={days.length ? 'Your split is empty' : 'No split yet'}>
          <p style={{ marginBottom: 16 }}>Start from a ready-made split and change it any way you like, or add training days one by one.</p>
          <button className="btn btn--primary btn--lg btn--block" onClick={() => setChooserOpen(true)}>
            Choose a split
          </button>
        </EmptyState>
      ) : (
        <SortableList
          items={items}
          label={(it) => (it.slot === REST ? 'Rest day' : day(it.slot).name)}
          onReorder={(next) => editSplit(() => next.map((x) => ({ slot: x.slot, from: x.index })))}
          renderItem={(it, handle) =>
            it.slot === REST ? (
              <div className="slot-row slot-row--rest">
                {handle}
                <div className="slot-row__main">Rest day</div>
                <button className="icon-btn" aria-label="Remove this rest day" onClick={() => removeSlot(it.index)}>
                  <X size={18} />
                </button>
              </div>
            ) : (
              <div className="slot-row">
                {handle}
                <button className="slot-row__main" onClick={() => navigate(`/routine/day/${it.slot}`)}>
                  <span className="slot-row__name">
                    {day(it.slot).name}
                    {split.next?.index === it.index && <span className="next-tag">Next</span>}
                  </span>
                  <span className="slot-row__sub">{daySub(it.slot)}</span>
                </button>
                <button className="icon-btn" aria-label={`More for ${day(it.slot).name}`} onClick={() => setMenu(it)}>
                  <Ellipsis size={20} />
                </button>
              </div>
            )
          }
        />
      )}

      <div className="btn-row">
        <button className="btn" onClick={() => setAddOpen(true)}>
          <Plus size={18} aria-hidden /> Training day
        </button>
        {slots.length > 0 && (
          <button className="btn" onClick={() => append(REST)}>
            <Plus size={18} aria-hidden /> Rest day
          </button>
        )}
      </div>
      {slots.length > 0 && (
        <button className="btn btn--ghost btn--block" onClick={() => setChooserOpen(true)}>
          Change to a ready-made split
        </button>
      )}

      {outside.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Not in your split</h2>
          </div>
          <div className="list">
            {outside.map((d) => (
              <div key={d.id} className="list-row">
                <button className="list-row__main" onClick={() => navigate(`/routine/day/${d.id}`)}>
                  <div className="list-row__title">{d.name}</div>
                  <div className="list-row__sub">{daySub(d.id)}</div>
                </button>
                <button className="btn btn--sm" onClick={() => append(d.id)} aria-label={`Add ${d.name} to your split`}>
                  Add
                </button>
                <button className="icon-btn" aria-label={`More for ${d.name}`} onClick={() => setMenu({ id: d.id, slot: d.id, index: -1 })}>
                  <Ellipsis size={20} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {archived.length > 0 && (
        <section className="section">
          <button className="section-head section-head--btn" aria-expanded={showArchived} onClick={() => setShowArchived((v) => !v)}>
            <span className="section-title">Archived ({archived.length})</span>
            <ChevronDown size={18} className="faint" aria-hidden style={{ transform: showArchived ? 'rotate(180deg)' : undefined }} />
          </button>
          {showArchived && (
            <div className="list">
              {archived.map((d) => (
                <div key={d.id} className="list-row">
                  <div className="list-row__main">
                    <div className="list-row__title muted">{d.name}</div>
                    <div className="list-row__sub">{daySub(d.id)}</div>
                  </div>
                  <button className="btn btn--sm" onClick={() => restoreDay(d.id)}>
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <ActionSheet
        open={!!menu}
        onClose={() => setMenu(null)}
        title={menuDay?.name}
        actions={
          menu && menuDay
            ? [
                { label: 'Edit day', icon: <Pencil size={20} />, onClick: () => navigate(`/routine/day/${menuDay.id}`) },
                { label: 'Copy as a new day', icon: <Copy size={20} />, onClick: () => void duplicateDay(menuDay.id) },
                { label: 'Remove from split', icon: <ListMinus size={20} />, hidden: menu.index < 0, onClick: () => removeSlot(menu.index) },
                {
                  label: 'Archive day',
                  icon: <Archive size={20} />,
                  onClick: () => {
                    archiveDay(menuDay.id);
                    showToast(`${menuDay.name} archived`, { label: 'Undo', onClick: () => restoreDay(menuDay.id) });
                  },
                },
                {
                  label: 'Delete day',
                  icon: <Trash2 size={20} />,
                  danger: true,
                  hidden: isDayUsed(db.tables, menuDay.id),
                  onClick: () => setDeleting(menuDay.id),
                },
              ]
            : []
        }
      />

      <Sheet open={!!deleting} onClose={() => setDeleting(null)} title={`Delete ${deleting ? day(deleting)?.name : 'day'}?`}>
        <p className="muted" style={{ marginBottom: 16 }}>
          The day and its list of exercises are removed for good. The exercises stay in your library.
        </p>
        <div className="stack">
          <HoldButton
            className="btn--lg btn--block"
            onConfirm={() => {
              if (deleting && deleteDay(deleting)) showToast('Day deleted');
              setDeleting(null);
            }}
          >
            Hold to delete day
          </HoldButton>
          <button className="btn btn--block" onClick={() => setDeleting(null)}>
            Keep day
          </button>
        </div>
      </Sheet>

      <AddDaySheet open={addOpen} onClose={() => setAddOpen(false)} onRepeat={append} />
      <SplitChooser open={chooserOpen} onClose={() => setChooserOpen(false)} />
      <RoutineSheet open={routineOpen} onClose={() => setRoutineOpen(false)} />
    </div>
  );
}

/* ----------------------------- Ready-made splits ----------------------------- */

function SplitChooser({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const [picked, setPicked] = useState<SplitTemplate | null>(null);
  const days = routineDays(db.tables, activeRoutine(db)?.id);
  const close = () => {
    setPicked(null);
    onClose();
  };
  const ids = picked ? matchTemplate(picked, days) : {};
  const created = picked ? picked.days.filter((d) => !ids[d.key]).map((d) => d.name) : [];

  return (
    <Sheet
      open={open}
      onClose={close}
      title={picked ? picked.name : 'Choose a split'}
      actions={
        picked && (
          <>
            <button className="btn btn--lg" onClick={() => setPicked(null)}>
              Back
            </button>
            <button
              className="btn btn--primary btn--lg"
              onClick={() => {
                const undo = applySplit(picked);
                showToast(`${picked.name} is your split now`, { label: 'Undo', onClick: undo });
                close();
              }}
            >
              Use this split
            </button>
          </>
        )
      }
    >
      {picked ? (
        <>
          <ol className="plan-list">
            {picked.slots.map((k, i) => {
              if (k === REST) return <li key={i} className="muted">Rest day</li>;
              const id = ids[k];
              return <li key={i}>{id ? db.tables.routine_days[id].name : picked.days.find((d) => d.key === k)!.name}</li>;
            })}
          </ol>
          <p className="hint">
            {created.length === 0
              ? 'Uses the training days you already have, with their exercises.'
              : created.length === picked.days.length
                ? 'These days are created empty. Add your exercises to each one afterwards.'
                : `Uses your existing days. New and empty: ${created.join(', ')}.`}
            {days.length > 0 && ' Other days stay on this page, outside the split.'}
          </p>
        </>
      ) : (
        <div className="list">
          {SPLIT_TEMPLATES.map((s) => (
            <button key={s.id} className="list-row" onClick={() => setPicked(s)}>
              <div className="list-row__main">
                <div className="list-row__title">{s.name}</div>
                <div className="list-row__sub">{s.detail}</div>
              </div>
              <span className="split-code" aria-hidden>
                {s.slots.map((k, i) => (
                  <span key={i} className={k === REST ? 'faint' : undefined}>
                    {k === REST ? 'R' : slotLetter(s.days.find((d) => d.key === k)!.name)}
                  </span>
                ))}
              </span>
              <ChevronRight size={16} className="faint" aria-hidden />
            </button>
          ))}
        </div>
      )}
    </Sheet>
  );
}

/* ------------------------------ Add training day ------------------------------ */

function AddDaySheet({ open, onClose, onRepeat }: { open: boolean; onClose: () => void; onRepeat: (dayId: string) => void }) {
  const db = useDb();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [focus, setFocus] = useState('');
  const days = routineDays(db.tables, activeRoutine(db)?.id);
  const close = () => {
    setName('');
    setFocus('');
    onClose();
  };
  return (
    <Sheet open={open} onClose={close} title="Add a training day">
      <form
        className="stack form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          const d = createDay(name, focus.trim() || null);
          close();
          navigate(`/routine/day/${d.id}`);
        }}
      >
        <Field label="New day">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Push, Upper Body, Arms" />
        </Field>
        <Field label="Focus (optional)">
          <input className="input" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="Chest, shoulders, triceps" />
        </Field>
        <button className="btn btn--primary btn--lg btn--block" disabled={!name.trim()}>
          Create training day
        </button>
      </form>
      {days.length > 0 && (
        <section className="section">
          <h3 className="section-title">Or repeat one you have</h3>
          <div className="list">
            {days.map((d) => (
              <button
                key={d.id}
                className="list-row"
                onClick={() => {
                  onRepeat(d.id);
                  close();
                }}
              >
                <span className="list-row__main">{d.name}</span>
                <Plus size={18} className="muted" aria-hidden />
              </button>
            ))}
          </div>
        </section>
      )}
    </Sheet>
  );
}

function RoutineSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const db = useDb();
  const current = activeRoutine(db);
  const routines = listRoutines(db.tables);
  const [newName, setNewName] = useState('');
  return (
    <Sheet open={open} onClose={onClose} title="Routines">
      <div className="stack form">
        {current && (
          <Field label="Name">
            <input className="input" value={current.name} onChange={(e) => renameRoutine(current.id, e.target.value)} />
          </Field>
        )}
        {routines.length > 1 && (
          <div className="list">
            {routines.map((r) => (
              <button
                key={r.id}
                className="list-row"
                aria-pressed={r.id === current?.id}
                onClick={() => {
                  setActiveRoutine(r.id);
                  onClose();
                }}
              >
                <span className="list-row__main">{r.name}</span>
                {r.id === current?.id && <Check size={18} aria-hidden />}
              </button>
            ))}
          </div>
        )}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            createRoutine(newName);
            setNewName('');
            onClose();
          }}
        >
          <input className="input" aria-label="New routine name" placeholder="New routine name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          <button className="btn" disabled={!newName.trim()}>
            Create
          </button>
        </form>
        <p className="hint">Each routine has its own days and split. Your history is kept when you switch.</p>
      </div>
    </Sheet>
  );
}
