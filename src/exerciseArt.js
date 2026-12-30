import React, { useEffect, useMemo, useState } from 'react';

/* Moving stick-figure drawings of every plan exercise, so you know which
   machine to look for and what the movement looks like. Each drawing is a
   side view: the equipment (static, grey), a faint "other end" ghost, and the
   figure moving between start (A) and finish (B). Poses are a few points
   (hip, torso angle, ankle, hand, optional elbow); legs and arms are solved
   with two-joint IK so limbs keep their length while moving. */

const LEN = { torso: 38, thigh: 30, shin: 29, ua: 22, fa: 20, foot: 11, head: 12 };
const rad = d => d * Math.PI / 180;
const dir = (d, l) => [Math.cos(rad(d)) * l, Math.sin(rad(d)) * l];
const add = (p, v) => [p[0] + v[0], p[1] + v[1]];
const lerp = (a, b, t) => a + (b - a) * t;
const lerpP = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const lerpAng = (a, b, t) => { let d = ((b - a + 540) % 360) - 180; return a + d * t; };

// Two-joint IK: base → joint → end, bending to side `s` (−1 / +1).
function ik(base, target, a, b, s = -1) {
  const dx = target[0] - base[0], dy = target[1] - base[1];
  const d = Math.max(Math.abs(a - b) + 0.01, Math.min(a + b - 0.01, Math.hypot(dx, dy)));
  const beta = Math.atan2(dy, dx);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  const joint = [base[0] + a * Math.cos(beta + s * alpha), base[1] + a * Math.sin(beta + s * alpha)];
  const ang = Math.atan2(target[1] - joint[1], target[0] - joint[0]);
  const end = [joint[0] + b * Math.cos(ang), joint[1] + b * Math.sin(ang)];
  return [joint, end];
}

export function solve(p) {
  const hip = p.hip;
  const torso = p.sh ? Math.atan2(p.sh[1] - hip[1], p.sh[0] - hip[0]) * 180 / Math.PI : p.torso;
  const sh = p.sh || add(hip, dir(torso, LEN.torso));
  const head = add(sh, dir(torso + (p.tilt || 0), LEN.head));
  const leg = (ank, s, foot) => { const [kn, an] = ik(hip, ank, LEN.thigh, LEN.shin, s); return { kn, an, toe: add(an, dir(foot ?? 0, LEN.foot)) }; };
  const arm = (hand, el, s) => el ? { el, ha: hand } : (() => { const [e, h] = ik(sh, hand, LEN.ua, LEN.fa, s); return { el: e, ha: h }; })();
  const j = { hip, sh, head, torso, flip: p.flip, front: p.front, ...leg(p.ank, p.knee ?? -1, p.foot) };
  const a1 = arm(p.hand, p.el, p.elbow ?? 1); j.el = a1.el; j.ha = a1.ha;
  if (p.ank2) { const l2 = leg(p.ank2, p.knee2 ?? -1, p.foot2); j.kn2 = l2.kn; j.an2 = l2.an; j.toe2 = l2.toe; }
  if (p.hand2) { const a2 = arm(p.hand2, p.el2, p.elbow2 ?? 1); j.el2 = a2.el; j.ha2 = a2.ha; }
  return j;
}

function mix(A, B, t) {
  const out = {};
  for (const k of Object.keys(A)) {
    const a = A[k], b = B[k] ?? a;
    out[k] = Array.isArray(a) ? lerpP(a, b, t) : typeof a === 'number' ? (k === 'torso' || k === 'foot' || k === 'foot2' || k === 'tilt' ? lerpAng(a, b, t) : lerp(a, b, t)) : a;
  }
  return out;
}

/* ---------- Equipment pieces (viewBox 0 -24 200 160, floor at y 132) ---------- */
const floor = { t: 'line', a: [6, 133], b: [194, 133], cls: 'xa-floor' };
const benchFlat = (x1, x2, y) => [{ t: 'rect', x: x1, y, w: x2 - x1, h: 7, r: 3 }, { t: 'line', a: [x1 + 6, y + 7], b: [x1 + 6, 132] }, { t: 'line', a: [x2 - 6, y + 7], b: [x2 - 6, 132] }];
const plate = (at, off = [0, 0], r = 12) => ({ t: 'plate', at, off, r });
const db = (at, off = [0, 0]) => ({ t: 'db', at, off });
const cable = (from, at = 'ha') => ({ t: 'cable', from, at });
const pad = (at, off = [0, 0], r = 6) => ({ t: 'pad', at, off, r });

const STAND = { hip: [100, 73], torso: -90, ank: [101, 131.5], hand: [102, 76], elbow: 1 };
const squatTop = { hip: [100, 73], torso: -90, ank: [102, 131.5], hand: [94, 37], elbow: -1 };
const squatBot = { hip: [80, 100], torso: -58, ank: [102, 131.5], hand: [95, 70], elbow: -1 };
const benchPose = (hand, el) => ({ hip: [118, 92], torso: 180, ank: [142, 131.5], hand, el });

