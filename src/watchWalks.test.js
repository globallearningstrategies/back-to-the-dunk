import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { WatchWalkSetup, mergeWatchWalks, walkUrl } from './WatchWalks';

const walk = (id, at, apple) => ({ id, session_name: 'Treadmill Walk', logged_at: at, exercises: [{ duration: 30, ...(apple ? { apple } : {}) }] });
const since = new Date('2027-01-01T00:00:00Z');

test('new watch walks are added, and ones replaced by an app entry are dropped', () => {
  const lift = { id: 9, session_name: 'Legs A', logged_at: '2027-01-02T09:00:00Z', exercises: [] };
  const old = walk(1, '2026-12-20T10:00:00Z', { auto: true }), mine = walk(2, '2027-01-02T10:00:00Z');
  const history = [mine, lift, old];
  const watch = walk(3, '2027-01-02T12:00:00Z', { auto: true });
  const added = mergeWatchWalks(history, [mine, watch], since);
  expect(added.map(r => r.id)).toEqual([3, 2, 9, 1]);
  const linked = walk(4, '2027-01-02T12:01:00Z', { start: 'x' });
  expect(mergeWatchWalks([linked, ...added], [mine, linked], since).map(r => r.id)).toEqual([4, 2, 9, 1]);
  expect(mergeWatchWalks(history, [mine], since)).toBe(history);
});

test('setup shows each link until it has worked', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const key = 'a'.repeat(48), row = { key, start_seen_at: null, end_seen_at: null };
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { ...row } }), insert: jest.fn() };
  const writeText = jest.fn(async () => {}); Object.assign(navigator, { clipboard: { writeText } });
  const div = document.createElement('div'); document.body.appendChild(div); const root = createRoot(div);
  const render = k => act(async () => { root.render(<WatchWalkSetup key={k} client={{ from: () => q }} userId="u" onClose={() => {}}/>); });
  await render(1);
  await act(async () => document.querySelector('[aria-label="Copy link: 1. Walk starts"]').click());
  expect(writeText).toHaveBeenCalledWith(walkUrl(key, 'start'));
  row.start_seen_at = 'x'; await render(2);
  expect(document.querySelector('[aria-label="1. Walk starts"]').textContent).toBe('✓ 1. Walk startsWorking.');
  row.end_seen_at = 'x'; await render(3);
  expect(document.body.textContent).toContain('All set ✓');
  await act(async () => root.unmount()); div.remove();
});
