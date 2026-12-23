// rest-timer — "rest's over" push for the lifting rest timer.
// While a rest runs, the app keeps a row in public.rest_timers with ends_at.
// The rest-timer-dispatch cron job runs every 5 seconds and calls this
// function only when a row is due (its SQL checks first), so it is idle
// otherwise. Each due row is claimed (sent = true) before sending, so a push
// goes out once. The app deletes the row if the rest is skipped or ends while
// the app is on screen.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (_req: Request) => {
  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: due, error } = await supabase.from("rest_timers").update({ sent: true, updated_at: new Date().toISOString() })
      .eq("sent", false).lte("ends_at", new Date(Date.now() + 1500).toISOString()).select("user_id, label");
    if (error) return json({ error: error.message }, 500);
    if (!due || due.length === 0) return json({ sent: 0, note: "nothing due" });

    const { data: cfg, error: cfgErr } = await supabase.from("app_config").select("key, value").in("key", ["vapid_public", "vapid_private"]);
    if (cfgErr) return json({ error: cfgErr.message }, 500);
    const vapidPublic = cfg?.find((r: any) => r.key === "vapid_public")?.value;
    const vapidPrivate = cfg?.find((r: any) => r.key === "vapid_private")?.value;
    if (!vapidPublic || !vapidPrivate) return json({ error: "VAPID keys missing from app_config" }, 500);
    webpush.setVapidDetails((Deno.env.get("VAPID_SUBJECT") || Deno.env.get("SUPABASE_URL")!), vapidPublic, vapidPrivate);

    let sent = 0, pruned = 0;
    for (const t of due) {
      const { data: subs } = await supabase.from("push_subscriptions").select("id, subscription").eq("user_id", t.user_id);
      const payload = JSON.stringify({ title: "⏱️ Rest's over — go!", body: t.label || "Time for your next set. 💪", url: "/", tag: "rest-timer" });
      for (const s of subs || []) {
        try { await webpush.sendNotification(s.subscription, payload, { TTL: 60, urgency: "high" }); sent++; }
        catch (e: any) {
          if (e && (e.statusCode === 404 || e.statusCode === 410)) { await supabase.from("push_subscriptions").delete().eq("id", s.id); pruned++; }
        }
      }
    }
    return json({ sent, pruned, timers: due.length });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