export const DRAWINGS = {
  // Stretches (StretchFlow.js)
  sthip: { find: 'Open floor and something soft under your knee.',
    A: { hip: [94, 101], torso: -90, ank: [126, 131.5], ank2: [58, 129], foot2: 180, knee2: -1, hand: [114, 94] }, B: { hip: [103, 104], torso: -93, ank: [126, 131.5], ank2: [58, 129], foot2: 180, knee2: -1, hand: [122, 100] }, gear: [floor] },
  stham: { find: 'A bench or a low step.',
    A: { hip: [84, 73], torso: -88, ank: [138, 97], foot: -80, ank2: [84, 131.5], hand: [104, 76] }, B: { hip: [82, 74], torso: -48, ank: [138, 97], foot: -80, ank2: [84, 131.5], hand: [130, 78] },
    gear: [floor, { t: 'rect', x: 124, y: 104, w: 50, h: 7, r: 3 }, { t: 'line', a: [130, 111], b: [130, 132] }, { t: 'line', a: [168, 111], b: [168, 132] }] },
  stglute: { find: 'A bench to sit on.',
    A: { hip: [84, 98], torso: -90, ank: [112, 131.5], ank2: [116, 96], foot2: -10, knee2: -1, hand: [106, 88] }, B: { hip: [84, 98], torso: -58, ank: [112, 131.5], ank2: [116, 96], foot2: -10, knee2: -1, hand: [116, 90] },
    gear: [floor, { t: 'rect', x: 48, y: 103, w: 50, h: 7, r: 3 }, { t: 'line', a: [54, 110], b: [54, 132] }, { t: 'line', a: [92, 110], b: [92, 132] }] },
  stcalf: { find: 'A wall.',
    A: { hip: [90, 77], torso: -66, ank: [116, 131.5], ank2: [68, 131.5], hand: [147, 58] }, B: { hip: [98, 82], torso: -62, ank: [116, 131.5], ank2: [68, 131.5], hand: [147, 58] },
    gear: [floor, { t: 'line', a: [152, -14], b: [152, 132], cls: 'xa-thick' }] },
  stchest: { find: 'A door frame or a machine’s upright post.',
    A: { hip: [98, 74], torso: -90, ank: [112, 131.5], ank2: [86, 131.5], hand: [90, 22], el: [88, 42] }, B: { hip: [110, 76], torso: -88, ank: [122, 131.5], ank2: [86, 131.5], hand: [90, 22], el: [92, 42] },
    gear: [floor, { t: 'line', a: [84, -14], b: [84, 132], cls: 'xa-thick' }] },
  stshoulder: { find: 'Just you. (Drawing is from the front.)',
    A: { front: true, hip: [100, 73], torso: -90, ank: [92, 131.5], ank2: [108, 131.5], hand: [116, 76], el: [112, 56], hand2: [84, 76], el2: [88, 56] },
    B: { front: true, hip: [100, 73], torso: -90, ank: [92, 131.5], ank2: [108, 131.5], hand: [74, 44], el: [94, 44], hand2: [96, 42], el2: [82, 56] }, gear: [floor] },
  stlat: { find: 'A sturdy post or rack you can hold at waist height.',
    A: { hip: [90, 74], torso: -52, ank: [88, 131.5], hand: [148, 66] }, B: { hip: [72, 85], torso: -14, ank: [88, 131.5], hand: [148, 66] },
    gear: [floor, { t: 'line', a: [152, -14], b: [152, 132], cls: 'xa-thick' }] },
  squat: { find: 'A squat rack with a barbell on hooks at shoulder height.', A: squatTop, B: squatBot, gear: [floor, { t: 'line', a: [70, -10], b: [70, 132] }, { t: 'line', a: [134, -10], b: [134, 132] }], load: [plate('sh', [-4, -3])] },
  ssb: { find: 'A squat rack with the safety squat bar: a padded yoke with two handles that come forward.', A: squatTop, B: squatBot, gear: [floor, { t: 'line', a: [70, -10], b: [70, 132] }, { t: 'line', a: [134, -10], b: [134, 132] }], load: [plate('sh', [-4, -3]), { t: 'seg', at: 'sh', a: [0, -2], b: [16, 6] }] },
  smithsquat: { find: 'The Smith machine: a barbell locked inside two steel rails that only move up and down.', A: { ...squatTop, ank: [110, 131.5] }, B: { ...squatBot, hip: [88, 100], ank: [110, 131.5] }, gear: [floor, { t: 'line', a: [92, -20], b: [92, 132], cls: 'xa-rail' }, { t: 'line', a: [104, -20], b: [104, 132], cls: 'xa-rail' }], load: [plate('sh', [-2, -3])] },
  hack: { find: 'The hack squat: a big angled sled with shoulder pads and a back pad — you stand under it, facing out, feet on a tilted platform.',
    A: { hip: [90, 68], torso: -112, ank: [114, 122], foot: -40, hand: [80, 30], el: [74, 46] },
    B: { hip: [101, 96], torso: -112, ank: [114, 122], foot: -40, hand: [91, 58], el: [85, 74] },
    gear: [floor, { t: 'line', a: [60, 22], b: [96, 114], cls: 'xa-rail' }, { t: 'line', a: [108, 132], b: [132, 111], cls: 'xa-thick' }, { t: 'line', a: [96, 114], b: [96, 132] }],
    load: [{ t: 'backpad', from: 'hip', to: 'sh' }, pad('sh', [0, -2], 5)] },
  legpress: { find: 'The leg press: you sit reclined in a seat and push a big footplate up and away on a 45° sled.',
    A: { hip: [80, 95], torso: -152, ank: [104, 72], foot: -130, hand: [88, 100], el: [80, 100] },
    B: { hip: [80, 95], torso: -152, ank: [124, 55], foot: -130, hand: [88, 100], el: [80, 100] },
    gear: [floor, { t: 'line', a: [42, 78], b: [82, 104], cls: 'xa-thick' }, { t: 'line', a: [70, 108], b: [110, 108] }, { t: 'line', a: [80, 108], b: [80, 132] }, { t: 'line', a: [100, 108], b: [176, 44], cls: 'xa-rail' }],
    load: [{ t: 'plat', at: 'an', ang: 50, len: 36, off: [3, -3] }, plate('an', [10, -2], 9)] },
  bss: { find: 'A flat bench and a pair of dumbbells. Rear foot goes up on the bench behind you.',
    A: { hip: [100, 74], torso: -86, ank: [122, 131.5], ank2: [64, 99], foot2: 180, knee2: -1, hand: [102, 112], elbow: 1 },
    B: { hip: [96, 102], torso: -82, ank: [122, 131.5], ank2: [64, 99], foot2: 180, knee2: -1, hand: [100, 138], elbow: 1 },
    gear: [floor, ...benchFlat(30, 72, 101)], load: [db('ha')] },
  lunge: { find: 'Open floor space and a pair of dumbbells.',
    A: { hip: [100, 73], torso: -90, ank: [102, 131.5], ank2: [98, 131.5], hand: [101, 112] },
    B: { hip: [92, 100], torso: -86, ank: [114, 131.5], ank2: [66, 131.5], foot2: -10, hand: [94, 136] },
    gear: [floor], load: [db('ha')] },
  rdl: { find: 'A barbell — from a rack or loaded on the floor — or a pair of dumbbells.',
    A: { ...STAND, hand: [104, 77] }, B: { hip: [86, 72], torso: -14, ank: [104, 131.5], hand: [124, 101] }, gear: [floor], load: [plate('ha', [0, 0])] },
  dbrdl: { find: 'A pair of dumbbells from the rack.',
    A: { ...STAND, hand: [104, 77] }, B: { hip: [86, 72], torso: -14, ank: [104, 131.5], hand: [124, 101] }, gear: [floor], load: [db('ha')] },
  trapbar: { find: 'The trap bar (hex bar): a six-sided frame you stand inside, with handles at your sides.',
    A: { ...STAND, hand: [101, 77] }, B: { hip: [86, 94], torso: -42, ank: [102, 131.5], hand: [117, 110] }, gear: [floor], load: [plate('ha', [0, 6]), { t: 'seg', at: 'ha', a: [-22, 6], b: [22, 6] }] },
  hipthrust: { find: 'A flat bench against a wall, a barbell with a pad (or the hip thrust machine).',
    A: { hip: [94, 114], sh: [64, 90], ank: [122, 131.5], hand: [96, 106], el: [80, 104], tilt: -10 },
    B: { hip: [98, 88], sh: [64, 90], ank: [122, 131.5], hand: [100, 80], el: [84, 84], tilt: -10 },
    gear: [floor, ...benchFlat(30, 66, 93)], load: [plate('hip', [2, -8], 11)] },
  goodmorning: { find: 'A squat rack and a light barbell on your back.',
    A: squatTop, B: { hip: [86, 72], torso: -12, ank: [104, 131.5], hand: [118, 68], elbow: -1 }, gear: [floor], load: [plate('sh', [-4, -3], 10)] },
  legcurl: { find: 'The leg curl machine: a padded bench (lying or seated) with a roller pad behind your ankles.',
    A: { hip: [100, 90], torso: 180, flip: true, ank: [158, 92], foot: 90, hand: [46, 100], el: [56, 96] },
    B: { hip: [100, 90], torso: 180, flip: true, ank: [126, 60], foot: 0, knee: 1, hand: [46, 100], el: [56, 96] },
    gear: [floor, ...benchFlat(48, 140, 96)], load: [pad('an', [3, -4], 6), plate('an', [18, 8], 7)] },
  legext: { find: 'The leg extension: a seat with a roller pad in front of your shins.',
    A: { hip: [90, 98], torso: -96, ank: [112, 130], foot: 60, hand: [96, 104], el: [90, 104] },
    B: { hip: [90, 98], torso: -96, ank: [146, 96], foot: -20, hand: [96, 104], el: [90, 104] },
    gear: [floor, { t: 'rect', x: 72, y: 102, w: 44, h: 7, r: 3 }, { t: 'line', a: [74, 60], b: [74, 102], cls: 'xa-thick' }, { t: 'line', a: [90, 109], b: [90, 132] }],
    load: [pad('an', [2, -5], 6)] },
  backext: { find: 'The back extension (hyperextension) bench: a 45° pad for your hips and a foot plate.',
    A: { hip: [104, 84], torso: 68, ank: [62, 124], foot: 160, hand: [108, 108], el: [100, 104], tilt: 0 },
    B: { hip: [104, 84], torso: -42, ank: [62, 124], foot: 160, hand: [118, 68], el: [112, 76] },
    gear: [floor, { t: 'line', a: [94, 96], b: [112, 80], cls: 'xa-thick' }, { t: 'line', a: [56, 132], b: [72, 116], cls: 'xa-thick' }, { t: 'line', a: [70, 120], b: [104, 92] }] },
  backextm: { find: 'The seated back extension machine: a seat, a foot bar in front and a pad behind your upper back, with a weight stack and pin. The sticker on it says BACK EXTENSION.',
    A: { hip: [88, 100], torso: -64, ank: [134, 122], foot: -50, hand: [109, 68], el: [114, 84] }, B: { hip: [88, 100], torso: -128, ank: [134, 122], foot: -50, hand: [75, 64], el: [83, 80] },
    gear: [floor, { t: 'stack', x: 28, y: 88, w: 14, h: 44 }, { t: 'rect', x: 74, y: 105, w: 34, h: 7, r: 3 }, { t: 'line', a: [90, 112], b: [90, 132] }, { t: 'line', a: [75, 92], b: [77, 104], cls: 'xa-thick' }, { t: 'line', a: [146, 112], b: [136, 132], cls: 'xa-thick' }],
    load: [{ t: 'barline', from: [72, 106], at: 'sh' }, pad('sh', [-9, 4], 6)] },
  calf: { find: 'The standing calf raise: shoulder pads above you and a step block for the balls of your feet.',
    A: { hip: [100, 72], torso: -90, ank: [100, 126], foot: -18, hand: [106, 30], el: [112, 40] },
    B: { hip: [100, 64], torso: -90, ank: [100, 118], foot: 50, hand: [106, 22], el: [112, 32] },
    gear: [floor, { t: 'rect', x: 102, y: 125, w: 20, h: 8, r: 2 }, { t: 'line', a: [70, -14], b: [70, 132], cls: 'xa-rail' }], load: [pad('sh', [2, -3], 6)] },
  seatedcalf: { find: 'The seated calf raise: a seat with a pad that sits on top of your knees, toes on a block.',
    A: { hip: [84, 104], torso: -92, ank: [112, 126], foot: -18, hand: [108, 96], el: [96, 100] },
    B: { hip: [84, 104], torso: -92, ank: [112, 119], foot: 45, hand: [108, 89], el: [96, 94] },
    gear: [floor, { t: 'rect', x: 64, y: 106, w: 32, h: 7, r: 3 }, { t: 'line', a: [80, 113], b: [80, 132] }, { t: 'rect', x: 114, y: 125, w: 18, h: 8, r: 2 }], load: [pad('kn', [0, -6], 6)] },
  bench: { find: 'A flat bench inside a rack with a barbell on hooks above your face.',
    A: benchPose([82, 50], [81, 71]), B: benchPose([86, 78], [80, 98]), gear: [floor, ...benchFlat(56, 130, 96), { t: 'line', a: [70, 40], b: [70, 132] }], load: [plate('ha')] },
  chestpress: { find: 'The chest press machine: a seat with an upright back pad and two handles at chest height that you push forward. It has a weight stack with a pin.',
    A: { hip: [92, 102], torso: -90, ank: [122, 131.5], hand: [114, 66], elbow: 1 }, B: { hip: [92, 102], torso: -90, ank: [122, 131.5], hand: [134, 66] },
    gear: [floor, { t: 'stack', x: 52, y: 88, w: 14, h: 44 }, { t: 'line', a: [70, 20], b: [70, 132] }, { t: 'line', a: [70, 20], b: [148, 20] }, { t: 'rect', x: 74, y: 105, w: 36, h: 7, r: 3 }, { t: 'line', a: [82, 58], b: [82, 104], cls: 'xa-thick' }, { t: 'line', a: [92, 112], b: [92, 132] }],
    load: [{ t: 'barline', from: [146, 22], at: 'ha' }, { t: 'seg', at: 'ha', a: [0, -5], b: [0, 5] }] },
  leverchest: { find: 'A plate-loaded chest press: a seat and back pad with two separate arms that swing forward, each with a peg for plates near the bottom (the Nautilus Leverage or Hammer Strength chest press). The sticker on it says CHEST PRESS.',
    A: { hip: [92, 102], torso: -90, ank: [122, 131.5], hand: [114, 66], elbow: 1 }, B: { hip: [92, 102], torso: -90, ank: [122, 131.5], hand: [134, 66] },
    gear: [floor, { t: 'rect', x: 74, y: 105, w: 36, h: 7, r: 3 }, { t: 'line', a: [82, 58], b: [82, 104], cls: 'xa-thick' }, { t: 'line', a: [92, 112], b: [92, 132] }, { t: 'line', a: [80, 132], b: [150, 132], cls: 'xa-rail' }, { t: 'line', a: [146, 132], b: [146, 118] }],
    load: [{ t: 'barline', from: [146, 118], at: 'ha' }, { t: 'seg', at: 'ha', a: [0, -5], b: [0, 5] }, plate('xy', [146, 112], 11)] },
  inclinem: { find: 'The seated incline press machine: a leaned-back seat with two handles in front of your chest that you push up and forward. The sticker on it says INCLINE PRESS.',
    A: { hip: [96, 102], torso: -115, ank: [126, 131.5], hand: [102, 62], el: [92, 82] }, B: { hip: [96, 102], torso: -115, ank: [126, 131.5], hand: [106, 35] },
    gear: [floor, { t: 'stack', x: 34, y: 88, w: 14, h: 44 }, { t: 'line', a: [52, 18], b: [52, 132] }, { t: 'rect', x: 80, y: 105, w: 34, h: 7, r: 3 }, { t: 'line', a: [68, 62], b: [86, 103], cls: 'xa-thick' }, { t: 'line', a: [96, 112], b: [96, 132] }],
    load: [{ t: 'barline', from: [52, 20], at: 'ha' }, { t: 'seg', at: 'ha', a: [-3, -4], b: [3, 4] }] },
  dbbench: { find: 'A flat bench and a pair of dumbbells.', A: benchPose([82, 50], [81, 71]), B: benchPose([86, 80], [78, 100]), gear: [floor, ...benchFlat(56, 130, 96)], load: [db('ha')] },
  incline: { find: 'An adjustable bench set to about 30° (two or three notches up) and a pair of dumbbells.',
    A: { hip: [114, 100], torso: 205, ank: [142, 131.5], hand: [86, 44], el: [84, 64] }, B: { hip: [114, 100], torso: 205, ank: [142, 131.5], hand: [88, 74], el: [78, 94] },
    gear: [floor, { t: 'line', a: [60, 76], b: [116, 104], cls: 'xa-thick' }, { t: 'line', a: [100, 104], b: [100, 132] }], load: [db('ha')] },
  inclinebb: { find: 'The incline bench press station: a bench angled up with a barbell on hooks above.',
    A: { hip: [114, 100], torso: 205, ank: [142, 131.5], hand: [86, 44], el: [84, 64] }, B: { hip: [114, 100], torso: 205, ank: [142, 131.5], hand: [90, 72], el: [78, 94] },
    gear: [floor, { t: 'line', a: [60, 76], b: [116, 104], cls: 'xa-thick' }, { t: 'line', a: [100, 104], b: [100, 132] }, { t: 'line', a: [66, 30], b: [66, 132] }], load: [plate('ha')] },
  floorpress: { find: 'A barbell in a rack set low (or dumbbells) — you lie on the floor.',
    A: { hip: [120, 124], torso: 180, ank: [150, 131.5], hand: [84, 82], el: [83, 103] }, B: { hip: [120, 124], torso: 180, ank: [150, 131.5], hand: [86, 104], el: [80, 128] },
    gear: [floor], load: [plate('ha')] },
  closegrip: { find: 'A flat bench in a rack with a barbell — hands just shoulder-width apart.', A: benchPose([82, 50], [81, 71]), B: benchPose([88, 78], [90, 98]), gear: [floor, ...benchFlat(56, 130, 96)], load: [plate('ha')] },
  ohp: { find: 'A squat rack with the barbell at collarbone height. Stand up with it and step back.',
    A: { ...STAND, hand: [106, 38], el: [106, 54] }, B: { ...STAND, hand: [100, -6], el: [101, 15] }, gear: [floor], load: [plate('ha')] },
  dbohp: { find: 'An adjustable bench set upright (back pad vertical) and a pair of dumbbells.',
    A: { hip: [100, 100], torso: -90, ank: [126, 131.5], hand: [108, 60], el: [106, 78] }, B: { hip: [100, 100], torso: -90, ank: [126, 131.5], hand: [102, 22], el: [104, 42] },
    gear: [floor, { t: 'rect', x: 80, y: 103, w: 34, h: 7, r: 3 }, { t: 'line', a: [92, 50], b: [92, 103], cls: 'xa-thick' }, { t: 'line', a: [96, 110], b: [96, 132] }], load: [db('ha')] },
  ohpm: { find: 'The seated overhead press machine: an upright seat with two handles just above your shoulders and a weight stack with a pin. The sticker on it says OVERHEAD PRESS.',
    A: { hip: [100, 100], torso: -90, ank: [126, 131.5], hand: [110, 58], el: [108, 78] }, B: { hip: [100, 100], torso: -90, ank: [126, 131.5], hand: [104, 21], el: [105, 41] },
    gear: [floor, { t: 'stack', x: 46, y: 88, w: 14, h: 44 }, { t: 'line', a: [66, 44], b: [66, 132] }, { t: 'rect', x: 80, y: 103, w: 34, h: 7, r: 3 }, { t: 'line', a: [91, 58], b: [91, 103], cls: 'xa-thick' }, { t: 'line', a: [96, 110], b: [96, 132] }],
    load: [{ t: 'barline', from: [66, 46], at: 'ha' }, { t: 'seg', at: 'ha', a: [-5, 0], b: [5, 0] }] },
  landmine: { find: 'The landmine: a barbell with one end in a floor swivel (or jammed in a corner). Plates go on the other end.',
    A: { hip: [98, 92], torso: -86, ank: [124, 131.5], ank2: [62, 131.5], foot2: 180, knee2: 1, hand: [110, 58], el: [104, 76] },
    B: { hip: [98, 92], torso: -86, ank: [124, 131.5], ank2: [62, 131.5], foot2: 180, knee2: 1, hand: [138, 24], el: [124, 40] },
    gear: [floor], load: [{ t: 'barline', from: [24, 130], at: 'ha' }, plate('ha', [4, -4], 9)] },
  dip: { find: 'The dip station: two parallel bars at hip height.',
    A: { hip: [100, 68], torso: -90, ank: [84, 106], knee: 1, hand: [102, 72], el: [101, 52] }, B: { hip: [96, 92], torso: -84, ank: [80, 128], knee: 1, hand: [102, 72], el: [84, 60] },
    gear: [floor, { t: 'line', a: [84, 74], b: [140, 74], cls: 'xa-thick' }, { t: 'line', a: [132, 74], b: [132, 132] }] },
  row: { find: 'An incline bench (chest down on it) with dumbbells, or the chest-supported row machine with a chest pad.',
    A: { hip: [82, 100], torso: -36, ank: [74, 131.5], hand: [115, 120] }, B: { hip: [82, 100], torso: -36, ank: [74, 131.5], hand: [104, 94], el: [90, 80] },
    gear: [floor, { t: 'line', a: [84, 108], b: [130, 76], cls: 'xa-thick' }, { t: 'line', a: [100, 98], b: [100, 132] }], load: [db('ha')] },
  dbrow: { find: 'A flat bench and one dumbbell. One knee and one hand go on the bench.',
    A: { hip: [72, 90], torso: -4, ank: [68, 131.5], hand: [106, 124], hand2: [128, 99], el2: [120, 92] }, B: { hip: [72, 90], torso: -4, ank: [68, 131.5], hand: [96, 98], el: [82, 80], hand2: [128, 99], el2: [120, 92] },
    gear: [floor, ...benchFlat(96, 146, 101)], load: [db('ha')] },
  cablerow: { find: 'The seated cable row: a low bench, foot plates and a cable handle at the far end.',
    A: { hip: [72, 112], torso: -76, ank: [122, 118], foot: -80, hand: [118, 92] }, B: { hip: [72, 112], torso: -84, ank: [122, 118], foot: -80, hand: [94, 94], el: [68, 92] },
    gear: [floor, { t: 'rect', x: 40, y: 115, w: 70, h: 6, r: 3 }, { t: 'line', a: [128, 104], b: [128, 132], cls: 'xa-thick' }, { t: 'stack', x: 172, y: 92, w: 14, h: 40 }, { t: 'line', a: [190, 60], b: [190, 132] }], load: [cable([188, 94])] },
  rowm: { find: 'The seated row machine: a seat, a pad for your chest and two handles in front of you, with a weight stack and pin. The sticker on it says ROW.',
    A: { hip: [90, 104], torso: -88, ank: [122, 131.5], hand: [132, 70] }, B: { hip: [90, 104], torso: -88, ank: [122, 131.5], hand: [107, 78], el: [87, 87] },
    gear: [floor, { t: 'rect', x: 70, y: 107, w: 34, h: 7, r: 3 }, { t: 'line', a: [86, 114], b: [86, 132] }, pad('xy', [106, 90], 6), { t: 'line', a: [110, 92], b: [150, 108] }, { t: 'stack', x: 166, y: 88, w: 14, h: 44 }],
    load: [{ t: 'barline', from: [152, 128], at: 'ha' }, { t: 'seg', at: 'ha', a: [0, -5], b: [0, 5] }] },
  bbrow: { find: 'A barbell on the floor or in a rack at knee height.',
    A: { hip: [86, 72], torso: -40, ank: [104, 131.5], hand: [118, 100] }, B: { hip: [86, 72], torso: -40, ank: [104, 131.5], hand: [106, 80], el: [90, 62] }, gear: [floor], load: [plate('ha')] },
  pullup: { find: 'A pull-up bar (often on top of the cable tower or the rack).',
    A: { hip: [100, 70], torso: -90, ank: [94, 126], knee: 1, hand: [104, -6] }, B: { hip: [100, 44], torso: -90, ank: [94, 100], knee: 1, hand: [104, -6], el: [84, 12] },
    gear: [floor, { t: 'line', a: [70, -8], b: [140, -8], cls: 'xa-thick' }, { t: 'line', a: [136, -8], b: [136, 132] }] },
  lat: { find: 'The lat pulldown: a seat with knee pads and a long bar hanging from a cable above.',
    A: { hip: [96, 104], torso: -94, ank: [126, 131.5], hand: [100, 4] }, B: { hip: [96, 104], torso: -100, ank: [126, 131.5], hand: [104, 56], el: [86, 72] },
    gear: [floor, { t: 'rect', x: 76, y: 107, w: 36, h: 7, r: 3 }, { t: 'line', a: [92, 114], b: [92, 132] }, pad('xy', [122, 94], 6), { t: 'line', a: [150, -22], b: [150, 132] }, { t: 'stack', x: 153, y: 92, w: 14, h: 40 }], load: [cable([104, -22]), { t: 'seg', at: 'ha', a: [-18, 0], b: [18, 0] }] },
  inclinepull: { find: 'The seated incline pull machine: a seat, a chest pad and two long arms with handles up in front of you, with a weight stack and pin. The sticker on it says INCLINE PULL.',
    A: { hip: [90, 104], torso: -88, ank: [122, 131.5], hand: [122, 40] }, B: { hip: [90, 104], torso: -88, ank: [122, 131.5], hand: [109, 72], el: [92, 87] },
    gear: [floor, { t: 'rect', x: 70, y: 107, w: 34, h: 7, r: 3 }, { t: 'line', a: [86, 114], b: [86, 132] }, pad('xy', [106, 88], 6), { t: 'line', a: [110, 90], b: [150, 108] }, { t: 'stack', x: 166, y: 88, w: 14, h: 44 }],
    load: [{ t: 'barline', from: [154, 122], at: 'ha' }, { t: 'seg', at: 'ha', a: [-4, -3], b: [4, 3] }] },
  apu: { find: 'The assisted pull-up machine: you kneel on a pad that pushes you up. More weight on the stack = more help.',
    A: { hip: [100, 72], torso: -90, ank: [78, 100], knee: 1, hand: [104, -4] }, B: { hip: [100, 46], torso: -90, ank: [78, 74], knee: 1, hand: [104, -4], el: [84, 14] },
    gear: [floor, { t: 'line', a: [70, -6], b: [140, -6], cls: 'xa-thick' }, { t: 'line', a: [140, -6], b: [140, 132] }, { t: 'stack', x: 143, y: 92, w: 14, h: 40 }], load: [pad('kn', [0, 5], 7)] },
  pushdown: { find: 'A cable tower with the pulley set high and a short bar or rope attached.',
    A: { ...STAND, hand: [116, 42], el: [104, 58] }, B: { ...STAND, hand: [106, 80], el: [104, 58] }, gear: [floor, { t: 'line', a: [128, -22], b: [128, 132] }, { t: 'stack', x: 131, y: 92, w: 14, h: 40 }], load: [cable([124, -18])] },
  ohext: { find: 'A cable tower with a rope. Face away from the machine, rope behind your head.',
    A: { ...STAND, torso: -80, hand: [88, 24], el: [106, 8] }, B: { ...STAND, torso: -80, hand: [118, -6], el: [106, 8] }, gear: [floor, { t: 'stack', x: 35, y: 92, w: 14, h: 40 }, { t: 'line', a: [52, -22], b: [52, 132] }], load: [cable([56, 40])] },
  curl: { find: 'A pair of dumbbells. Stand tall, elbows by your sides.', A: { ...STAND, hand: [106, 78], el: [102, 58] }, B: { ...STAND, hand: [114, 42], el: [102, 58] }, gear: [floor], load: [db('ha')] },
  hammer: { find: 'A pair of dumbbells, thumbs pointing up.', A: { ...STAND, hand: [106, 78], el: [102, 58] }, B: { ...STAND, hand: [114, 42], el: [102, 58] }, gear: [floor], load: [db('ha')] },
  fly: { find: 'Two cable towers with the pulleys at shoulder height or higher.',
    A: { ...STAND, hand: [70, 36], el: [84, 40] }, B: { ...STAND, hand: [132, 52], el: [118, 46] }, gear: [floor, { t: 'stack', x: 23, y: 92, w: 14, h: 40 }, { t: 'line', a: [20, -22], b: [20, 132] }], load: [cable([24, 20])] },
  lateral: { find: 'A pair of light dumbbells. (Drawing is from the front.)',
    A: { front: true, hip: [100, 73], torso: -90, ank: [92, 131.5], ank2: [108, 131.5], hand: [116, 76], el: [112, 56], hand2: [84, 76], el2: [88, 56] },
    B: { front: true, hip: [100, 73], torso: -90, ank: [92, 131.5], ank2: [108, 131.5], hand: [140, 38], el: [122, 37], hand2: [60, 38], el2: [78, 37] },
    gear: [floor], load: [db('ha'), db('ha2')] },
  facepull: { find: 'A cable tower with a rope, the pulley set at face height or a bit higher.',
    A: { ...STAND, hand: [140, 34] }, B: { ...STAND, hand: [108, 26], el: [92, 32] }, gear: [floor, { t: 'stack', x: 171, y: 92, w: 14, h: 40 }, { t: 'line', a: [188, -22], b: [188, 132] }], load: [cable([184, 28])] },
};

