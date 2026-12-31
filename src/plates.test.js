import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { PLATES, BAR_WEIGHT, platesPerSide, eachSideText, BarbellPlates, DumbbellPair, WeightStack, WeightVisual } from './plates';

describe('platesPerSide', () => {
  test.each([
    [105, [25, 5]],
    [115, [35]],
    [135, [45]],
    [225, [45, 45]],
    [185, [45, 25]],
    [95, [25]],
    [100, [25, 2.5]],
    [315, [45, 45, 45]],
    [155, [45, 10]],
    [50, [2.5]],
  ])('%p lb loads %p per side', (total, expected) => {
    const result = platesPerSide(total);
    expect(result.perSide).toEqual(expected);
    expect(result.loaded).toBe(total);
    expect(result.remainder).toBe(0);
    expect(result.belowBar).toBe(false);
  });

  test('constants', () => {
    expect(PLATES).toEqual([45, 35, 25, 10, 5, 2.5]);
    expect(BAR_WEIGHT).toBe(45);
  });

  test('47 cannot be loaded: 2 lb remainder', () => {
    expect(platesPerSide(47)).toEqual({ perSide: [], loaded: 45, remainder: 2, belowBar: false });
  });

  test('102 loads 100 with 2 lb left over', () => {
    expect(platesPerSide(102)).toEqual({ perSide: [25, 2.5], loaded: 100, remainder: 2, belowBar: false });
  });

  test('empty bar and below the bar', () => {
    expect(platesPerSide(45)).toEqual({ perSide: [], loaded: 45, remainder: 0, belowBar: false });
    expect(platesPerSide(30)).toEqual({ perSide: [], loaded: 45, remainder: 0, belowBar: true });
  });

  test('custom bar weight', () => {
    expect(platesPerSide(65, 35).perSide).toEqual([10, 5]);
    expect(platesPerSide(30, 35).belowBar).toBe(true);
  });

  test('plates are always heaviest first', () => {
    for (let total = 45; total <= 600; total += 2.5) {
      const { perSide } = platesPerSide(total);
      expect([...perSide].sort((a, b) => b - a)).toEqual(perSide);
    }
  });

  test('bad input falls back to the empty bar', () => {
    expect(platesPerSide(undefined).perSide).toEqual([]);
    expect(platesPerSide('abc').belowBar).toBe(false);
    expect(platesPerSide('135').perSide).toEqual([45]);
  });
});

describe('eachSideText', () => {
  test('readable loading lines', () => {
    expect(eachSideText(105)).toBe('Each side: 25 + 5');
    expect(eachSideText(135)).toBe('Each side: 45');
    expect(eachSideText(225)).toBe('Each side: 45 + 45');
    expect(eachSideText(100)).toBe('Each side: 25 + 2.5');
    expect(eachSideText(45)).toBe('Empty bar — no plates');
  });
  test('hints when the weight cannot be loaded exactly', () => {
    expect(eachSideText(47)).toBe("Empty bar — no plates (2 lb can't be loaded — use 45)");
    expect(eachSideText(102)).toBe("Each side: 25 + 2.5 (2 lb can't be loaded — use 100)");
  });
  test('below the bar', () => {
    expect(eachSideText(30)).toMatch(/Lighter than the 45 lb bar/);
  });
});

let div, root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  jest.useFakeTimers();
  div = document.createElement('div');
  div.className = 'engine-app';
  document.body.appendChild(div);
  root = createRoot(div);
});
afterEach(() => {
  act(() => root.unmount());
  div.remove();
  jest.useRealTimers();
});
const render = el => act(() => root.render(el));
const plates = side => [...div.querySelectorAll(`.plate-loaded .plate-plate[data-side="${side}"]`)];
const plateX = g => Number(g.querySelector('rect').getAttribute('x'));

