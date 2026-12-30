import React, { useState } from 'react';
import { SESSIONS, CONDITIONING, SAMPLE_WEEKS, DEFAULT_GAME_DOWS, DEFAULT_PICKUP_DOWS, todayPlan, liftsThisWeek, nextWorkout, legsShouldWait, WEEKLY_LIFTS, isPlanWorkout, weekStartOf, DELOAD } from './lifting';
import { dayKeyOf } from './pregame';
import { SessionPreview, ReadinessPicker, DeloadNote } from './LiftWorkout';

/* Sequence, not calendar: sessions rotate Legs A → Upper → Legs B → Upper
   and the next one is simply whatever comes next, whenever you open the app.
   The only calendar rule is the game-day guardrail (see lifting.js todayPlan). */
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };
const ORDER = [1, 2, 3, 4, 5, 6, 0];

function doneOn(day, { history, cardioSessions }) {
  const k = dayKey(day);
  const lifts = history.filter(w => dayKey(w.logged_at) === k && isPlanWorkout(w));
  const walks = history.filter(w => dayKey(w.logged_at) === k && w.session_name === 'Treadmill Walk');
  const games = cardioSessions.filter(c => dayKey(c.completed_at) === k && c.workout_type === 'game');
  const other = cardioSessions.filter(c => dayKey(c.completed_at) === k && c.workout_type !== 'game');
  return { lifts, walks, games, other };
}

// What is already recorded today, one line each, so there is no guessing.
function DoneList({ done, stretched, onStretched }) {
  const walks = done.walks.map(w => {
    const e = (w.exercises || [])[0] || {};
    return { key: w.id, name: e.pace === 'brisk' ? 'Zone 2 walk' : 'Walk', detail: [e.duration && `${e.duration} min`, e.speed > 0 && `${e.speed} mph`, e.incline > 0 && `${e.incline}% incline`].filter(Boolean).join(' · ') };
  });
  const lifts = done.lifts.map(w => ({ key: w.id, name: w.session_name, detail: `${(w.exercises || []).length} exercises` }));
  return <ul className="done-list" aria-label="Logged today">
    {[...lifts, ...walks].map(x => <li key={x.key} data-done="true"><span className="done-mark" aria-hidden="true">✓</span><span><strong>{x.name}</strong><span className="engine-muted">{x.detail ? `${x.detail} · ` : ''}logged</span></span></li>)}
    {!walks.length && <li><span className="done-mark" aria-hidden="true"/><span><strong>Zone 2 walk</strong><span className="engine-muted">Not logged today</span></span></li>}
    <li data-done={stretched || undefined}><span className="done-mark" aria-hidden="true">{stretched ? '✓' : ''}</span><span><strong>Stretch</strong><span className="engine-muted">{stretched ? 'logged' : 'Not logged today'}</span></span>
      {onStretched && <button className="engine-link" onClick={() => onStretched(!stretched)}>{stretched ? 'Undo' : 'I did it'}</button>}</li>
  </ul>;
}

const WHY = { postgame: 'Lets your legs recover from basketball.', pregame: 'Keeps your legs fresh for the game.', full: 'You’ve done enough hard work this week.', spacing: 'A break after two lifts in a row.' };
const DAY = { game: ['League game', 'No lifting.'], pickup: ['Pickup basketball', 'No lifting.'], rest: ['Rest day', ''], easy: ['Zone 2 walk', ''] };
// The coach's answer to "what next, and when?", with what to do until then.
function NextWorkout({ next, now }) {
  if (!next) return null;
  const s = SESSIONS[next.session];
  const tomorrow = dayKey(next.date) === dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const when = tomorrow ? 'Tomorrow' : next.date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  const row = (date, title, detail, lift) => <li key={dayKey(date)} data-lift={lift || undefined}><span className="next-day">{date.toLocaleDateString(undefined, { weekday: 'short' })}</span><span><strong>{title}</strong>{detail && <span className="engine-muted">{detail}</span>}</span></li>;
  return <div className="next-workout" role="group" aria-label="Your next workout">
    <span className="engine-label">Your next workout</span>
    <h3>{when}: {s.name}</h3>
    <ul>{next.before.map(b => row(b.date, DAY[b.kind][0], WHY[b.why] || DAY[b.kind][1]))}
      {row(next.date, s.title, next.swapped ? 'Upper first, so your legs stay fresh for the game.' : null, true)}</ul>
    <p>That’s lift {next.liftNo} for that week. Your goal is {WEEKLY_LIFTS.min} to {WEEKLY_LIFTS.max} gym days.</p>
    <p className="engine-muted">Can’t make it that day? No problem, it waits for you.</p>
  </div>;
}