/* ---------- Rendering ---------- */
/* The figure is built from simple shapes (circles + tapered quads) per body
   part. Each part is drawn twice: first every shape in the outline colour
   with a stroke, then the fills on top — so overlapping shapes read as one
   smooth silhouette (muscles, clothes) with a clean outline. */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (v, k) => [v[0] * k, v[1] * k];
const unit = v => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const at = (a, b, t) => lerpP(a, b, t);

// Tapered limb through points [[p, radius], …].
function chain(pts) {
  const out = [];
  pts.forEach(([p, r], i) => {
    out.push({ c: p, r });
    if (i) {
      const [q, s] = pts[i - 1];
      const n = unit([q[1] - p[1], p[0] - q[0]]);
      out.push({ poly: [add(q, mul(n, s)), add(p, mul(n, r)), add(p, mul(n, -r)), add(q, mul(n, -s))] });
    }
  });
  return out;
}
const wAt = (T, W, t) => { for (let i = 1; i < T.length; i++) if (t <= T[i]) return lerp(W[i - 1], W[i], (t - T[i - 1]) / (T[i] - T[i - 1])); return W[W.length - 1]; };

function torsoShape(j, n, lo, hi) {
  const u = sub(j.sh, j.hip);
  const T = [0, 0.28, 0.55, 0.8, 1];
  const F = j.front ? [9.5, 8.5, 8.6, 10.5, 6.5] : [6.4, 6, 6.8, 8.8, 6.4];
  const B = j.front ? F : [8.6, 7, 6, 7, 6.4];
  const ts = [];
  for (let t = lo; t < hi; t += 0.07) ts.push(t);
  ts.push(hi);
  const c = t => add(j.hip, mul(u, t));
  const front = ts.map(t => add(c(t), mul(n, wAt(T, F, t))));
  const back = ts.map(t => add(c(t), mul(n, -wAt(T, B, t)))).reverse();
  const end = t => { const f = wAt(T, F, t), b = wAt(T, B, t); return { c: add(c(t), mul(n, (f - b) / 2)), r: (f + b) / 2 }; };
  const prims = [{ poly: [...front, ...back] }];
  if (lo === 0) prims.push(end(0));
  if (hi === 1) prims.push(end(1));
  return prims;
}

