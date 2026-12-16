import React from 'react';
import { WEEK_TEMPLATE, WORKOUTS, PLAN_SESSION, templateFor, weekStartOf, exerciseHistory, prescribe, EXERCISES } from './lifting';

/* The fixed week: Mon Lift A · Tue Basketball · Wed Rest/easy walk ·
   Thu Basketball · Fri Lift B · Sat Shabbat · Sun Family/light. */
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const dayKey = d => { const x = new Date(d); return `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`; };

function doneOn(day, { history, cardioSessions }) {
  const k = dayKey(day);
  const lifts = history.filter(w => dayKey(w.logged_at) === k && w.session_name !== 'Treadmill Walk');
  const walks = history.filter(w => dayKey(w.logged_at) === k && w.session_name === 'Treadmill Walk');
  const games = cardioSessions.filter(c => dayKey(c.completed_at) === k && c.workout_type === 'game');
  const other = cardioSessions.filter(c => dayKey(c.completed_at) === k && c.workout_type !== 'game');
  return { lifts, walks, games, other, any: lifts.length + walks.length + games.length + other.length > 0 };
}

export function WeekPlan({ history, cardioSessions, shoulderCleared, onStartLift, onWarmup, onWalk, now = new Date() }) {
  const start = weekStartOf(now);
  const todayK = dayKey(now);
  return <section className="engine-card week-plan" aria-label="This week's plan">
    <span className="engine-label">This week · {start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
    {!shoulderCleared && <p className="engine-muted">🔒 Lift days are previews until your shoulder is cleared (Settings).</p>}
    {ORDER.map((dow, i) => {
      const t = WEEK_TEMPLATE.find(x => x.dow === dow);
      const day = new Date(start); day.setDate(start.getDate() + i);
      const isToday = dayKey(day) === todayK;
      const done = doneOn(day, { history, cardioSessions });
      const liftDone = t.kind === 'lift' && done.lifts.some(w => w.session_name === PLAN_SESSION[t.workout]);
      const gameDone = t.kind === 'game' && done.games.length > 0;
      const status = liftDone || gameDone ? 'done' : t.kind === 'lift' && !shoulderCleared ? 'locked' : '';
      return <div className={`week-row${isToday ? ' today' : ''}`} data-kind={t.kind} data-status={status} key={dow}>
        <div className="week-day"><span>{day.toLocaleDateString(undefined, { weekday: 'short' })}</span><strong>{day.getDate()}</strong></div>
        <div className="week-body">
          <strong>{t.title}{status === 'done' ? ' ✓' : status === 'locked' ? ' 🔒' : ''}</strong>
          <span className="engine-muted">{t.detail}{done.walks.length && t.kind !== 'lift' ? ' · walk logged' : ''}</span>
          {isToday && t.kind === 'lift' && !liftDone && shoulderCleared && <button className="engine-button primary" onClick={() => onStartLift(t.workout)}>Start {WORKOUTS[t.workout].name}</button>}
          {isToday && t.kind === 'game' && !gameDone && onWarmup && <button className="engine-button" onClick={onWarmup}>Game warm-up</button>}
          {isToday && (t.kind === 'rest' || t.kind === 'family') && onWalk && <button className="engine-button" onClick={onWalk}>Log an easy walk</button>}
        </div>
      </div>;
    })}
    <p className="engine-muted">Lift days are Monday and Friday only, so your legs are fresh for Tuesday and Thursday games.</p>
  </section>;
}

export function TodayPlanCard({ history, cardioSessions, shoulderCleared, hasDraft, draftLabel, onResume, onStartLift, onBrowse, onWarmup, onWalk, now = new Date() }) {
  const t = templateFor(now);
  const done = doneOn(now, { history, cardioSessions });
  if (hasDraft) return <section className="engine-card today-plan" aria-label="Today's plan">
    <span className="engine-label">Pick up where you left off</span>
    <h2>{draftLabel || 'Your workout'} is in progress</h2>
    <p className="engine-muted">Your finished sets are saved on this phone.</p>
    <button className="engine-button primary lift-big" onClick={onResume}>Resume workout</button>
  </section>;
  if (t.kind === 'lift') {
    const w = WORKOUTS[t.workout];
    const liftDone = done.lifts.some(x => x.session_name === PLAN_SESSION[t.workout]);
    const first = EXERCISES[w.main[0].id];
    const p = prescribe(first, exerciseHistory(history, first));
    return <section className="engine-card today-plan" aria-label="Today's plan">
      <span className="engine-label">Today · {now.toLocaleDateString(undefined, { weekday: 'long' })}</span>
      <h2>{liftDone ? `${w.name} done ✓` : `${w.name}`}</h2>
      <p className="engine-muted">{w.main.map(m => EXERCISES[m.id].name).join(' · ')}</p>
      {!liftDone && !p.firstTime && <p>First up: <strong>{first.name} {p.weight} lb × {p.reps}</strong></p>}
      {liftDone ? <p className="engine-muted">Nice. Rest up — basketball is next.</p>
        : shoulderCleared ? <button className="engine-button primary lift-big" onClick={() => onStartLift(t.workout)}>Start {w.name}</button>
        : <><p className="engine-muted">🔒 Lifting starts once your shoulder is cleared. You can browse the plan now.</p><button className="engine-button lift-big" onClick={onBrowse}>Browse {w.name}</button></>}
    </section>;
  }
  const actions = {
    game: !done.games.length && onWarmup ? <button className="engine-button primary lift-big" onClick={onWarmup}>Start game warm-up</button> : null,
    rest: onWalk ? <button className="engine-button lift-big" onClick={onWalk}>Log an easy walk</button> : null,
    family: onWalk ? <button className="engine-button lift-big" onClick={onWalk}>Log an easy walk</button> : null,
    shabbat: null,
  };
  return <section className="engine-card today-plan" aria-label="Today's plan">
    <span className="engine-label">Today · {now.toLocaleDateString(undefined, { weekday: 'long' })}</span>
    <h2>{t.kind === 'game' && done.games.length ? 'Basketball ✓' : t.title}</h2>
    <p className="engine-muted">{t.detail}</p>
    {actions[t.kind]}
  </section>;
}