// Basketball is never assumed: they tap the nights they're playing in the coming week.
function BallPicker({ now, ball, gameDows, pickupDows, cardioSessions, onBall }) {
  if (!onBall) return null;
  const days = Array.from({ length: 7 }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12))
    .filter(d => (gameDows.includes(d.getDay()) || pickupDows.includes(d.getDay()) || ball(d)) && !cardioSessions.some(c => c.workout_type === 'game' && dayKey(c.completed_at) === dayKey(d)));
  if (!days.length) return null;
  return <div className="ball-picker" role="group" aria-label="Basketball in the next 7 days">
    <span className="engine-label">Playing basketball?</span>
    <p className="engine-muted">Tap the days you’re playing. If not, the app plans lifts.</p>
    <div className="engine-chips">{days.map(d => { const on = !!ball(d); return <button key={dayKey(d)} className="engine-chip" aria-pressed={on} onClick={() => onBall(d, !on)}>{on ? '🏀 ' : ''}{dayKey(d) === dayKey(now) ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })} · {gameDows.includes(d.getDay()) ? 'league' : 'pickup'}</button>; })}</div>
  </div>;
}

export function TodayPlanCard({ history, cardioSessions, gameDows = DEFAULT_GAME_DOWS, micro = false, deload, onSkipDeload, hasDraft, draftLabel, onResume, onStartLift, onWalk, onStartWalk, onStretch, stretchLog = {}, onStretched, pickupDows = DEFAULT_PICKUP_DOWS, restDows = [], ball: calendar, onBall, onWarmup, now = new Date() }) {
  const ball = calendar || (d => gameDows.includes(d.getDay()) ? 'game' : null);
  const plan = todayPlan({ history, cardioSessions, ball, now });
  const [feel, setReadiness] = useState('normal');
  const readiness = deload && deload.active ? 'deload' : feel;
  const [override, setOverride] = useState(false);
  const label = <span className="engine-label">Today · {now.toLocaleDateString(undefined, { weekday: 'long' })}</span>;
  if (hasDraft) return <section className="engine-card today-plan" aria-label="Today's plan">
    <span className="engine-label">Pick up where you left off</span>
    <h2>{draftLabel || 'Your session'} is in progress</h2>
    <p className="engine-muted">{draftLabel === 'Zone 2 walk' ? 'The timer keeps going while you’re away.' : 'Your finished sets are saved on this phone.'}</p>
    <button className="engine-button primary lift-big" onClick={onResume}>{draftLabel === 'Zone 2 walk' ? 'Back to my walk' : 'Resume workout'}</button>
  </section>;
  const game = cardioSessions.some(c => c.workout_type === 'game' && dayKey(c.completed_at) === dayKey(now));
  const gameToday = !!ball(now);
  const picker = <BallPicker now={now} ball={ball} gameDows={gameDows} pickupDows={pickupDows} cardioSessions={cardioSessions} onBall={onBall}/>;
  const upNext = <><NextWorkout next={nextWorkout({ history, cardioSessions, ball, restDows, now })} now={now}/>{picker}</>;
  const stretched = !!stretchLog[dayKeyOf(now)];
  if (plan.kind === 'done') return <section className="engine-card today-plan" aria-label="Today's plan">
    {label}
    <h2>{plan.done.session_name} done ✓</h2>
    <DoneList done={doneOn(now, { history, cardioSessions })} stretched={stretched} onStretched={onStretched}/>
    <div className="engine-actions">{onStartWalk && <button className="engine-button primary" onClick={onStartWalk}>Start a zone 2 walk</button>}
    {onStretch && !stretched && <button className="engine-button" onClick={() => onStretch(plan.done.session_name === SESSIONS.upper.name ? 'upper' : 'legs')}>Start stretching</button>}
    {onWalk && <button className="engine-button" onClick={onWalk}>Log an easy walk</button>}</div>
    {upNext}
  </section>;
  const sessionId = plan.kind === 'lift' ? plan.session : override ? plan.next : null;
  if (!sessionId) return <section className="engine-card today-plan" aria-label="Today's plan">
    {label}
    <h2>{plan.kind === 'ball' ? game ? 'Pickup done ✓' : 'Pickup today' : 'Zone 2 today'}</h2>
    <p>{plan.reason}</p>
    {plan.kind !== 'ball' && <p className="engine-muted">{CONDITIONING[0].detail}</p>}
    <div className="engine-actions">
      {gameToday && !game && onWarmup && <button className="engine-button primary lift-big" onClick={onWarmup}>Start game warm-up</button>}
      {plan.kind !== 'ball' && onStartWalk && <button className={`engine-button lift-big${gameToday && !game ? '' : ' primary'}`} onClick={onStartWalk}>Start a zone 2 walk</button>}
      {plan.kind !== 'ball' && onWalk && <button className="engine-button lift-big" onClick={onWalk}>Log a Zone 2 walk</button>}
    </div>
    {upNext}
    {plan.overload && <button className="engine-link" onClick={() => setOverride(true)}>Lift anyway: {SESSIONS[plan.next].name}</button>}
  </section>;
  const s = SESSIONS[sessionId];
  return <section className="engine-card today-plan" aria-label="Today's plan">
    {label}
    <h2>{s.title}</h2>
    {plan.reason && <p className="lift-reason">{plan.reason}</p>}
    {s.lower && legsShouldWait({ history, ball, restDows, date: now }) && <p className="lift-reason">Played last night? If your legs feel heavy, take an easy walk today. {s.name} can wait.</p>}
    <p className="engine-muted">Warm-up: {s.warmup}</p>
    {readiness === 'deload' ? <DeloadNote deload={deload} onSkip={onSkipDeload}/> : <ReadinessPicker value={readiness} onChange={setReadiness}/>}
    <SessionPreview sessionId={sessionId} history={history} readiness={readiness} micro={micro}/>
    <button className="engine-button primary lift-big" onClick={() => onStartLift(sessionId, { readiness })}>Start {s.name}</button>
    {gameToday && !game && onWarmup && <button className="engine-link" onClick={onWarmup}>Game tonight? Game warm-up</button>}
    {picker}
  </section>;
}

