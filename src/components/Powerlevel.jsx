import { useEffect, useState } from 'react';
import { connectionCode, readTrainingDays } from '../lib/powerlevel.js';

// Keep opt-in separate from Powerlevel itself, even if the apps share browser storage.
const STORAGE_KEY = 'habit-divisions:powerlevel:v1';
function savedCode() {
  try { return connectionCode(localStorage.getItem(STORAGE_KEY) || ''); }
  catch { return ''; }
}

export function Powerlevel({ visible, onDays }) {
  const [code, setCode] = useState(savedCode);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  function changeConnection(value) {
    let next = '';
    try { if (value !== null) next = connectionCode(value); }
    catch (error) { setMessage(error.message); return; }
    try {
      if (next) localStorage.setItem(STORAGE_KEY, next);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      setMessage('Could not update the connection in this browser.');
      return;
    }
    setMessage(next ? '' : 'Disconnected. Your check-ins are still saved.');
    setCode(next);
  }

  useEffect(() => {
    function changed(event) {
      if (event.key === STORAGE_KEY || event.key === null) {
        setMessage('');
        setCode(savedCode());
      }
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, []);

  useEffect(() => {
    if (!code) { setBusy(false); return; }
    let disposed = false, pending = false;
    async function sync() {
      if (disposed || pending || document.hidden) return;
      if (!navigator.onLine) {
        setMessage('Offline. Habits will check again when you reconnect.');
        return;
      }
      pending = true;
      setBusy(true);
      try {
        const { days, available, failed } = await readTrainingDays(code);
        if (disposed || savedCode() !== code) return;
        if (available.length) onDays(days);
        if (failed.length) {
          setMessage(available.length
            ? 'Some trackers couldn’t sync. Habits filled the days it could read.'
            : 'Couldn’t reach your training history. Saved check-ins are safe. Try again when connected.');
        } else if (!available.length) {
          setMessage('No history yet. Check that your trackers use this code and have synced.');
        } else {
          const time = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
          setMessage('Checked at ' + time + '.' + (available.includes('accessory') ? '' :
            ' For runs, connect Accessory Lift Tracker with the same code.'));
        }
      } catch {
        if (!disposed) setMessage('Couldn’t read Powerlevel. Your check-ins are safe. Try syncing again.');
      } finally {
        pending = false;
        if (!disposed) setBusy(false);
      }
    }
    sync();
    window.addEventListener('online', sync);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      disposed = true;
      window.removeEventListener('online', sync);
      window.removeEventListener('pageshow', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [code, onDays, retry]);

  if (!visible) return null;
  return <section className="panel backup-panel">
    <h2>Powerlevel</h2>
    <p>When you open Habits, logged strength work checks off Gym and completed runs check off Running. You can still check or undo any day.</p>
    {code ? <div className="button-row">
      <button className="button" disabled={busy} onClick={() => setRetry(n => n + 1)}>{busy ? 'Checking…' : 'Sync now'}</button>
      <button className="button" onClick={() => changeConnection(null)}>Disconnect</button>
    </div> : <form className="reminder-pair" onSubmit={event => {
      event.preventDefault();
      changeConnection(event.currentTarget.elements.connection.value);
    }}>
      <p>In Powerlevel, open <strong>Sync</strong> and copy the code you use in your workout apps.</p>
      <label className="form-field">Connection code
        <input name="connection" type="password" autoComplete="off" autoCapitalize="none" spellCheck={false} required placeholder="Paste your Powerlevel code" />
      </label>
      <button className="button primary" type="submit">Connect Powerlevel</button>
    </form>}
    {message && <p role="status">{message}</p>}
    <p className="small-note">Habits only reads your training history. Your code stays in this browser and is left out of backups.</p>
  </section>;
}