function bodyParts(j) {
  const u = unit(sub(j.sh, j.hip));
  const n = j.flip ? [u[1], -u[0]] : [-u[1], u[0]];
  const a = unit(sub(j.head, j.sh));
  const hn = j.flip ? [a[1], -a[0]] : [-a[1], a[0]];
  const parts = [];
  const leg = (hip, kn, an, toe, far) => {
    const f = unit(sub(toe, an));
    const skin = chain([[hip, 7.4], [at(hip, kn, 0.45), 7], [kn, 4.9], [at(kn, an, 0.3), 5.5], [an, 3.2]]);
    const shorts = chain([[hip, 8.1], [at(hip, kn, 0.55), 7.4]]);
    const shoe = chain([[add(an, mul(f, -2.6)), 3.7], [toe, 2.7]]);
    parts.push({ far, out: [...skin, ...shorts, ...shoe], layers: [[skin, 'xa-skin'], [shorts, 'xa-shorts'], [[{ c: an, r: 3.5 }], 'xa-sock'], [shoe, 'xa-shoe']] });
  };
  const arm = (s, el, ha, far) => {
    const skin = [...chain([[s, 5.4], [el, 3.9], [at(el, ha, 0.3), 4.2], [ha, 2.8]]), { c: ha, r: 3.3 }];
    const sleeve = chain([[s, 6.3], [at(s, el, 0.42), 5.7]]);
    parts.push({ far, out: [...skin, ...sleeve], layers: [[skin, 'xa-skin'], [sleeve, 'xa-shirt']] });
  };
  const side = k => j.front ? mul(n, k) : [0, 0];
  const hipR = add(j.hip, side(5)), hipL = add(j.hip, side(-5));
  const shR = add(add(j.sh, side(10.5)), mul(u, -2)), shL = add(add(j.sh, side(-10.5)), mul(u, -2));
  const far = !j.front;
  if (j.el2) arm(j.front ? shL : j.sh, j.el2, j.ha2, far);
  if (j.kn2) leg(j.front ? hipR : j.hip, j.kn2, j.an2, j.toe2, far);
  // neck + head
  const H = j.head;
  const neck = chain([[j.sh, 3.8], [H, 3.6]]);
  const hair = j.front ? [{ c: add(H, mul(a, 1.3)), r: 7.6 }] : [{ c: add(add(H, mul(hn, -1.5)), mul(a, 0.9)), r: 7.8 }];
  const face = j.front ? [{ c: add(H, mul(a, -0.5)), r: 7.1 }] : [{ c: add(H, mul(hn, 0.7)), r: 7.1 }, { c: add(add(H, mul(hn, 7.1)), mul(a, -0.4)), r: 1.7 }];
  const ears = j.front ? [{ c: add(H, mul(hn, 7)), r: 1.9 }, { c: add(H, mul(hn, -7)), r: 1.9 }] : [{ c: add(H, mul(hn, -0.9)), r: 1.9 }];
  const eyes = j.front ? [-1, 1].map(k => ({ c: add(add(H, mul(hn, 2.6 * k)), mul(a, 0.2)), r: 0.9 })) : [{ c: add(add(H, mul(hn, 4.4)), mul(a, 0.9)), r: 0.95 }];
  parts.push({ out: [...neck, ...hair, ...face, ...ears], layers: [[neck, 'xa-skin'], [hair, 'xa-hair'], [face, 'xa-skin'], [ears, 'xa-ear'], [eyes, 'xa-eye']] });
  // torso: shirt, with shorts over the hips
  parts.push({ out: torsoShape(j, n, 0, 1), layers: [[torsoShape(j, n, 0, 1), 'xa-shirt'], [torsoShape(j, n, 0, 0.3), 'xa-shorts']] });
  leg(j.front ? hipL : j.hip, j.kn, j.an, j.toe, false);
  arm(j.front ? shR : j.sh, j.el, j.ha, false);
  return parts;
}

