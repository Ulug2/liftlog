import { useState } from 'react';
import { WifiOff } from 'lucide-react';
import { useDb } from '../lib/db';
import { useConnection } from '../lib/online';
import { syncNow } from '../lib/sync';
import { Sheet } from './ui';

/** Thin line shown while there is no internet. The app keeps working, so it never blocks. */
export function OfflineNotice({ workout = false }: { workout?: boolean }) {
  const problem = useConnection();
  const { pending, sync } = useDb();
  const [open, setOpen] = useState(false);
  const [trying, setTrying] = useState(false);
  const title = problem === 'server' ? "Can't reach the server" : 'No internet';
  const text = problem === 'server' ? 'Your phone is connected, but nothing gets through. The wifi may need a login, or the signal is weak.' : 'Wifi and mobile data are off or out of range.';
  return (
    <>
      {problem && (
        <button className="offline-notice" onClick={() => { setTrying(false); setOpen(true); }}>
          <WifiOff size={18} aria-hidden />
          <span role="status">{title}. {workout ? 'Keep logging, it all saves here.' : 'You can keep training.'}</span>
        </button>
      )}
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        title={problem ? title : 'Back online'}
        actions={
          <>
            <button className="btn btn--lg" onClick={() => setOpen(false)}>
              Close
            </button>
            {problem && sync.userId && (
              <button className="btn btn--primary btn--lg" onClick={() => { setTrying(true); void syncNow(); }}>
                Try again
              </button>
            )}
          </>
        }
      >
        {problem ? (
          <div className="stack">
            <p role="status">{trying ? 'Trying again. This can take up to a minute, and you can close this meanwhile.' : text}</p>
            <p>Workouts, sets and your history all work without it.{pending > 0 && sync.userId ? ` ${pending} ${pending === 1 ? 'change is' : 'changes are'} saved on this phone and will sync by themselves.` : ''}</p>
            <p className="muted">One thing doesn't: the rest-over alert can't reach a locked phone. Keep LiftLog open to hear it.</p>
          </div>
        ) : (
          <p>Your changes are syncing.</p>
        )}
      </Sheet>
    </>
  );
}
