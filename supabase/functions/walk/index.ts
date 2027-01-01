// walk — called by two iPhone automations when an Apple Watch walk starts and
// ends: GET ?k=<personal key>&e=start|end. The key (public.walk_links) is the
// only credential and can do nothing but this. walk_event() in the database
// adds the walk, or links it to one already logged so it counts once.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const text = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

Deno.serve(async (req: Request) => {
  try {
    const q = new URL(req.url).searchParams, key = q.get("k") || "", event = q.get("e") || "";
    if (!/^[0-9a-f]{48}$/.test(key) || !["start", "end"].includes(event)) return text("This link isn't right. Copy it again from the app.", 400);
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data, error } = await supabase.rpc("walk_event", { p_key: key, p_event: event });
    if (error) { console.error(error.message); return text("Something went wrong. Try again.", 500); }
    if (data.result === "unknown") return text("This link isn't right. Copy it again from the app.", 403);
    if (data.result === "started") return text("It works! Walk started.");
    if (data.result === "short") return text("It works! Too short to save.");

    const msg = data.result === "added" ? { title: `🚶 Walk saved: ${data.minutes} min`, body: "From your Apple Watch. Nothing to log." }
      : data.result === "matched" ? { title: "🚶 Walk already logged", body: "Your Apple Watch walk was counted once." }
      : { title: "🚶 Did you just walk?", body: "I missed the start of it. Log it in the app." };
    const { data: cfg } = await supabase.from("app_config").select("key, value").in("key", ["vapid_public", "vapid_private"]);
    const pub = cfg?.find((r: any) => r.key === "vapid_public")?.value, priv = cfg?.find((r: any) => r.key === "vapid_private")?.value;
    if (pub && priv) {
      webpush.setVapidDetails((Deno.env.get("VAPID_SUBJECT") || Deno.env.get("SUPABASE_URL")!), pub, priv);
      const { data: subs } = await supabase.from("push_subscriptions").select("id, subscription").eq("user_id", data.user_id);
      for (const s of subs || []) {
        try { await webpush.sendNotification(s.subscription, JSON.stringify({ ...msg, url: "/", tag: "watch-walk" }), { TTL: 3600 }); }
        catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await supabase.from("push_subscriptions").delete().eq("id", s.id); }
      }
    }
    return text(data.result === "nostart" ? "It works! No walk had started." : msg.title);
  } catch (e) {
    console.error(String(e));
    return text("Something went wrong. Try again.", 500);
  }
});
