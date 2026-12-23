/* Floating rest timer (picture-in-picture).
   iOS freezes a web app's JavaScript in the background, so the countdown can't
   be drawn live. Instead public/media/rest-countdown.mp4 is a ready-made video
   counting 10:00 → 0:00 and then "GO!"; seeking to the right spot shows any
   rest length, and the phone keeps playing it over other apps.
   One <video> lives for the whole visit, so a window left open carries over
   from one rest to the next. */
export const ZERO_AT = 600; // second of the video where the countdown hits 0:00
const SRC = '/media/rest-countdown.mp4';
let video = null, endsAt = null, listeners = new Set();

export const positionFor = (end, now = Date.now()) => Math.max(0, Math.min(ZERO_AT + 19, ZERO_AT - (end - now) / 1000));

export function floatSupported() {
  try {
    if (typeof document === 'undefined' || typeof HTMLVideoElement === 'undefined') return false;
    if (navigator.standalone === true) return false; // iOS blocks it in Home Screen apps (WebKit bug 303885); see PhoneTimer.js
    return !!document.pictureInPictureEnabled || 'webkitSetPresentationMode' in HTMLVideoElement.prototype;
  } catch { return false; }
}
export const isFloating = () => !!video && (document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture');
const notify = () => { if (!isFloating() && video) video.pause(); listeners.forEach(f => f(isFloating())); };
export function onFloatChange(f) { listeners.add(f); return () => listeners.delete(f); }

function seek() {
  if (!video || video.readyState < 1 || endsAt == null) return;
  const to = positionFor(endsAt);
  if (Math.abs(video.currentTime - to) > 0.3) video.currentTime = to;
}

// Load the video when a rest starts, so the tap can open it straight away.
export function prepareFloat(end) {
  if (!floatSupported()) return;
  endsAt = end;
  if (!video) {
    video = document.createElement('video');
    video.muted = true; video.defaultMuted = true; video.playsInline = true;
    video.setAttribute('muted', ''); video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    video.preload = 'auto'; video.src = SRC; video.className = 'float-video';
    ['loadedmetadata', 'playing'].forEach(e => video.addEventListener(e, seek));
    ['enterpictureinpicture', 'leavepictureinpicture', 'webkitpresentationmodechanged'].forEach(e => video.addEventListener(e, notify));
    document.body.appendChild(video);
    video.load();
  }
  seek();
  if (isFloating() && video.paused) video.play().catch(() => {});
}

const loaded = () => video.readyState >= 1 ? Promise.resolve() : new Promise((ok, no) => {
  const t = setTimeout(() => no(new Error('video not loaded')), 4000);
  video.addEventListener('loadedmetadata', () => { clearTimeout(t); ok(); }, { once: true });
});

// Must be called from a tap.
export async function openFloat() {
  const playing = video.play(); // started inside the tap, which iOS requires
  if (video.readyState < 1) await loaded();
  seek();
  if (video.requestPictureInPicture && document.pictureInPictureEnabled) await video.requestPictureInPicture();
  else video.webkitSetPresentationMode('picture-in-picture');
  await playing;
}

export function closeFloat() {
  if (!video) return;
  try {
    if (document.pictureInPictureElement === video) document.exitPictureInPicture().catch(() => {});
    else if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode('inline');
  } catch { /* already closed */ }
  video.pause();
}

// Rest skipped or finished: a window left open shows "GO!" until the next rest.
export function restOver() {
  if (!video) return;
  endsAt = null;
  if (isFloating() && video.readyState >= 1) video.currentTime = ZERO_AT + 1;
  video.pause();
}
