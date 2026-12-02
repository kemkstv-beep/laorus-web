"use strict";
/* Pass-through to Cloudflare Workers AI (api.cloudflare.com has no CORS for browsers).
   Uses the caller's own account id + token for this single request; nothing is stored or logged. */
const CF = "https://api.cloudflare.com/client/v4/accounts/";
function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}"); } catch (_) { return {}; }
}
module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const send = (c, o) => { res.statusCode = c; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(JSON.stringify(o)); };
  if (req.method !== "POST") return send(405, { error: "Method not allowed" });
  const b = body(req);
  const acc = String(b.account || ""), tok = String(b.token || "");
  if (!/^[a-f0-9]{32}$/i.test(acc)) return send(400, { error: "Account ID ต้องเป็นรหัส 32 ตัว (a-f, 0-9)" });
  if (!/^[A-Za-z0-9_\-]{20,80}$/.test(tok)) return send(400, { error: "API Token ไม่ถูกต้อง" });
  let url, init;
  if (b.op === "models") {
    url = CF + acc + "/ai/models/search?task=Text%20Generation&per_page=100";
    init = { headers: { Authorization: "Bearer " + tok } };
  } else if (b.op === "chat") {
    const p = b.payload;
    if (!p || typeof p.model !== "string" || !/^@cf\/[\w.\-\/]+$/.test(p.model) || !Array.isArray(p.messages)) return send(400, { error: "payload ไม่ถูกต้อง" });
    if (JSON.stringify(p).length > 4e6) return send(413, { error: "ข้อมูลใหญ่เกินไป" });
    url = CF + acc + "/ai/v1/chat/completions";
    init = { method: "POST", headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: JSON.stringify(p) };
  } else return send(400, { error: "op ไม่ถูกต้อง" });
  try {
    const r = await fetch(url, init), t = await r.text();
    res.statusCode = r.status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.end(t);
  } catch (e) { send(502, { error: "เชื่อมต่อ Cloudflare ไม่ได้" }); }
};
