import React from 'react';
import { addDays, engineModel, isBriskWalk, startOfWeek } from './model';

/* Zone 2 and the 80/20 rule.
   - Zone 2 = steady effort you can talk through but couldn't sing through
     (logged as zone 2 / brisk walks). It builds the aerobic base.
   - 80/20 is about TIME: about 80% of conditioning minutes easy (zone 2 and
     below), about 20% hard (games, sprints, intervals, Tabata, classes).
   The Engine score itself stays minutes × effort; this module splits it into
   its aerobic-base and top-end parts and tracks the weekly balance. */
export const ZONE2_GOAL_DEFAULT = 150;     // minutes per week
export const EASY_TARGET = 0.8;
const HARD_TYPES = ['tabata', 'long_interval', 'game', 'cross_training'];
export const isEasyAerobic = s => s && s.type === 'walk';           // zone 2 and below
export const isHardConditioning = s => s && HARD_TYPES.includes(s.type);
export const zone2GoalOf = prefs => Math.max(30, Math.min(1200, Number(prefs && prefs.zone2Goal) || ZONE2_GOAL_DEFAULT));

// The treadmill setting of your latest zone 2 walk, as a starting point for the next one.
export function lastTreadmill(history) {
  const walks = (history || []).map(w => ({ at: new Date(w.logged_at), ex: (w.exercises || [])[0] || {}, walk: w.session_name === 'Treadmill Walk' }))
    .filter(w => w.walk && w.ex.pace === 'brisk' && Number(w.ex.speed) > 0).sort((a, b) => b.at - a.at);
  if (!walks.length) return null;
  const { at, ex } = walks[0];
  return { at, speed: Number(ex.speed), incline: Number(ex.incline) || 0 };
}
export const treadmillText = t => `${t.speed.toFixed(1)} mph, ${t.incline}% incline`;
export const shortDay = d => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

// Engine split: run the same model over each part. The model is linear, so the parts add up to the total.
export function engineSplit(all, asOf = new Date()) {
  const base = engineModel(all.filter(isEasyAerobic), asOf).score;
  const top = engineModel(all.filter(isHardConditioning), asOf).score;
  const total = base + top;
  return { base, top, total, baseShare: total > 0 ? base / total : null };
}

export function weekBalance(all, weekStart = startOfWeek(new Date()), now = new Date()) {
  const end = addDays(weekStart, 7);
  const week = all.filter(s => s.date >= weekStart && s.date < end && s.date <= now);
  const mins = list => list.reduce((n, s) => n + (Number(s.duration) || 0), 0);
  const zone2 = mins(week.filter(isBriskWalk));
  const easy = mins(week.filter(isEasyAerobic));
  const hard = mins(week.filter(isHardConditioning));
  const total = easy + hard;
  return { weekStart, zone2, easy, hard, total, easyShare: total > 0 ? easy / total : null };
}

export function balanceVerdict(b) {
  if (!b.total) return { tone: 'neutral', text: 'Log your cardio this week to see your 80/20 balance.' };
  if (b.hard === 0) return { tone: 'good', text: 'All base so far. Your game or one hard session adds the top end.' };
  if (b.easyShare >= 0.75) return { tone: 'good', text: 'Right on 80/20 — a strong base with some hard work on top.' };
  if (b.easyShare >= 0.6) return { tone: 'warn', text: 'A little intensity-heavy. Add a zone 2 walk to rebalance.' };
  return { tone: 'warn', text: 'Mostly hard work this week. The base needs zone 2 — make your next cardio days zone 2 walks.' };
}

// Heart-rate guide: max HR from age (Tanaka: 208 − 0.7 × age), zone 2 ≈ 60–70% of max.
export function zone2HeartRate(age) {
  const a = Number(age);
  if (!Number.isFinite(a) || a < 13 || a > 100) return null;
  const max = 208 - 0.7 * a;
  return { max: Math.round(max), low: Math.round(max * 0.6), high: Math.round(max * 0.7) };
}