const shortDate = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
function DeloadCard({ deload, onStart, onSkip }) {
  const sunday = new Date(deload.ends); sunday.setDate(sunday.getDate() - 1);
  if (deload.active) return <section className="engine-card" aria-label="Deload">
    <span className="engine-label">Through Sunday, {shortDate(sunday)}</span>
    <DeloadNote deload={deload} onSkip={onSkip}/>
    <p className="engine-muted">Keep cardio easy too: walks are great, skip sprints, and play games at an easy pace if you can.</p>
  </section>;
  return <section className="engine-card" aria-label="Deload">
    <span className="engine-label">Next deload week</span>
    <h2>Week of {shortDate(deload.next)}</h2>
    <div className="deload-dots" role="img" aria-label={`${deload.weeks} of ${DELOAD.due} training weeks done`}>{Array.from({ length: DELOAD.due }, (_, i) => <i key={i} data-done={i < deload.weeks ? 'true' : undefined}/>)}</div>
    <p className="engine-muted">{deload.postponed ? `Postponed this week. ${deload.overdue ? `You’re ${deload.weeks} weeks in, so don’t put it off again.` : 'It comes back on Monday.'}`
      : `${deload.weeks} of ${DELOAD.due} training weeks done. The Today screen will tell you when it starts. It can come sooner (after ${DELOAD.early} weeks) if your lifts stall. A week with no lifting counts as a break and restarts the count.`}</p>
    <button className="engine-button" onClick={onStart}>Start a deload now</button>
  </section>;
}