const Prim = ({ p }) => p.c ? <circle cx={p.c[0]} cy={p.c[1]} r={p.r}/> : <polygon points={p.poly.map(q => `${q[0].toFixed(1)},${q[1].toFixed(1)}`).join(' ')}/>;
const Prims = ({ list, cls }) => <g className={cls}>{list.map((p, i) => <Prim key={i} p={p}/>)}</g>;

function Figure({ j, ghost }) {
  const parts = bodyParts(j);
  if (ghost) return <g className="xa-ghost">{parts.map((pt, i) => <Prims key={i} list={pt.out} cls="xa-ghost-fill"/>)}</g>;
  return <g className="xa-fig">{parts.map((pt, i) => <g key={i} className={pt.far ? 'xa-far' : undefined}>
    <Prims list={pt.out} cls="xa-ol"/>
    {pt.layers.map(([list, cls], k) => <Prims key={k} list={list} cls={cls}/>)}
  </g>)}</g>;
}

const Tube = ({ a, b, w = 3.2, cls = 'xa-steel' }) => <g>
  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="xa-tube-ol" strokeWidth={w + 1.6}/>
  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className={cls} strokeWidth={w}/>
  <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className={`${cls}-hi`} strokeWidth={Math.max(0.8, w / 3.5)}/>