export function weeklyHistory(all, weeks = 6, now = new Date()) {
  const start = startOfWeek(now);
  return Array.from({ length: weeks }, (_, i) => weekBalance(all, addDays(start, -7 * (weeks - 1 - i)), now));
}

const pct = n => `${Math.round(n * 100)}%`;

export function BaseSplit({ split }) {
  if (split.baseShare == null) return null;
  return <div className="aero-split" aria-label={`Aerobic base ${pct(split.baseShare)} of your Engine, top end ${pct(1 - split.baseShare)}`}>
    <div className="aero-split-bar" aria-hidden="true"><div className="aero-base" style={{ width: pct(split.baseShare) }}/><div className="aero-top" style={{ width: pct(1 - split.baseShare) }}/></div>
    <div className="engine-row engine-muted"><span><span className="aero-key aero-base" aria-hidden="true"/>Aerobic base {split.base.toFixed(1)} · {pct(split.baseShare)}</span><span><span className="aero-key aero-top" aria-hidden="true"/>Top end {split.top.toFixed(1)}</span></div>
  </div>;
}

export function ZoneTwoCard({ all, preferences, age, onLog, treadmill, compact = false, now = new Date() }) {
  const goal = zone2GoalOf(preferences);
  const b = weekBalance(all, startOfWeek(now), now);
  const v = balanceVerdict(b);
  const hr = zone2HeartRate(age);
  const history = compact ? [] : weeklyHistory(all, 6, now);
  const left = Math.max(0, goal - b.zone2);
  return <section className="engine-card" aria-label="Zone 2 this week">
    <div className="engine-row"><span className="engine-label">Aerobic base · this week</span>{onLog && <button className="engine-link" onClick={onLog}>Log zone 2</button>}</div>
    <h2>{Math.round(b.zone2)} <span className="engine-muted aero-of">/ {goal} min zone 2</span></h2>
    <div className="engine-meter aero-meter" role="progressbar" aria-label="Zone 2 minutes this week" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, Math.round(b.zone2))}><div style={{ width: `${Math.min(100, b.zone2 / goal * 100)}%` }}/></div>
    <p className="engine-muted">{left > 0 ? `${Math.round(left)} min to go — about ${Math.max(1, Math.ceil(left / 45))} more ${Math.ceil(left / 45) === 1 ? 'walk' : 'walks'} of 45 min.` : 'Weekly zone 2 goal done. Extra easy minutes still build the base.'}</p>
    {treadmill && <p className="aero-treadmill">Last treadmill setting: <strong>{treadmillText(treadmill)}</strong> <span className="engine-muted">({shortDay(treadmill.at)})</span></p>}
    {b.total > 0 && <div className="aero-balance">
      <div className="engine-row"><span className="engine-label">80/20 balance</span><strong>{pct(b.easyShare)} easy · {pct(1 - b.easyShare)} hard</strong></div>
      <div className="aero-split-bar" aria-hidden="true"><div className="aero-base" style={{ width: pct(b.easyShare) }}/><div className="aero-top" style={{ width: pct(1 - b.easyShare) }}/><span className="aero-target" style={{ left: pct(EASY_TARGET) }}/></div>
      <div className="engine-row engine-muted"><span>{Math.round(b.easy)} min easy</span><span>target 80%</span><span>{Math.round(b.hard)} min hard</span></div>
    </div>}
    <p className={`aero-verdict ${v.tone}`}>{v.text}</p>
    {hr && <p className="engine-muted">Your zone 2 heart rate: about <strong>{hr.low}–{hr.high} bpm</strong> (60–70% of an estimated max of {hr.max}). The talk test is the simplest guide: you can talk, but you couldn’t sing.</p>}
    {history.length > 0 && <div className="aero-history" role="img" aria-label={`Zone 2 minutes, last ${history.length} weeks: ${history.map(w => Math.round(w.zone2)).join(', ')}`}>
      {history.map(w => <div key={w.weekStart.toISOString()} className="aero-week"><div className="aero-col"><div style={{ height: `${Math.min(100, w.zone2 / goal * 100)}%` }}/></div><span>{w.weekStart.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}</span></div>)}
    </div>}
  </section>;
}
