"use strict";
/* Read-only GET relay for the Office "no-AI" search (translate / example sentences / free-licence photos).
   Only fixed public hosts are allowed; no cookies, no secrets, nothing is stored or logged. */
const OK = new Set(["translate.googleapis.com", "api.mymemory.translated.net", "lingva.ml", "tatoeba.org", "commons.wikimedia.org", "api.openverse.org", "upload.wikimedia.org", "en.wiktionary.org"]);
module.exports = async (req, res) => {
  const send = (c, t, ct) => { res.statusCode = c; res.setHeader("Content-Type", ct || "application/json; charset=utf-8"); res.end(typeof t === "string" || Buffer.isBuffer(t) ? t : JSON.stringify(t)); };
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "public, s-maxage=600, max-age=300");
  if (req.method === "OPTIONS") return send(204, "");
  if (req.method !== "GET") return send(405, { error: "GET only" });
  let u;
  try { u = new URL(String((req.query && req.query.u) || new URL(req.url, "http://x").searchParams.get("u") || "")); } catch (_) { return send(400, { error: "bad url" }); }
  if (u.protocol !== "https:" || !OK.has(u.hostname) || u.username || u.password || u.port) return send(403, { error: "host not allowed" });
  const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
  try {
    const r = await fetch(u.toString(), { signal: c.signal, headers: { "User-Agent": "LaoRus-Office/1.0 (education; contact via site)", "Accept": "application/json,image/*;q=0.8" }, redirect: "follow" });
    const ab = Buffer.from(await r.arrayBuffer());
    if (ab.length > 4e6) return send(413, { error: "too large" });
    return send(r.status, ab, r.headers.get("content-type") || "application/octet-stream");
  } catch (e) { return send(502, { error: "upstream: " + (e && e.name === "AbortError" ? "timeout" : "unreachable") }); }
  finally { clearTimeout(t); }
};
