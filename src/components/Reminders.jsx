import { useEffect, useState } from 'react';
import { disablePush, enabled, enablePush, pushOrigin, syncPush } from '../lib/push.js';

import { preparePairing, senderRepo } from '../lib/githubPush.js';

export function Reminders({ state, visible }) {
  const [active, setActive] = useState(enabled);
  const [token, setToken] = useState('');
  const [renew, setRenew] = useState(false);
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
      if (enabled() && renew) { await preparePairing(token); await syncPush(state); setRenew(false); }
      else if (enabled()) await disablePush();
      else { await enablePush(token); await syncPush(state); }
      setToken('');
      setMessage('');
    } catch (err) { setMessage(err.message); }
    finally { setActive(enabled()); setBusy(false); }
  }
  return <section className="panel backup-panel"><h2>Habit reminders</h2>
    <p>Get a nudge 15 minutes before each habit’s usual check-in window. Habits starts learning from three same-day check-ins and skips completed goals.</p>
    {supported ? <>
      {!pushOrigin && (!active || renew) && <div className="reminder-pair">
        <p><a href={'https://github.com/settings/personal-access-tokens/new?name=Habits+reminder+sync&target_name=lordofblackwood&secrets=write'} target="_blank" rel="noreferrer">Create a fine-grained GitHub token</a>. Select only <strong>{senderRepo.split('/')[1]}</strong> and grant Secrets read and write. Habits saves it on this device to update your schedule.</p>
        <label className="form-field">Sender token<input type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} value={token} onChange={e => setToken(e.target.value)} /></label>
      </div>}
      <div className="button-row"><button className="button" disabled={busy || (!pushOrigin && (!active || renew) && !token.trim())} onClick={toggle}>{busy ? 'Updating…' : renew ? 'Save sender token' : active ? 'Turn off reminders' : 'Enable reminders'}</button>
      {active && !pushOrigin && <button className="button" disabled={busy} onClick={() => { setToken(''); setRenew(!renew); }}>{renew ? 'Cancel' : 'Replace sender token'}</button>}</div>
    </> : <p className="small-note">On iPhone, add Habits to your Home Screen, then open it there to enable notifications.</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