export function WeekPlan({ stretchLog = {}, history, cardioSessions, gameDows = DEFAULT_GAME_DOWS, pickupDows = DEFAULT_PICKUP_DOWS, deload, onStartDeload, onSkipDeload, onStartLift, onWarmup, onWalk, ball: calendar, onBall, now = new Date() }) {
  const ball = calendar || (d => gameDows.includes(d.getDay()) ? 'game' : pickupDows.includes(d.getDay()) ? 'pickup' : null);
  const plan = todayPlan({ history, cardioSessions, ball, now });
  const start = weekStartOf(now);
  const todayK = dayKey(now);
  return <>
    <section className="engine-card" aria-label="Session queue">
      <span className="engine-label">Your sessions, in order</span>
      <ol className="week-queue">{plan.queue.map((id, i) => <li key={i} data-next={i === 0 ? 'true' : undefined}><strong>{SESSIONS[id].name}</strong>{i === 0 ? <span className="engine-muted"> · next</span> : null}</li>)}</ol>
      <p className="engine-muted">No fixed days. Busy or sick? Nothing is missed — the next session waits for you. Your goal is {WEEKLY_LIFTS.min} to {WEEKLY_LIFTS.max} gym days a week: {WEEKLY_LIFTS.max} lifts when you have no basketball, {WEEKLY_LIFTS.min} when you play. A treadmill walk counts as a gym day too. Lifts this week: <strong>{liftsThisWeek(history, now)}</strong>.</p>
      {plan.kind === 'lift' && <button className="engine-button primary" onClick={() => onStartLift(plan.session)}>Start {SESSIONS[plan.session].name}</button>}
      {plan.reason && <p className="lift-reason">{plan.reason}</p>}
    </section>
    {onBall && <section className="engine-card"><BallPicker now={now} ball={ball} gameDows={gameDows} pickupDows={pickupDows} cardioSessions={cardioSessions} onBall={onBall}/></section>}
    {deload && <DeloadCard deload={deload} onStart={onStartDeload} onSkip={onSkipDeload}/>}
    <section className="engine-card week-plan" aria-label="This week">
      <span className="engine-label">This week · {start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
      {ORDER.map((dow, i) => {
        const day = new Date(start); day.setDate(start.getDate() + i);
        const isToday = dayKey(day) === todayK;
        const d = doneOn(day, { history, cardioSessions });
        const kind = ball(day), tag = kind === 'game' ? 'Game' : kind ? 'Pickup' : null;
        const bits = [...d.lifts.map(w => `${w.session_name} ✓`), ...d.games.map(() => 'Game ✓'), ...(d.walks.length ? ['Walk ✓'] : []), ...(stretchLog[dayKeyOf(day)] ? ['Stretch ✓'] : []), ...(d.other.length ? [`${d.other.length} other ✓`] : [])];
        return <div className={`week-row${isToday ? ' today' : ''}`} data-kind={tag ? 'game' : bits.length ? 'lift' : 'rest'} data-status={bits.length ? 'done' : ''} key={dow}>
          <div className="week-day"><span>{day.toLocaleDateString(undefined, { weekday: 'short' })}</span><strong>{day.getDate()}</strong></div>
          <div className="week-body">
            <strong>{bits.length ? bits.join(' · ') : tag ? `${tag} day` : isToday ? 'Today' : '—'}</strong>
            {tag && <span className="engine-muted">{tag === 'Game' ? 'League game: no heavy legs in the 2 days before.' : 'Pickup counts as a hard session.'}</span>}
            {isToday && tag === 'Game' && !d.games.length && onWarmup && <button className="engine-button" onClick={onWarmup}>Game warm-up</button>}
            {isToday && !tag && !bits.length && onWalk && <button className="engine-button" onClick={onWalk}>Log a Zone 2 walk</button>}
          </div>
        </div>;
      })}
    </section>
    <details className="engine-card" aria-label="Sample weeks">
      <summary style={{ minHeight: 44, cursor: 'pointer' }}>Sample weeks</summary>
      {SAMPLE_WEEKS.map(w => <div key={w.title} className="lift-sample"><strong>{w.title}</strong><ul>{w.days.map(d => <li key={d}>{d}</li>)}</ul></div>)}
      <p className="engine-muted">Conditioning options: {CONDITIONING.map(c => `${c.name} (${c.detail})`).join(' · ')}</p>
    </details>
  </>;
}
