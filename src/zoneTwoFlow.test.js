import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ZoneTwoFlow, zoneTwoFlow, zoneTwoLive, zoneTwoStarted } from './ZoneTwoFlow';

test('an untouched walk offer expires the next day; a started walk never does', () => {
  const offer = zoneTwoFlow({ speed: 3.7, incline: 0 });
  expect(offer).toMatchObject({ speed: 3.7, incline: 0, minutes: 30 });
  expect(zoneTwoLive(offer)).toBe(true);
  expect(zoneTwoLive(offer, Date.now() + 26 * 3600000)).toBe(false);
  const started = { ...offer, timer: { elapsed: 0, startedAt: Date.now() } };
  expect(zoneTwoStarted(started)).toBe(true);
  expect(zoneTwoLive(started, Date.now() + 26 * 3600000)).toBe(true);
});

test('a walk tracked elsewhere can just be logged, before or after the timer starts', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  window.scrollTo = () => {};
  const div = document.createElement('div'); document.body.appendChild(div);
  const root = createRoot(div), save = jest.fn();
  const H = () => { const [flow, setFlow] = useState(() => zoneTwoFlow({ speed: 4, incline: 0, at: new Date() })); return <ZoneTwoFlow flow={flow} setFlow={setFlow} onSave={save} onExit={() => {}}/>; };
  const click = async t => { const b = [...div.querySelectorAll('button')].find(x => x.textContent.startsWith(t)); expect(b).toBeTruthy(); await act(async () => b.click()); };
  await act(async () => root.render(<H/>));
  await click('Just log it'); await click('45 min'); await click('Save 45 min walk');
  expect(save.mock.calls[0][0]).toMatchObject({ duration: 45, speed: 4, incline: 0, miles: '3.00', pace: 'brisk' });
  await click('Back'); await click('Start 30 min walk');
  await click('Just log it');
  const input = div.querySelector('input[aria-label="Minutes walked"]');
  const type = v => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, v); input.dispatchEvent(new Event('input', { bubbles: true })); });
  await type('');
  expect([...div.querySelectorAll('button')].find(b => b.textContent === 'Save walk').disabled).toBe(true);
  await type('24'); await click('Save 24 min walk');
  expect(save.mock.calls[1][0].duration).toBe(24);
  await act(async () => root.unmount()); div.remove();
});
