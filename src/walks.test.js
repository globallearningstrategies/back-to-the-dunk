import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { normalizeAll, engineLoadOf, engineModel, BRISK_WALK } from './model';
import { WalkLogger } from './logging';
import { lastTreadmill } from './aerobic';
import { buildFeed } from './ActivityLog';

const row = (id, pace, duration = 45) => ({ id, session_name: 'Treadmill Walk', logged_at: '2026-11-17T08:00:00Z',
  exercises: [{ name: `${pace === 'brisk' ? 'Brisk · ' : ''}${duration} min`, duration, pace }] });

test('brisk walks earn full Engine credit at effort 4; easy and older walks keep half credit at effort 3', () => {
  const [brisk, easy, legacy] = normalizeAll([], [row(1, 'brisk'), row(2, 'easy'), { ...row(3), exercises: [{ duration: 45 }] }]);
  expect(brisk).toMatchObject({ type: 'walk', pace: 'brisk', rpe: BRISK_WALK.rpe });
  expect(engineLoadOf(brisk)).toBe(45 * 4);
  expect(engineLoadOf(easy)).toBe(45 * 0.5 * 3);
  expect(engineLoadOf(legacy)).toBe(45 * 0.5 * 3);
  const asOf = new Date('2026-11-17T20:00:00Z');
  expect(engineModel([brisk], asOf).score).toBeGreaterThan(engineModel([easy], asOf).score * 2.5);
});

test('the activity log names brisk walks', () => {
  const feed = buildFeed([], [row(1, 'brisk'), row(2, 'easy')], {});
  expect(feed.map(f => f.title).sort()).toEqual(['Walk', 'Zone 2 walk']);
  expect(feed.find(f => f.title === 'Zone 2 walk').detail).toBe('45 min');
});

describe('walk logger', () => {
  let root, div;
  const flush = async fn => act(async () => { if (fn) fn(); await Promise.resolve(); });
  beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; div = document.createElement('div'); document.body.appendChild(div); root = createRoot(div); });
  afterEach(async () => { await flush(() => root.unmount()); div.remove(); });
  const click = async label => { const b = [...div.querySelectorAll('button')].find(x => x.textContent.trim() === label || x.textContent.startsWith(label)); expect(b).toBeTruthy(); await flush(() => b.click()); };

  test('opens on brisk pace, explains the talk test, previews credit and saves the pace', async () => {
    const save = jest.fn();
    await flush(() => root.render(<WalkLogger state={{ open: true, pace: 'brisk' }} onClose={() => {}} onSave={save}/>));
    expect(div.textContent).toContain('Log a zone 2 walk');
    expect(div.textContent).toContain('you couldn’t sing');
    await click('Log zone 2 walk');
    expect(save).not.toHaveBeenCalled();
    expect(div.querySelector('[role="alert"]').textContent).toContain('minutes');
    await click('45 min');
    expect(div.textContent).toContain('Adds about +4.3');
    await click('Log zone 2 walk');
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ duration: '45', pace: 'brisk' }));
  });

  test('switching to easy changes the credit and the saved pace', async () => {
    const save = jest.fn();
    await flush(() => root.render(<WalkLogger state={{ open: true, pace: 'brisk' }} onClose={() => {}} onSave={save}/>));
    await click('45 min');
    await flush(() => div.querySelector('[role="radio"][aria-checked="false"]').click());
    expect(div.textContent).toContain('Adds about +1.6');
    await click('Log walk');
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ pace: 'easy' }));
  });

  test('a new zone 2 walk starts from the last zone 2 treadmill setting', async () => {
    const walk = (at, pace, speed, incline) => ({ session_name: 'Treadmill Walk', logged_at: at, exercises: [{ pace, speed, incline, duration: 30 }] });
    expect(lastTreadmill([walk('2026-12-20T12:00:00Z', 'brisk', 0, 0)])).toBe(null);
    const last = lastTreadmill([walk('2026-12-30T12:00:00Z', 'easy', 2.5, 0), walk('2026-12-29T12:00:00Z', 'brisk', 0, 0), walk('2026-12-28T12:00:00Z', 'brisk', 3.7, 0), walk('2026-12-01T12:00:00Z', 'brisk', 3.2, 10)]);
    expect(last).toMatchObject({ speed: 3.7, incline: 0 });
    const save = jest.fn();
    await flush(() => root.render(<WalkLogger state={{ open: true, pace: 'brisk' }} treadmill={last} onClose={() => {}} onSave={save}/>));
    expect(div.textContent).toContain('Last time: 3.7 mph, 0% incline');
    await click('30 min'); await click('Log zone 2 walk');
    expect(save.mock.calls[0][0]).toMatchObject({ speed: '3.7', incline: '0' });
    await flush(() => div.querySelectorAll('[role="radio"]')[0].click()); // easy walks don't inherit it
    await click('Log walk');
    expect(save.mock.calls[1][0]).toMatchObject({ speed: '', incline: '' });
    await flush(() => div.querySelectorAll('[role="radio"]')[1].click());
    await click('Not on a treadmill? Clear these'); await click('Log zone 2 walk');
    expect(save.mock.calls[2][0]).toMatchObject({ speed: '', incline: '' });
  });
});