describe('BarbellPlates', () => {
  test('105 lb: labels, aria-label and mirrored plates', () => {
    render(<BarbellPlates total={105} label="Back squat" />);
    const svg = div.querySelector('svg[role="img"]');
    expect(svg.getAttribute('aria-label')).toBe('Barbell loaded to 105 lb: each side 25 and 5');
    expect(div.textContent).toContain('Each side: 25 + 5');
    expect(div.textContent).toContain('105 lb');
    expect(div.textContent).toContain('Back squat');
    expect(div.querySelectorAll('.plate-loaded .plate-plate')).toHaveLength(4);
    expect(plates('left').map(g => g.dataset.weight)).toEqual(['25', '5']);
    expect(plates('right').map(g => g.dataset.weight)).toEqual(['25', '5']);
    const labels = [...div.querySelectorAll('.plate-weight-label')].map(t => t.textContent);
    expect(labels.sort()).toEqual(['25', '25', '5', '5']);
  });

  test('heaviest plate sits closest to the centre on both sides, mirrored', () => {
    render(<BarbellPlates total={185} />);
    const left = plates('left');
    const right = plates('right');
    expect(left.map(g => g.dataset.weight)).toEqual(['45', '25']);
    // Left side: heavier plate is further right (closer to centre); right side: further left.
    expect(plateX(left[0])).toBeGreaterThan(plateX(left[1]));
    expect(plateX(right[0])).toBeLessThan(plateX(right[1]));
    // Mirror image around the centre of the 360-wide drawing.
    left.forEach((g, i) => {
      const w = Number(g.querySelector('rect').getAttribute('width'));
      expect(plateX(g) + w).toBeCloseTo(360 - plateX(right[i]), 5);
    });
    // Plates drawn roughly to scale: the 45 is taller than the 25.
    const h = g => Number(g.querySelector('rect').getAttribute('height'));
    expect(h(left[0])).toBeGreaterThan(h(left[1]));
  });

  test('empty bar and 225', () => {
    render(<BarbellPlates total={45} />);
    expect(div.querySelectorAll('.plate-plate')).toHaveLength(0);
    expect(div.querySelector('svg').getAttribute('aria-label')).toBe('Barbell loaded to 45 lb: empty bar, no plates');
    expect(div.textContent).toContain('Empty bar — no plates');
    render(<BarbellPlates total={225} />);
    expect(div.querySelectorAll('.plate-loaded .plate-plate')).toHaveLength(4);
    expect(div.querySelector('svg').getAttribute('aria-label')).toBe('Barbell loaded to 225 lb: each side 45 and 45');
  });

  test('changing total slides new plates on and old plates off', () => {
    render(<BarbellPlates total={135} />);
    expect(div.querySelectorAll('.plate-in-left, .plate-in-right')).toHaveLength(0);
    render(<BarbellPlates total={185} />);
    expect(div.querySelectorAll('.plate-in-left')).toHaveLength(1);
    expect(div.querySelectorAll('.plate-in-right')).toHaveLength(1);
    expect(div.querySelector('.plate-in-left').dataset.weight).toBe('25');
    render(<BarbellPlates total={135} />);
    expect(div.querySelectorAll('.plate-out-left, .plate-out-right')).toHaveLength(2);
    act(() => { jest.advanceTimersByTime(300); });
    expect(div.querySelectorAll('.plate-out-left, .plate-out-right')).toHaveLength(0);
    expect(div.querySelectorAll('.plate-loaded .plate-plate')).toHaveLength(2);
  });

  test('no slide animation when the app turns motion off', () => {
    div.setAttribute('data-motion', 'off');
    render(<BarbellPlates total={135} />);
    render(<BarbellPlates total={185} />);
    expect(div.querySelectorAll('.plate-in-left, .plate-in-right')).toHaveLength(0);
    render(<BarbellPlates total={95} />);
    expect(div.querySelectorAll('.plate-out-left, .plate-out-right')).toHaveLength(0);
    expect(plates('left').map(g => g.dataset.weight)).toEqual(['25']);
  });
});