</g>;

function Plate({ p, r }) {
  return <g>
    <circle cx={p[0]} cy={p[1]} r={r} className="xa-plate"/>
    <circle cx={p[0]} cy={p[1]} r={r - 2.3} className="xa-plate-rim"/>
    <circle cx={p[0]} cy={p[1]} r={r * 0.48} className="xa-plate-in"/>
    <circle cx={p[0]} cy={p[1]} r="2.6" className="xa-hub"/>
  </g>;
}

function Dumbbell({ p }) {
  return <g>
    <Tube a={[p[0] - 7, p[1]]} b={[p[0] + 7, p[1]]} w={2.4}/>
    {[-1, 1].map(s => <g key={s}>
      <rect x={p[0] + s * 8.5 - 3.5} y={p[1] - 7} width="7" height="14" rx="1.8" className="xa-iron"/>
      <line x1={p[0] + s * 8.5 - 3.5} y1={p[1] - 2.5} x2={p[0] + s * 8.5 + 3.5} y2={p[1] - 2.5} className="xa-iron-hi"/>
      <line x1={p[0] + s * 8.5 - 3.5} y1={p[1] + 2.5} x2={p[0] + s * 8.5 + 3.5} y2={p[1] + 2.5} className="xa-iron-hi"/>
    </g>)}
  </g>;
}

