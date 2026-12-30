import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { STRETCHES, StretchFlow, stretchAt, stretchFlow, stretchList, stretchLive, stretchSeconds, HOLD, READY } from './StretchFlow';
import { DRAWINGS } from './exerciseArt';

test('every stretch has a drawing and steps, and the list fits the workout', () => {
  for (const s of Object.values(STRETCHES)) { expect(DRAWINGS[s.art]).toBeTruthy(); expect(s.how).toHaveLength(3); }
  expect(stretchList('legs', true)).toEqual(['hip', 'ham', 'glute', 'calf']);
  expect(stretchList('upper', false)).toEqual(['chest', 'lat', 'shoulder']);
  expect(stretchList('upper', true)).toContain('calf');
  expect(stretchList(null, true)).toEqual(['calf', 'hip', 'ham']);
  expect(stretchLive(stretchFlow(), Date.now() + 26 * 3600000)).toBe(false);
});
test('the timeline goes ready, hold, switch, hold, then the next stretch', () => {
  const l = ['hip', 'calf'], S = READY + HOLD;
  expect(stretchAt(l, 0)).toMatchObject({ index: 0, side: 0, ready: true, left: READY });
  expect(stretchAt(l, READY)).toMatchObject({ index: 0, side: 0, ready: false, left: HOLD });
  expect(stretchAt(l, S)).toMatchObject({ index: 0, side: 1, ready: true });
  expect(stretchAt(l, 2 * S)).toMatchObject({ index: 1, side: 0, ready: true });
  expect(stretchAt(l, stretchSeconds(l))).toEqual({ done: true });
});
test('start, skip ahead and finish', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div), exit = jest.fn(), done = jest.fn();
  const H = () => { const [flow, setFlow] = useState(() => stretchFlow({ kind: 'upper' })); return <StretchFlow flow={flow} setFlow={setFlow} onExit={exit} onDone={done}/>; };
  const click = async t => { const b = [...div.querySelectorAll('button')].find(x => x.textContent.startsWith(t)); expect(b).toBeTruthy(); await act(async () => b.click()); };
  await act(async () => root.render(<H/>));
  expect(div.textContent).toContain('Skip any stretch that hurts it');
  await click('Start stretching'); expect(div.textContent).toContain('Stretch 1 of 3');
  await click('Pause'); expect(div.textContent).toContain('Paused'); await click('Resume');
  await click('Next stretch'); await click('Next stretch'); expect(div.textContent).toContain('Cross-body'); expect(done).not.toHaveBeenCalled();
  await click('Finish'); expect(div.textContent).toContain('Stretching done'); expect(done).toHaveBeenCalledTimes(1);
  await click('Finish'); expect(exit).toHaveBeenCalled();
  await act(async () => root.unmount()); div.remove();
});

test('Today lists what is logged, and a stretch can be ticked off by hand', async () => {
  const { TodayPlanCard, WeekPlan } = require('./weekPlan');
  const now = new Date('2026-12-30T13:24:00'), at = new Date('2026-12-30T10:00:00').toISOString();
  const history = [{ id: 2, session_name: 'Treadmill Walk', logged_at: at, exercises: [{ name: 'Zone 2', duration: 30, speed: 4.2, incline: 0, pace: 'brisk' }] },
    { id: 1, session_name: 'Upper Body', logged_at: at, exercises: [{ name: 'Seated Cable Row', sets: 3, reps: '11,11,11', weight: 60 }] }];
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div), mark = jest.fn(), base = { history, cardioSessions: [], gameDows: [], now };
  const btn = t => [...div.querySelectorAll('button')].find(b => b.textContent === t);
  await act(async () => root.render(<TodayPlanCard {...base} onStretch={() => {}} onStretched={mark}/>));
  expect(div.textContent).toContain('30 min · 4.2 mph · logged');
  expect(div.textContent).toContain('StretchNot logged today');
  await act(async () => btn('I did it').click()); expect(mark).toHaveBeenCalledWith(true);
  await act(async () => root.render(<TodayPlanCard {...base} stretchLog={{ '2026-12-30': true }} onStretch={() => {}} onStretched={mark}/>));
  expect(div.textContent).toContain('Stretchlogged'); expect(btn('Start stretching')).toBeFalsy();
  await act(async () => root.render(<WeekPlan {...base} stretchLog={{ '2026-12-30': true }} onStartLift={() => {}}/>));
  expect(div.textContent).toContain('Upper Body ✓ · Walk ✓ · Stretch ✓');
  await act(async () => root.unmount()); div.remove();
});

test('stretches show in the Activity log and can be deleted there', async () => {
  const { ActivityLog, buildFeed } = require('./ActivityLog');
  const log = { '2026-12-29': true, '2026-12-30': '2026-12-30T16:00:00.000Z', '2026-12-28': null };
  expect(buildFeed([], [], [], log).map(f => f.id)).toEqual(['2026-12-30', '2026-12-29']);
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div), del = jest.fn();
  await act(async () => root.render(<ActivityLog cardioSessions={[]} history={[]} shooting={[]} stretchLog={log} onDelete={del}/>));
  expect(div.querySelectorAll('.engine-entry')).toHaveLength(2);
  expect(div.querySelector('[aria-label^="Edit Stretch"]')).toBeNull();
  await act(async () => div.querySelector('[aria-label^="Delete Stretch"]').click());
  expect(del.mock.calls[0][0]).toMatchObject({ kind: 'stretch', id: '2026-12-30' });
  await act(async () => root.unmount()); div.remove();
});
