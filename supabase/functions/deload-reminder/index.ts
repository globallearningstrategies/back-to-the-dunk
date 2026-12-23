// deload-reminder — on the Monday a deload week starts, says so on the phone.
// A dispatcher cron calls this every 15 minutes, like the other reminders. It
// sends on Mondays once the ET clock passes reminder_settings('deload').send_time
// (default 08:00), once that day, only when a deload is due (deload.js, same rule
// as the app). Postponed weeks are asked again the next Monday. Single-owner.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { deloadDue, mondayOf } from "./deload.js";

const TZ = "America/New_York";
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const etNow = () => new Date().toLocaleTimeString("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false });
const etDate = (d: Date | string) => new Date(d).toLocaleDateString("en-CA", { timeZone: TZ });

Deno.serve(async (_req: Request) => {
  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: pref } = await supabase.from("reminder_settings").select("send_time, enabled, last_sent_date, user_id").eq("id", "deload").maybeSingle();
    if (pref && pref.enabled === false) return json({ sent: 0, note: "reminder disabled" });
    const sendTime = (pref?.send_time || "08:00").slice(0, 5);
    const today = etDate(new Date()), now = etNow();
    if (pref?.last_sent_date === today) return json({ sent: 0, note: "already sent today" });

    const { data: subs, error: subErr } = await supabase.from("push_subscriptions").select("id, subscription, user_id");
    if (subErr) return json({ error: subErr.message }, 500);
    if (!subs || subs.length === 0) return json({ sent: 0, note: "no subscriptions yet" });
    const userId = pref?.user_id || subs[0].user_id;
    if (!userId) return json({ sent: 0, note: "no owner" });

    const { data: workouts, error: wErr } = await supabase.from("workouts").select("session_name, logged_at, exercises")
      .eq("user_id", userId).order("logged_at", { ascending: false }).limit(300);
    if (wErr) return json({ error: wErr.message }, 500);
    const { data: st, error: stErr } = await supabase.from("user_state").select("value").eq("user_id", userId).eq("key", "preferences:deload").maybeSingle();
    if (stErr) return json({ error: stErr.message }, 500);
    const status = deloadDue((workouts || []).map((w: any) => ({ ...w, day: etDate(w.logged_at) })), st?.value, today);

    if (mondayOf(today) !== today) return json({ sent: 0, note: "goes out on Mondays", ...status });
    if (now < sendTime) return json({ sent: 0, note: `waiting for ${sendTime} ET (now ${now})`, ...status });
    if (!status.active) return json({ sent: 0, note: "no deload due", ...status });

    const { data: cfg, error: cfgErr } = await supabase.from("app_config").select("key, value").in("key", ["vapid_public", "vapid_private"]);
    if (cfgErr) return json({ error: cfgErr.message }, 500);
    const vapidPublic = cfg?.find((r: any) => r.key === "vapid_public")?.value;
    const vapidPrivate = cfg?.find((r: any) => r.key === "vapid_private")?.value;
    if (!vapidPublic || !vapidPrivate) return json({ error: "VAPID keys missing from app_config" }, 500);
    webpush.setVapidDetails((Deno.env.get("VAPID_SUBJECT") || Deno.env.get("SUPABASE_URL")!), vapidPublic, vapidPrivate);

    const payload = JSON.stringify({ title: "🔋 Time to deload this week",
      body: `${status.weeks} weeks of training done. Lighter weights and half the sets through Sunday. The app has it all set up.`, url: "/" });
    let sent = 0, pruned = 0;
    for (const s of subs.filter((s: any) => !s.user_id || s.user_id === userId)) {
      try { await webpush.sendNotification(s.subscription, payload); sent++; }
      catch (e: any) { if (e && (e.statusCode === 404 || e.statusCode === 410)) { await supabase.from("push_subscriptions").delete().eq("id", s.id); pruned++; } }
    }
    // Only mark it sent if it went out, so a failed send is retried in 15 minutes.
    if (sent) await supabase.from("reminder_settings").upsert({ id: "deload", user_id: userId, last_sent_date: today, ...(pref ? {} : { send_time: "08:00", enabled: true }) });
    return json({ sent, pruned, at: now, ...status });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
