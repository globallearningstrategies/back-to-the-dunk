import { zoneTwoFlow, zoneTwoLive, zoneTwoStarted } from './ZoneTwoFlow';

test('an untouched walk offer expires the next day; a started walk never does', () => {
  const offer = zoneTwoFlow({ speed: 3.7, incline: 0 });
  expect(offer).toMatchObject({ speed: 3.7, incline: 0, minutes: 30 });
  expect(zoneTwoLive(offer)).toBe(true);
  expect(zoneTwoLive(offer, Date.now() + 26 * 3600000)).toBe(false);
  const started = { ...offer, timer: { elapsed: 0, startedAt: Date.now() } };
  expect(zoneTwoStarted(started)).toBe(true);
  expect(zoneTwoLive(started, Date.now() + 26 * 3600000)).toBe(true);
});