describe('DumbbellPair', () => {
  test('two labelled dumbbells', () => {
    render(<DumbbellPair perHand={25} />);
    expect(div.querySelector('[role="img"]').getAttribute('aria-label')).toBe('Two 25 lb dumbbells, one in each hand');
    expect([...div.querySelectorAll('.plate-db-label')].map(s => s.textContent)).toEqual(['25 lb', '25 lb']);
    expect(div.querySelectorAll('.plate-db-svg')).toHaveLength(2);
    expect(div.textContent).toContain('25 lb each hand');
    expect(div.querySelectorAll('.plate-pop')).toHaveLength(0);
    render(<DumbbellPair perHand={30} />);
    expect(div.textContent).toContain('30 lb each hand');
    expect(div.querySelectorAll('.plate-pop').length).toBeGreaterThan(0);
  });
});

describe('WeightStack', () => {
  test('pin at today\'s weight with lifted plates highlighted', () => {
    render(<WeightStack weight={120} />);
    expect(div.querySelector('svg').getAttribute('aria-label')).toBe('Weight stack with the pin at 120 lb');
    expect(div.textContent).toContain('Pin at 120 lb');
    const rows = [...div.querySelectorAll('.plate-stack-row')];
    expect(rows).toHaveLength(10);
    const weights = rows.map(r => Number(r.dataset.weight));
    expect(weights).toContain(120);
    expect(weights).toEqual([...weights].sort((a, b) => a - b));
    rows.forEach(r => expect(r.classList.contains('plate-stack-lifted')).toBe(Number(r.dataset.weight) <= 120));
    const pinRow = Number(div.querySelector('.plate-pin').dataset.row);
    expect(weights[pinRow]).toBe(120);
  });

  test('pin moves within the window and clamps at the ends', () => {
    render(<WeightStack weight={120} />);
    const before = div.querySelector('.plate-pin').style.transform;
    render(<WeightStack weight={125} />);
    expect(div.querySelector('.plate-pin').style.transform).not.toBe(before);
    render(<WeightStack weight={5} />);
    expect(Number(div.querySelector('.plate-stack-row').dataset.weight)).toBe(5);
    render(<WeightStack weight={500} step={10} max={200} />);
    expect(div.textContent).toContain('Pin at 200 lb');
    const rows = [...div.querySelectorAll('.plate-stack-row')];
    expect(Number(rows[rows.length - 1].dataset.weight)).toBe(200);
  });

  test('rounds to the nearest plate', () => {
    render(<WeightStack weight={122} />);
    expect(div.textContent).toContain('Pin at 120 lb');
    expect(div.textContent).toContain('Closest plate to 122 lb');
  });
});

describe('WeightVisual', () => {
  test('switches on kind', () => {
    render(<WeightVisual kind="barbell" weight={135} />);
    expect(div.querySelector('.plate-barbell')).toBeTruthy();
    render(<WeightVisual kind="dumbbell" weight={40} />);
    expect(div.textContent).toContain('40 lb each hand');
    render(<WeightVisual kind="stack" weight={90} />);
    expect(div.textContent).toContain('Pin at 90 lb');
    render(<WeightVisual kind="bodyweight" weight={0} />);
    expect(div.textContent).toBe('Bodyweight');
    render(<WeightVisual kind="barbell" weight={95} bar={35} />);
    expect(div.textContent).toContain('Each side: 25 + 5');
  });
});

test('a short stack keeps the pin in the middle', () => {
  const d = document.createElement('div'); document.body.appendChild(d);
  const r = require('react-dom/client').createRoot(d);
  require('react').act(() => r.render(<WeightVisual kind="stack" weight={50} rows={5}/>));
  expect([...d.querySelectorAll('.plate-stack-row')].map(x => Number(x.dataset.weight))).toEqual([40, 45, 50, 55, 60]);
  require('react').act(() => r.unmount()); d.remove();
});
