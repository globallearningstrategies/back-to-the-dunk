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
  const root = createRoot(div), exit = jest.fn();
  const H = () => { const [flow, setFlow] = useState(() => stretchFlow({ kind: 'upper' })); return <StretchFlow flow={flow} setFlow={setFlow} onExit={exit}/>; };
  const click = async t => { const b = [...div.querySelectorAll('button')].find(x => x.textContent.startsWith(t)); expect(b).toBeTruthy(); await act(async () => b.click()); };
  await act(async () => root.render(<H/>));
  expect(div.textContent).toContain('Skip any stretch that hurts it');
  await click('Start stretching'); expect(div.textContent).toContain('Stretch 1 of 3');
  await click('Pause'); expect(div.textContent).toContain('Paused'); await click('Resume');
  await click('Next stretch'); await click('Next stretch'); expect(div.textContent).toContain('Cross-body');
  await click('Finish'); expect(div.textContent).toContain('Stretching done');
  await click('Finish'); expect(exit).toHaveBeenCalled();
  await act(async () => root.unmount()); div.remove();
});