function Stack({ x, y, w, h }) {
  const rows = Math.floor((h - 4) / 4.2);
  return <g>
    <rect x={x} y={y} width={w} height={h} rx="2" className="xa-frame"/>
    {Array.from({ length: rows }, (_, i) => <rect key={i} x={x + 2} y={y + 2 + i * 4.2} width={w - 4} height="3.4" rx="0.8" className="xa-iron"/>)}
    <circle cx={x + w / 2} cy={y + 2 + 3 * 4.2 + 1.7} r="1.5" className="xa-pin"/>
  </g>;
}

function Piece({ g, j }) {
  const pt = k => (k === 'xy' ? [0, 0] : j[k] || [0, 0]);
  switch (g.t) {
    case 'line':
      if (g.cls === 'xa-floor') return <g><rect x="2" y="133" width="196" height="6" rx="2" className="xa-floor"/><line x1="2" y1="133" x2="198" y2="133" className="xa-floor-top"/></g>;
      if (g.cls === 'xa-thick') return <Tube a={g.a} b={g.b} w={7.4} cls="xa-padfill"/>;
      return <Tube a={g.a} b={g.b} w={g.cls === 'xa-rail' ? 4.6 : 3.2}/>;
    case 'rect': return <g>
      <rect x={g.x} y={g.y} width={g.w} height={g.h} rx={g.r || 0} className="xa-cushion"/>
      <line x1={g.x + 3} y1={g.y + 1.8} x2={g.x + g.w - 3} y2={g.y + 1.8} className="xa-cushion-hi"/>
    </g>;
    case 'plate': return <Plate p={add(pt(g.at), g.off)} r={g.r}/>;
    case 'db': return <Dumbbell p={add(pt(g.at), g.off)}/>;
    case 'pad': { const p = add(pt(g.at), g.off); return <g><circle cx={p[0]} cy={p[1]} r={g.r} className="xa-cushion"/><circle cx={p[0] - g.r * 0.3} cy={p[1] - g.r * 0.3} r={g.r * 0.35} className="xa-cushion-dot"/></g>; }
    case 'cable': { const h = pt(g.at); return <g>
      <line x1={g.from[0]} y1={g.from[1]} x2={h[0]} y2={h[1]} className="xa-cable"/>
      <circle cx={g.from[0]} cy={g.from[1]} r="4.6" className="xa-pulley"/><circle cx={g.from[0]} cy={g.from[1]} r="1.4" className="xa-hub"/>
    </g>; }
    case 'barline': return <Tube a={g.from} b={pt(g.at)} w={3}/>;
    case 'seg': { const p = pt(g.at); return <Tube a={add(p, g.a)} b={add(p, g.b)} w={3}/>; }
    case 'plat': { const p = add(pt(g.at), g.off); const v = dir(g.ang, g.len / 2); return <Tube a={sub(p, v)} b={add(p, v)} w={4.4}/>; }
    case 'backpad': { const a = pt(g.from), b = pt(g.to); const n = dir((j.torso || 0) - 90, 7.5); return <Tube a={add(a, n)} b={add(b, n)} w={7.4} cls="xa-padfill"/>; }
    case 'stack': return <Stack {...g}/>;
    default: return null;
  }
}

