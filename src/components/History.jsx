import { useState } from 'react';
import { todayKey, addDays, weekStart, formatDate } from '../lib/model.js';
import { Icon } from './Icons.jsx';
import { HabitTable } from './HabitTable.jsx';

const monthStart = date => date.slice(0, 7) + '-01';

export function History({ state, onToggle, date, setDate }) {
  const [month, setMonth] = useState(() => monthStart(date));
  const [habitId, setHabitId] = useState('');
  const habit = state.habits.find(item => item.id === habitId);
  const first = weekStart(month);
  const cells = Array.from({ length: 42 }, (_, index) => addDays(first, index));
  const today = todayKey();

  function selectDay(day) {
    setDate(day);
    setMonth(monthStart(day));
  }

  function shift(amount) {
    const [year, m] = month.split('-').map(Number);
    const result = new Date(year, m - 1 + amount, 1, 12);
    setMonth(`${result.getFullYear()}-${String(result.getMonth() + 1).padStart(2, '0')}-01`);
  }

  function checkins(day) {
    const entries = state.entries[day] || {};
    return habit ? Number(Boolean(entries[habit.id])) : Object.keys(entries).length;
  }

  const daysChecked = cells.filter(day => monthStart(day) === month && checkins(day) > 0).length;

  return <>
    <section className="panel calendar-panel">
      <div className="section-heading">
        <div>
          <h2>{formatDate(month, { month: 'long', year: 'numeric' })}</h2>
          <p role="status">{daysChecked} {daysChecked === 1 ? 'day' : 'days'} with {habit ? habit.name : 'any habit'} checked in this month.</p>
        </div>
        <div className="date-nav">
          <button className="button icon-button" aria-label="Previous month" onClick={() => shift(-1)}><Icon name="left" size={18}/></button>
          <button className="button" onClick={() => selectDay(today)}>This month</button>
          <button className="button icon-button" aria-label="Next month" disabled={month >= monthStart(today)} onClick={() => shift(1)}><Icon name="right" size={18}/></button>
        </div>
      </div>
      <label className="calendar-filter">Show history for
        <select className="button" value={habit?.id || ''} onChange={event => setHabitId(event.target.value)}>
          <option value="">All habits</option>
          {state.habits.map(item => <option key={item.id} value={item.id}>{item.name}{item.archivedOn ? ' (archived)' : ''}</option>)}
        </select>
      </label>
      <div className="calendar-grid">
        <div className="calendar-days">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day => <span key={day}>{day}</span>)}</div>
        <div className="calendar-cells">{cells.map(day => {
          const count = checkins(day);
          const label = habit ? `${habit.name} ${count ? 'checked in' : 'not checked in'}` : `${count} check-ins`;
          return <button className={`calendar-cell ${monthStart(day) !== month ? 'other-month' : ''} ${date === day ? 'selected' : ''} ${today === day ? 'today' : ''}`}
            key={day} disabled={day > today} onClick={() => selectDay(day)}
            aria-label={`${formatDate(day, { month: 'long', day: 'numeric' })}, ${label}`} aria-pressed={date === day}>
            <span>{Number(day.slice(-2))}</span>
            <span className="calendar-marks">{count ? <><i/>{count}</> : <span className="no-mark">—</span>}</span>
          </button>;
        })}</div>
      </div>
      <p className="small-note">Select a day to see, add, or undo its check-ins.</p>
    </section>
    <HabitTable state={state} date={date} setDate={selectDay} onToggle={onToggle} history habitId={habit?.id}/>
  </>;
}
