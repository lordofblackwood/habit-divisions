import { useState } from 'react';
import { Dialog } from './Dialog.jsx';
import { divisionSummary, DIVISIONS, formatDate } from '../lib/model.js';
import { RankEmblem } from './Icons.jsx';
export function Divisions({state}) {
  const division=divisionSummary(state);
  return <><section className="panel ladder-intro"><RankEmblem color={division.rank.color}/><div><h2>{division.rank.label}</h2><p>{division.rank.name==='Unranked'?'Log your first habit to enter Iron IV.':`${division.score.toFixed(1)}% consistency across the last 12 completed weeks.`}</p><p className="small-note">This week builds your next score. Your division updates when the week is complete.</p></div></section><section className="panel ladder-panel"><h2>The division ladder</h2><p>Same climb as your gym tracker. A wider rhythm to build.</p><div className="ladder-list">{DIVISIONS.map((rank,index)=><div className={`ladder-row ${rank.name===division.rank.name?'current':''}`} key={rank.name}><RankEmblem color={rank.color} small/><div><strong>{rank.name}</strong><span>{index<7?'IV → III → II → I':'One division'}</span></div><span className="ladder-threshold">{rank.min}%<span> consistency</span></span>{rank.name===division.rank.name?<span className="current-label">Your division</span>:null}</div>)}</div></section><section className="panel scoring-panel"><h2>Consistency earns your place.</h2><div className="scoring-points"><p><strong>Each habit has an equal voice.</strong> Weekly completion is capped at its target, then averaged across your habits. Writing once matters as much as completing a daily habit all week.</p><p><strong>A twelve-week view.</strong> Your score averages the last 12 completed Monday–Sunday weeks. Weeks before your first check-in count as zero. Extra check-ins never inflate your score.</p><p><strong>Progress you can understand.</strong> Iron through Diamond each have four divisions, from IV to I. LP measures progress inside your current division. Missed weeks can lower your score; coming back builds it again.</p></div></section><CompletedWeeks weeks={division.completedWeeks}/></>;
}

function CompletedWeeks({ weeks }) {
  const [selectedStart, setSelectedStart] = useState(null);
  const selected = weeks.find(week => week.weekStart === selectedStart);
  return <section className="panel consistency-panel">
    <h2>Your last 12 completed weeks</h2>
    <p className="small-note">Select a week to review its habit targets.</p>
    <div className="consistency-grid">
      {weeks.map(week => <div key={week.weekStart}>
        <button type="button" className="consistency-square"
          style={{ '--completion': week.score / 100, width: '100%' }}
          aria-label={`Review week of ${week.weekStart}, ${Math.round(week.score)}% consistency`}
          aria-haspopup="dialog" onClick={() => setSelectedStart(week.weekStart)}>
          <span>{Math.round(week.score)}%</span>
        </button>
        <small>{formatDate(week.weekStart, { month: 'short', day: 'numeric' })}</small>
      </div>)}
    </div>
    {selected && <Dialog title={`Week of ${formatDate(selected.weekStart, { month: 'short', day: 'numeric', year: 'numeric' })}`}
      onClose={() => setSelectedStart(null)}>
      {selected.habits.length ? <>
        <p>{Math.round(selected.score)}% consistency · {selected.habits.filter(item => item.complete).length} of {selected.habits.length} targets met</p>
        <p className="small-note">Check-ins / weekly target · percent of target met</p>
        <dl>{selected.habits.map(({ habit, count, target, ratio }) =>
          <div className="config-row" key={habit.id}>
            <dt style={{ overflowWrap: 'anywhere' }}>{habit.name}</dt>
            <dd>{count} / {target} · {Math.round(ratio * 100)}%</dd>
          </div>)}</dl>
      </> : <p>No habits counted toward this week’s score.</p>}
    </Dialog>}
  </section>;
}
