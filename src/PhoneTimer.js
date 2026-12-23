import React from 'react';
import { Sheet } from './ui';

/* The iPhone's own timer, for rests spent in other apps.
   iOS blocks picture-in-picture for Home Screen web apps, but its Clock timer
   shows in the Dynamic Island and on the lock screen. A web app can't start it
   directly; it can run a shortcut the owner makes once ("Rest Timer": start a
   timer for Shortcut Input seconds) and pass it the seconds left. */
export const SHORTCUT = 'Rest Timer';
const KEY = 'bttd:phone-timer-ready';

// navigator.standalone exists only on iOS; true = opened from the Home Screen.
export const isIosHomeApp = () => typeof navigator !== 'undefined' && navigator.standalone === true;
export const phoneTimerReady = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
export const setPhoneTimerReady = on => { try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch { /* private mode: asks again next time */ } };
export const phoneTimerUrl = sec => `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${Math.max(1, Math.round(sec))}`;

export function PhoneTimerSetup({ onClose }) {
  return <Sheet label="One-time setup" title="Rest timer over other apps" titleId="phone-timer-title" onClose={onClose}>
    <p>Your iPhone’s own timer can count down at the top of the screen while you use other apps. You make a small shortcut once; after that it’s one tap.</p>
    <ol className="phone-timer-steps">
      <li>Tap <strong>Open Shortcuts</strong> below. A new, empty shortcut opens.</li>
      <li>Search for <strong>Start Timer</strong> and add it.</li>
      <li>Tap the <strong>number</strong> in it and pick <strong>Shortcut Input</strong> (above the keyboard).</li>
      <li>Tap <strong>minutes</strong> and change it to <strong>seconds</strong>. It should read “Start timer for Shortcut Input seconds”.</li>
      <li>Tap the name at the top, choose Rename, and type exactly <strong>{SHORTCUT}</strong>. Tap Done.</li>
      <li>Come back here and tap <strong>Test it</strong>. If the iPhone asks for permission, allow it.</li>
    </ol>
    <a className="engine-button phone-timer-btn" href="shortcuts://create-shortcut">Open Shortcuts</a>
    <a className="engine-button phone-timer-btn" href={phoneTimerUrl(15)}>Test it (15 seconds)</a>
    <button className="engine-button primary phone-timer-btn" onClick={() => { setPhoneTimerReady(true); onClose(); }}>It worked, turn it on</button>
  </Sheet>;
}