const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
// 0 → hold start → move → hold finish → move back.
const phaseT = ph => ph < 0.12 ? 0 : ph < 0.47 ? (1 - Math.cos(Math.PI * (ph - 0.12) / 0.35)) / 2 : ph < 0.62 ? 1 : ph < 0.97 ? (1 + Math.cos(Math.PI * (ph - 0.62) / 0.35)) / 2 : 0;

export function ExerciseArt({ id, animate = true, size = 'big', label }) {
  const d = DRAWINGS[id];
  const still = !animate || reduced();
  const [t, setT] = useState(still ? 1 : 0);
  useEffect(() => {
    if (still || !d) return undefined;
    let raf, start = null;
    const tick = now => { if (start == null) start = now; setT(phaseT(((now - start) / 3600) % 1)); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [still, d]);
  const A = useMemo(() => d && solve(d.A), [d]);
  const B = useMemo(() => d && solve(d.B), [d]);
  if (!d) return null;
  const j = still ? B : solve(mix(d.A, d.B, t));
  const feet = j.an2 ? (j.an[0] + j.an2[0]) / 2 : j.an[0];
  const front = (d.load || []).filter(g => g.t === 'plate');
  const behind = (d.load || []).filter(g => g.t !== 'plate');
  return <svg className={`xa xa-${size}`} viewBox={size === 'thumb' ? '28 -14 144 150' : '0 -24 200 160'} role="img" aria-label={label || `Drawing: ${id}`}>
    {d.gear.map((g, i) => <Piece key={`g${i}`} g={g} j={j}/>)}
    <ellipse cx={(feet + j.hip[0]) / 2} cy="133.5" rx="30" ry="3.2" className="xa-shadow"/>
    <Figure j={still ? A : B} ghost/>
    {behind.map((g, i) => <Piece key={`l${i}`} g={g} j={j}/>)}
    <Figure j={j}/>
    {front.map((g, i) => <Piece key={`f${i}`} g={g} j={j}/>)}
  </svg>;
}
