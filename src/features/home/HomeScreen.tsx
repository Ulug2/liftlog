import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Settings } from 'lucide-react';
import { useDb } from '../../lib/db';
import { syncConfigured } from '../../lib/supabase';
import { activeRoutine, dayExercises, routineDays, splitState, weekDays, workoutIndex, workoutsThisWeek, type SplitState } from '../../lib/queries';
import { clearDayLog, logRestDay, skipReasonLabel } from '../../lib/actions';
import { fmtDate, fmtShortDay, greetSir, localDateKey, WEEKDAY_LETTER } from '../../utils/dates';
import { dayMeta, meta } from '../../utils/text';
import { shortName } from '../../lib/rotation';
import { Sheet } from '../../components/ui';
import { PageHeader } from '../../components/PageHeader';
import { SplitStrip } from '../../components/SplitStrip';
import { targetLabel } from '../routines/targetLabel';
import { useStartWorkout } from '../workout/useStartWorkout';
import { SkipSheet } from './SkipSheet';
import { SyncBadge } from '../settings/SyncBadge';

/** Why this workout is up: "You did Legs yesterday." */
function lastLine(split: SplitState): string {
  if (!split.last || split.daysSince == null) return 'First workout of your split.';
  const name = shortName(split.last.workout_name_snapshot);
  if (split.daysSince === 0) return `You did ${name} today.`;
  if (split.daysSince === 1) return `You did ${name} yesterday.`;
  return `Your last workout was ${name}, ${split.daysSince} days ago.`;
}

export function HomeScreen() {
  const db = useDb();
  const navigate = useNavigate();
  const { start, sheet } = useStartWorkout();
  const [skipOpen, setSkipOpen] = useState(false);
  const [previewId, setPreviewId] = useState<string | null>(null);

  const idx = workoutIndex(db.tables);
  const days = routineDays(db.tables, activeRoutine(db)?.id);
  const today = new Date();
  const todayKey = localDateKey(today);
  const split = splitState(db, today);
  const { nextDay } = split;
  const log = idx.logsByDate.get(todayKey);
  const active = idx.active;
  const count = (dayId: string) => dayExercises(db.tables, dayId).length;
  const preview = previewId ? db.tables.routine_days[previewId] : null;

  return (
    <div className="page">
      <PageHeader title={greetSir(today)} subtitle={fmtDate(today, { weekday: 'long', month: 'long', day: 'numeric' })}>
        <SyncBadge />
        <Link to="/settings" className="tool-btn">
          <Settings size={20} aria-hidden />
          Settings
        </Link>
      </PageHeader>

      <section className="hero">
        {active ? (
          <>
            <h2 className="hero__title">{active.workout_name_snapshot}</h2>
            <p className="hero__why">{active.paused_at ? 'This workout is paused.' : 'This workout is still running.'}</p>
            <button className="btn btn--primary btn--lg btn--block" onClick={() => navigate('/workout')}>
              Resume {shortName(active.workout_name_snapshot)}
            </button>
          </>
        ) : nextDay ? (
          <>
            <h2 className="hero__title">{nextDay.name}</h2>
            <p className="hero__why">
              {lastLine(split)}{' '}
              {split.restToday ? `Today is a rest day in your split, and ${shortName(nextDay.name)} comes after it.` : `${shortName(nextDay.name)} is next.`}
            </p>
            <p className="hero__meta">{dayMeta(count(nextDay.id), nextDay.description)}</p>
            <button className="btn btn--primary btn--lg btn--block" onClick={() => start(nextDay.id)}>
              Start {shortName(nextDay.name)}
            </button>
            <div className="hero__links">
              {log ? (
                <>
                  <span className="muted">{log.status === 'rest' ? 'Rest day logged' : `Skipped today: ${skipReasonLabel(log.skip_reason)}`}</span>
                  <button className="text-btn" onClick={() => clearDayLog(log.id)}>
                    Undo
                  </button>
                </>
              ) : (
                <>
                  <button className="text-btn" onClick={() => logRestDay(todayKey)}>
                    Log rest day
                  </button>
                  <button className="text-btn" onClick={() => setSkipOpen(true)}>
                    Skip today
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <h2 className="hero__title">Set up your split</h2>
            <p className="hero__why">Pick a ready-made split or build your own. After every workout, the next one shows up here.</p>
            <button className="btn btn--primary btn--lg btn--block" onClick={() => navigate('/routine', { state: { chooseSplit: true } })}>
              Choose a split
            </button>
            {!syncConfigured && days.length === 0 && (
              <div className="hero__links">
                <button className="text-btn" onClick={() => navigate('/settings#sample')}>
                  Explore with sample data
                </button>
              </div>
            )}
          </>
        )}
        {split.slots.length > 0 && <SplitStrip split={split} onPick={setPreviewId} />}
      </section>

      {days.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">
              <span className="num">{workoutsThisWeek(idx)}</span> {workoutsThisWeek(idx) === 1 ? 'workout' : 'workouts'} this week
            </h2>
            <span className="faint num">{idx.completed.length} in total</span>
          </div>
          <div className="week-dots">
            {weekDays(idx).map((d) => (
              <div key={d.key} className={`week-dot week-dot--${d.status}${d.key === todayKey ? ' is-today' : ''}`} role="img" aria-label={`${fmtDate(d.date, { weekday: 'long' })}: ${d.status === 'none' ? 'nothing logged' : d.status}`}>
                <span className="week-dot__mark" />
                <span className="week-dot__label">{WEEKDAY_LETTER[d.date.getDay()]}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {days.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">Train something else</h2>
          </div>
          <div className="list">
            {days.map((d) => {
              const last = idx.lastByDay.get(d.id);
              return (
                <button key={d.id} className="list-row" onClick={() => setPreviewId(d.id)}>
                  <div className="list-row__main">
                    <div className="list-row__title">{d.name}</div>
                    <div className="list-row__sub">{dayMeta(count(d.id), d.description)}</div>
                  </div>
                  <span className="list-row__trail">
                    {last ? fmtShortDay(last.started_at) : 'Not done yet'}
                    <ChevronRight size={16} aria-hidden />
                  </span>
                </button>
              );
            })}
            <button className="list-row" onClick={() => start(null)}>
              <div className="list-row__main">
                <div className="list-row__title">Empty workout</div>
                <div className="list-row__sub">Add exercises as you go</div>
              </div>
              <ChevronRight size={16} className="faint" aria-hidden />
            </button>
          </div>
        </section>
      )}

      <SkipSheet open={skipOpen} onClose={() => setSkipOpen(false)} dateKey={todayKey} day={nextDay} />

      <Sheet
        open={!!preview}
        onClose={() => setPreviewId(null)}
        title={preview?.name}
        actions={
          preview && (
            <button
              className="btn btn--primary btn--lg"
              onClick={() => {
                setPreviewId(null);
                start(preview.id);
              }}
            >
              Start {shortName(preview.name)}
            </button>
          )
        }
      >
        {preview && (
          <div className="list">
            {dayExercises(db.tables, preview.id).map(({ re, exercise }) => (
              <div key={re.id} className="list-row">
                <div className="list-row__main">
                  <div className="list-row__title">{exercise.name}</div>
                  <div className="list-row__sub">{meta(exercise.equipment, targetLabel(re))}</div>
                </div>
              </div>
            ))}
            {count(preview.id) === 0 && <div className="list-row muted">No exercises yet. You can add them during the workout.</div>}
          </div>
        )}
      </Sheet>
      {sheet}
    </div>
  );
}
