import { useNavigate, useParams } from 'react-router-dom';
import { Trophy } from 'lucide-react';
import { useDb } from '../../lib/db';
import { bestsFor, exercisesPerformed, sessionSummary, setIsPR, splitState, workoutIndex } from '../../lib/queries';
import { Stat } from '../../components/ui';
import { PageHeader } from '../../components/PageHeader';
import { fmtSet } from '../../components/SetTable';
import { fmtDate, fmtDuration } from '../../utils/dates';
import { fmtVolume } from '../../utils/units';

export function WorkoutSummary() {
  const { sessionId = '' } = useParams();
  const db = useDb();
  const navigate = useNavigate();
  const session = db.tables.workout_sessions[sessionId];
  const idx = workoutIndex(db.tables);
  if (!session) return null;
  const sum = sessionSummary(idx, session.id);
  const unit = db.profile.weight_unit;
  const split = splitState(db);

  const prs: { name: string; text: string }[] = [];
  for (const we of idx.weBySession.get(session.id) ?? []) {
    const ex = db.tables.exercises[we.exercise_id];
    const exUnit = ex?.weight_unit ?? unit;
    const prior = bestsFor(idx, we.exercise_id, session.id);
    const hasHistory = (idx.historyByExercise.get(we.exercise_id) ?? []).some((h) => h.session.id !== session.id && h.session.started_at < session.started_at);
    const best = (idx.setsByWe.get(we.id) ?? []).filter((s) => setIsPR(s, we.exercise_type_snapshot, prior, hasHistory));
    if (best.length) prs.push({ name: we.exercise_name_snapshot, text: fmtSet(best[best.length - 1], we.exercise_type_snapshot, exUnit) });
  }

  return (
    <div className="screen">
      <div className="screen__scroll">
    <div className="page page--no-nav summary">
      <PageHeader title={`${session.workout_name_snapshot} done`} subtitle={fmtDate(session.started_at, { weekday: 'long', month: 'long', day: 'numeric' })} />

      <div className="stat-grid">
        <Stat label="Duration" value={fmtDuration(session.duration_seconds)} />
        <Stat label="Exercises" value={exercisesPerformed(idx, session.id)} />
        <Stat label="Sets completed" value={sum.setsCompleted} />
        <Stat label="Volume" value={sum.volumeKg ? fmtVolume(sum.volumeKg, unit) : '–'} />
      </div>

      {split.nextDay && <p className="summary__next">Next in your split: {split.nextDay.name}{split.next!.restsBefore > 1 ? `, after ${split.next!.restsBefore} rest days` : split.next!.restsBefore ? ', after a rest day' : ''}.</p>}

      {prs.length > 0 && (
        <section className="section">
          <div className="section-head">
            <h2 className="section-title">New records</h2>
          </div>
          <div className="list">
            {prs.map((p) => (
              <div className="list-row" key={p.name}>
                <Trophy size={18} className="accent" />
                <div className="list-row__main">
                  <div className="list-row__title">{p.name}</div>
                </div>
                <span className="num strong">{p.text}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="stack" style={{ marginTop: 28 }}>
        <button className="btn btn--primary btn--lg btn--block" onClick={() => navigate('/', { replace: true })}>
          Done
        </button>
        <button className="btn btn--block" onClick={() => navigate(`/history/${session.id}`, { replace: true })}>
          Review workout
        </button>
      </div>
    </div>
      </div>
    </div>
  );
}
