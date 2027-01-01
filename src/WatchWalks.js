import React, { useEffect, useState } from 'react';
import { Sheet } from './ui';

/* Apple Watch walks. Apple Health is closed to web apps, but the iPhone can
   open a link when a watch walk starts and ends. Two automations do that; the
   `walk` edge function times the walk and the database counts it once. */
const isWalk = w => w.session_name === 'Treadmill Walk';
const isAuto = w => isWalk(w) && !!w.exercises?.[0]?.apple?.auto;

export async function recentWalks(client, userId, since) {
  const { data, error } = await client.from('workouts').select('*').eq('user_id', userId).eq('session_name', 'Treadmill Walk').gte('logged_at', since.toISOString());
  if (error) throw error;
  return data || [];
}
// Adds watch walks the phone hasn't seen and drops ones the app's own entry replaced.
export function mergeWatchWalks(history, rows, since) {
  const ids = new Set(rows.map(r => r.id)), have = new Set(history.map(r => r.id));
  const fresh = rows.filter(r => isAuto(r) && !have.has(r.id));
  const kept = history.filter(r => !isAuto(r) || new Date(r.logged_at) < since || ids.has(r.id));
  if (!fresh.length && kept.length === history.length) return history;
  return [...fresh, ...kept].sort((a, b) => new Date(b.logged_at) - new Date(a.logged_at));
}

async function loadLink(client, userId) {
  const read = () => client.from('walk_links').select('key, start_seen_at, end_seen_at').eq('user_id', userId).maybeSingle();
  let { data, error } = await read();
  if (!data && !error) { await client.from('walk_links').insert({ user_id: userId }); ({ data, error } = await read()); }
  if (error || !data) throw error || new Error('No link');
  return data;
}
export const walkUrl = (key, event) => `${process.env.REACT_APP_SUPABASE_URL}/functions/v1/walk?k=${key}&e=${event}`;

export function WatchWalkSetup({ client, userId, onClose }) {
  const [link, setLink] = useState(null), [failed, setFailed] = useState(false), [copied, setCopied] = useState(null);
  useEffect(() => {
    let live = true;
    const load = () => loadLink(client, userId).then(l => { if (live) { setLink(l); setFailed(false); } }, () => { if (live) setFailed(true); });
    load(); const t = setInterval(load, 4000);
    return () => { live = false; clearInterval(t); };
  }, [client, userId]);
  const copy = async event => { try { await navigator.clipboard.writeText(walkUrl(link.key, event)); setCopied(event); } catch { setCopied('failed'); } };
  const part = (event, title, pick, seen) => <section className="watch-walk-part" aria-label={title}>
    <h3>{seen ? '✓ ' : ''}{title}</h3>
    {seen ? <p>Working.</p> : <ol className="phone-timer-steps">
      <li>Tap <strong>Copy link</strong>, then <strong>Open Shortcuts</strong>.</li>
      <li>Tap <strong>Automation</strong> at the bottom, then <strong>+</strong>.</li>
      <li>Pick <strong>Apple Watch Workout</strong>. Choose <strong>Walking</strong>, <strong>{pick}</strong> and <strong>Run Immediately</strong>. Tap Next.</li>
      <li>Tap <strong>New Blank Automation</strong>. Add <strong>Get Contents of URL</strong> and paste the link in it.</li>
      <li>Tap <strong>▶</strong> to test. If it asks, tap <strong>Allow</strong>. Then tap Done and come back here.</li>
    </ol>}
    {!seen && <div className="watch-walk-buttons"><button className="engine-button primary" disabled={!link} aria-label={`Copy link: ${title}`} onClick={() => copy(event)}>{copied === event ? 'Copied ✓' : 'Copy link'}</button><a className="engine-button" href="shortcuts://">Open Shortcuts</a></div>}
  </section>;
  const ready = link && link.start_seen_at && link.end_seen_at;
  return <Sheet label="One-time setup" title={ready ? 'All set ✓' : 'Apple Watch walks'} titleId="watch-walks-title" onClose={onClose}>
    <p>{ready ? 'Start a walk on your watch like always. It shows up here when you end it, and it’s only counted once.' : 'Do this twice: once for the start of a walk, once for the end.'}</p>
    {failed && <p role="alert">No connection. Trying again…</p>}
    {copied === 'failed' && <p role="alert">Couldn’t copy. Tap Copy link again.</p>}
    {part('start', '1. Walk starts', 'Starts', link?.start_seen_at)}
    {part('end', '2. Walk ends', 'Ends', link?.end_seen_at)}
  </Sheet>;
}
