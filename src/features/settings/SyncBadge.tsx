import { Link } from 'react-router-dom';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useDb } from '../../lib/db';

/** Subtle indicator, only visible when there's something worth knowing. */
export function SyncBadge() {
  const { sync, pending } = useDb();
  if (sync.status === 'local' || sync.status === 'offline' /* OfflineNotice says it */ || (sync.status === 'idle' && pending === 0)) return null;
  const label =
    sync.status === 'syncing' ? 'Syncing' : sync.status === 'error' ? 'Sync issue' : 'Not synced';
  return (
    <Link to="/settings" className="tool-btn">
      {sync.status === 'syncing' ? (
        <RefreshCw size={20} className="spin" />
      ) : (
        <CloudOff size={20} style={{ color: sync.status === 'error' ? 'var(--danger)' : undefined }} />
      )}
      {label}
    </Link>
  );
}
