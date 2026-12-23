/* "Rest's over" push. The app keeps one rest_timers row per user while a rest
   runs; the server sends the push when it is due (supabase/functions/rest-timer).
   Calls run one after another so a quick skip can't be overtaken by the save.
   Failures are ignored: the timer on screen never depends on the network. */
import { supabase } from './data/client';

let queue = Promise.resolve();
const next = fn => { queue = queue.then(fn).catch(() => {}); return queue; };

export const scheduleRestPush = (userId, endsAt) => next(() => supabase.from('rest_timers')
  .upsert({ user_id: userId, ends_at: new Date(endsAt).toISOString(), sent: false, updated_at: new Date().toISOString() }));
export const cancelRestPush = userId => next(() => supabase.from('rest_timers').delete().eq('user_id', userId));
