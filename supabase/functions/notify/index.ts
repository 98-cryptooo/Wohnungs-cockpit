// Edge Function "notify" fuer das Wohnungs-Cockpit: Benachrichtigungen aufs Handy (Web Push).
// verify_jwt aus, die Funktion prueft selbst:
//   POST {action:'key', code}                         -> {key} oeffentlicher VAPID-Schluessel
//   POST {action:'subscribe', code, who, device, sub} -> {ok} Abo dieses Geraets speichern (device = Zufalls-ID des Geraets)
//   POST {action:'unsubscribe', code, endpoint}       -> {ok}
//   POST {action:'test', code, endpoint}              -> {ok} Probe-Nachricht nur an dieses Geraet
//   POST {action:'fanout', id}                        -> von hh_push_from ueber pg_net. Die Nummer zeigt auf
//                                                        einen Eintrag in hh_notify, der genau einmal verschickt wird.
// Haushaltscode, Abo-Adressen und Schluessel werden nie geloggt. Der Inhalt der Nachricht ist Ende-zu-Ende verschluesselt.
import { createClient } from "jsr:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { buildMessage, validSubscription } from "./message.js";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const SUBJECT = "https://98-cryptooo.github.io/Wohnungs-cockpit/";
const MAX_SUBS = 20;

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

// VAPID-Schluesselpaar: beim ersten Aufruf erzeugt und gesperrt in hh_config gespeichert.
let vapid: { publicKey: string; privateKey: string } | null = null;
async function getVapid() {
  if (vapid) return vapid;
  const read = async () => {
    const { data } = await db.from("hh_config").select("key,value").in("key", ["vapid_public", "vapid_private"]);
    const m = new Map((data || []).map((r: { key: string; value: string }) => [r.key, r.value]));
    return m.get("vapid_public") && m.get("vapid_private") ? { publicKey: m.get("vapid_public")!, privateKey: m.get("vapid_private")! } : null;
  };
  let v = await read();
  if (!v) {
    const k = webpush.generateVAPIDKeys();
    // ignoreDuplicates: erzeugen zwei Aufrufe gleichzeitig, gewinnt der erste, beide lesen danach dasselbe
    await db.from("hh_config").upsert([{ key: "vapid_public", value: k.publicKey }, { key: "vapid_private", value: k.privateKey }], { onConflict: "key", ignoreDuplicates: true });
    v = await read();
  }
  if (!v) throw new Error("vapid");
  vapid = v;
  webpush.setVapidDetails(SUBJECT, v.publicKey, v.privateKey);
  return v;
}

async function householdOk(code: string) {
  if (code.length < 32 || code.length > 200) return false;
  const { data } = await db.from("hh_households").select("code").eq("code", code).maybeSingle();
  return !!data;
}

type Sub = { endpoint: string; p256dh: string; auth: string };
// Liefert true, wenn zugestellt. Abgelaufene Abos (404, 410) werden geloescht.
async function send(s: Sub, payload: unknown) {
  await getVapid();
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 6 * 60 * 60, urgency: "normal" });
    await db.from("hh_push_subs").update({ last_ok: new Date().toISOString() }).eq("endpoint", s.endpoint);
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await db.from("hh_push_subs").delete().eq("endpoint", s.endpoint);
    console.log("push failed", code || "network");
    return false;
  }
}

async function fanout(id: number) {
  // Genau einmal: wer den Eintrag loescht, verschickt ihn
  const { data: rows } = await db.from("hh_notify").delete().eq("id", id).select("household,sender,device,items,created_at");
  const ev = rows && rows[0];
  // Nur frische Eintraege: liegen gebliebene (pg_net-Fehler) werden nicht Stunden spaeter verschickt
  if (!ev || Date.now() - Date.parse(ev.created_at) > 5 * 60 * 1000) return json({ ok: true, sent: 0 });
  let q = db.from("hh_push_subs").select("endpoint,p256dh,auth,device").eq("household", ev.household);
  if (ev.sender !== "shared") q = q.neq("who", ev.sender);
  const { data: found } = await q;
  // Das Geraet, das eingetragen hat, bekommt nie die eigene Meldung
  const subs = (found || []).filter((s: { device: string | null }) => !ev.device || s.device !== ev.device);
  if (!subs || !subs.length) return json({ ok: true, sent: 0 });
  // Rezeptnamen fuer den Essensplan nachschlagen
  const rids = [...new Set((ev.items as { l: string; rid?: string }[]).filter((x) => x.l === "meal" && x.rid).map((x) => x.rid!))];
  const names: Record<string, string> = {};
  if (rids.length) {
    const { data: rs } = await db.from("hh_items").select("id,data").eq("household", ev.household).eq("list", "recipes").in("id", rids);
    (rs || []).forEach((r: { id: string; data: { name?: string } | null }) => { if (r.data && r.data.name) names[r.id] = String(r.data.name); });
  }
  const msg = buildMessage(ev.sender, ev.items, names);
  if (!msg) return json({ ok: true, sent: 0 });
  const res = await Promise.all(subs.map((s: Sub) => send(s, msg)));
  return json({ ok: true, sent: res.filter(Boolean).length });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch (_) { return json({ error: "bad json" }, 400); }
  try {
    const action = String(body.action || "");
    if (action === "fanout") {
      const id = Number(body.id);
      if (!Number.isSafeInteger(id) || id <= 0) return json({ error: "bad id" }, 400);
      return await fanout(id);
    }
    const code = String(body.code || "");
    if (!(await householdOk(code))) return json({ error: "unknown household" }, 403);
    if (action === "key") return json({ key: (await getVapid()).publicKey });
    if (action === "subscribe") {
      const who = String(body.who || "");
      if (!["rik", "melina", "shared"].includes(who)) return json({ error: "bad who" }, 400);
      // device fehlt nur bei App-Versionen vor 3.13, dann gilt allein "wer"
      const device = body.device ? String(body.device) : null;
      const sub = validSubscription(body.sub);
      if (device !== null && !/^[A-Za-z0-9_-]{8,64}$/.test(device)) return json({ error: "bad device" }, 400);
      if (!sub) return json({ error: "bad subscription" }, 400);
      const { count } = await db.from("hh_push_subs").select("endpoint", { count: "exact", head: true }).eq("household", code).neq("endpoint", sub.endpoint);
      if ((count || 0) >= MAX_SUBS) return json({ error: "too many" }, 400);
      const { error } = await db.from("hh_push_subs").upsert({ endpoint: sub.endpoint, household: code, who, device, p256dh: sub.p256dh, auth: sub.auth }, { onConflict: "endpoint" });
      if (error) return json({ error: "db" }, 500);
      return json({ ok: true });
    }
    if (action === "unsubscribe" || action === "test") {
      const endpoint = String(body.endpoint || "");
      if (!endpoint) return json({ error: "bad endpoint" }, 400);
      if (action === "unsubscribe") {
        await db.from("hh_push_subs").delete().eq("household", code).eq("endpoint", endpoint);
        return json({ ok: true });
      }
      const { data: s } = await db.from("hh_push_subs").select("endpoint,p256dh,auth").eq("household", code).eq("endpoint", endpoint).maybeSingle();
      if (!s) return json({ error: "not subscribed" }, 404);
      const ok = await send(s, { title: "Cockpit", body: "Benachrichtigungen sind eingeschaltet.", tag: "test" });
      return ok ? json({ ok: true }) : json({ error: "push" }, 502);
    }
    return json({ error: "bad action" }, 400);
  } catch (_) {
    return json({ error: "server" }, 500);
  }
});
