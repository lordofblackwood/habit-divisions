import { useEffect, useState } from 'react';
import { disablePush, enabled, enablePush, pushOrigin, syncPush } from '../lib/push.js';

export function Reminders({ state, visible }) {
  const [active, setActive] = useState(enabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    const sync = () => {
      if (document.hidden) return;
      syncPush(state).then(() => { if (!disposed) setMessage(''); })
        .catch(err => { if (!disposed) setMessage('Schedule update pending. ' + err.message); });
    };
    sync();
    const interval = setInterval(sync, 60000);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      disposed = true;
      clearInterval(interval);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [state, active]);
  if (!visible) return null;
  const supported = 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator;
  async function toggle() {
    setBusy(true);
    try {
      if (enabled()) await disablePush();
      else { await enablePush(); await syncPush(state); }
      setMessage('');
    } catch (err) { setMessage(err.message); }
    finally { setActive(enabled()); setBusy(false); }
  }
  return <section className="panel backup-panel"><h2>Habit reminders</h2>
    <p>Get a nudge 15 minutes before each habit’s usual check-in window. Habits starts learning from three same-day check-ins and skips completed goals.</p>
    {supported && pushOrigin ? <button className="button" disabled={busy} onClick={toggle}>{busy ? 'Updating…' : active ? 'Turn off reminders' : 'Enable reminders'}</button> :
      <p className="small-note">{!pushOrigin ? 'Reminder delivery is awaiting service setup.' : 'On iPhone, add Habits to your Home Screen, then open it there to enable notifications.'}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
