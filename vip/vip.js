/* ===== LaoRus VIP (Freemium + VIP Unlock) — Firebase v9+ Modular SDK =====
   ต้องวางเป็น <script type="module"> "หลัง" โมดูลที่ initializeApp() และสร้าง window.LRFB แล้ว */
import { getApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore, doc, getDoc, getDocFromServer, setDoc, collection, query, where,
  onSnapshot, getDocsFromServer, writeBatch, serverTimestamp, Timestamp
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

/* ───────────── 1) CONFIG — แก้เฉพาะตรงนี้ ───────────── */
const CONFIG = {
  FREE_FOR_ALL: true,                          // true = ປິດລະບົບ VIP ທຸກຄົນໃຊ້ໄດ້ທຸກໝວດ (ປ່ຽນເປັນ false ເພື່ອເປີດ VIP ຄືນ)
  ADMIN_EMAIL: "Kkem295@gmail.com",
  BANK_NAME: "BCEL OnePay / LAO QR",
  ACCOUNT_NAME: "GAME KHAMSOUKTHAVONG MR",
  ACCOUNT_NO: "095-12-xxxxx546",
  WHATSAPP_NUMBER: "",                         // ໃສ່ເບີ WhatsApp ຖ້າຕ້ອງການສະແດງປຸ່ມ (ເຊັ່ນ 85620xxxxxxxx) — ຫວ່າງ = ເຊື່ອງປຸ່ມ
  PLANS: [
    { id: "3m",  months: 3,  amount: 50000,  label: "3 ເດືອນ",  qr: "img/qr.jpg" },
    { id: "6m",  months: 6,  amount: 100000, label: "6 ເດືອນ",  qr: "img/qr.jpg" },
    { id: "1y",  months: 12, amount: 150000, label: "1 ປີ",     qr: "img/qr.jpg" }
  ],

  // หมวดที่ล็อกเป็นพรีเมียม: ชื่อหมวดตรงกับ regex ใด ๆ ด้านล่าง = ล็อก
  VIP_CATEGORY_RULES: [
    /ທຸລະກິດ|ທຸລະກຳ|ການຈ້າງງານ|ວຽກ\/ຫ້ອງການ|ວຽກ\/ເງິນ|ການເງິນ|ການຈ່າຍເງິນ/,   // ธุรกิจ/การทำงาน
    /^ແພດ:/,                                                                     // ศัพท์แพทย์
    /ກົດໝາຍ/,                                                                    // ศัพท์กฎหมาย
    /ເຕັກໂນໂລຢີ ຂັ້ນສູງ|ວິທະຍາສາດ|ເຄື່ອງມື ຊ່າງ ກໍ່ສ້າງ/,                          // ศัพท์เฉพาะทาง
    /ປະຫວັດສາດ ທະຫານ/,                                                           // ทหาร/ประวัติศาสตร์
    /ສຳນວນ ແລະ ພາສິດ/,                                                            // สำนวน/สุภาษิต
    /ກິລິຍາ: ຊຸດຍາວ/                                                              // ชุดกริยายาว
  ],
  FREE_CATEGORIES: []                          // หมวดที่ตรงกับ regex แต่อยากให้ฟรี ใส่ชื่อเต็มที่นี่
};

/* ───────────── 2) Helpers ───────────── */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtLak = (n) => Number(n).toLocaleString("en-US") + " LAK";
const waLink = (txt) => `https://wa.me/${CONFIG.WHATSAPP_NUMBER}` + (txt ? `?text=${encodeURIComponent(txt)}` : "");
const waBtn = (txt) => CONFIG.WHATSAPP_NUMBER ? `<a class="vip-btn wa" href="${esc(waLink(txt))}" target="_blank" rel="noopener">💬 ຕິດຕໍ່ແອດມິນຜ່ານ WhatsApp</a>` : "";
const planById = (id) => CONFIG.PLANS.find((p) => p.id === id) || CONFIG.PLANS[0];
const fmtDate = (ms) => new Date(ms).toLocaleDateString("lo-LA", { year: "numeric", month: "2-digit", day: "2-digit" });
const daysLeft = (ms) => Math.max(0, Math.ceil((ms - Date.now()) / 86400000));
const addMonths = (ms, m) => { const d = new Date(ms); d.setMonth(d.getMonth() + m); return d.getTime(); };
const cacheKey = (uid) => "lr_vip_" + uid;
const readCache = (uid) => { try { return Number(JSON.parse(localStorage.getItem(cacheKey(uid)) || "{}").until) || 0; } catch (_) { return 0; } };
const writeCache = (uid, until) => { try { localStorage.setItem(cacheKey(uid), JSON.stringify({ until })); } catch (_) {} };
const lc = (s) => String(s || "").trim().toLowerCase();
const millis = (ts) => (ts && ts.toMillis ? ts.toMillis() : Date.now());

let app, db, auth;
try { app = getApp(); db = getFirestore(app); auth = window.LRFB && window.LRFB.auth; }
catch (e) { console.error("VIP: Firebase not ready", e); }

/* ───────────── 3) State ───────────── */
const S = { user: null, premium: false, until: 0, plan: "6m", expTimer: null, orders: [], step: "offer", busy: false, ready: false, loginMode: "in" };
let unsubUser = null, unsubOrders = null, unsubAdmin = null, adminOrders = [];

function applyUntil(until, persist) {
  S.until = Number(until) || 0;
  const was = S.premium;
  S.premium = S.until > Date.now();
  if (persist && S.user) writeCache(S.user.uid, S.until);
  clearTimeout(S.expTimer);
  if (S.premium) { const ms = Math.min(S.until - Date.now() + 1000, 2147000000); S.expTimer = setTimeout(() => { applyUntil(S.until, false); refreshLocks(); buildDock(); renderIfOpen(); }, ms); }
  return was;
}
function isAdmin() { return !!(S.user && S.user.emailVerified && lc(S.user.email) === lc(CONFIG.ADMIN_EMAIL)); }
function isVipCat(k) {
  return typeof k === "string" && !!k && !CONFIG.FREE_CATEGORIES.includes(k) && CONFIG.VIP_CATEGORY_RULES.some((r) => r.test(k));
}
// ปุ่มหมวดจริงลงท้ายด้วย "N ຄຳ" (ปุ่มกลุ่มลงท้าย "N ໝວດ", ปุ่มพิเศษไม่มีจำนวน) — อ่านจากข้อความ เพราะสคริปต์ภาษาของแอปอาจแปลง <span> เป็นข้อความล้วน
const isCatBtn = (b) => !b.classList.contains("gh") && /\d+\s*ຄຳ\s*$/.test((b.textContent || "").replace(/🔒/g, ""));
const catName = (b) => (b.textContent || "").replace(/🔒/g, "").replace(/\s*\d+\s*ຄຳ\s*$/, "").replace(/^[^\p{L}\p{N}]+/u, "").trim();
const locked = (k) => !CONFIG.FREE_FOR_ALL && isVipCat(k) && !S.premium;
const pendingOrder = () => S.orders.find((o) => o.status === "pending");
const lastOrder = () => S.orders[0];

function toast(msg, err) {
  const t = document.createElement("div");
  t.className = "vip-toast" + (err ? " err" : ""); t.setAttribute("role", "status"); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 4200);
}

/* ───────────── 4) Init ───────────── */
function init() {
  injectMarkup();
  hookCategories();
  buildDock();
  $("vip-close").onclick = closeModal;
  $("vip-modal").addEventListener("click", (e) => { if (e.target.id === "vip-modal") closeModal(); });
  $("vip-admin-close").onclick = closeAdmin;
  $("vip-admin").addEventListener("click", (e) => { if (e.target.id === "vip-admin") closeAdmin(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModal(); closeAdmin(); } });
  onAuthStateChanged(auth, onAuth);
  window.LaoRusVIP = { open: openModal, isPremium: () => S.premium, until: () => S.until };
}

function injectMarkup() {
  const tpl = document.getElementById("vip-markup-tpl");
  if (tpl) document.body.appendChild(tpl.content.cloneNode(true));
}

/* ───────────── 5) Auth + realtime listeners ───────────── */
async function onAuth(user) {
  [unsubUser, unsubOrders, unsubAdmin].forEach((u) => u && u());
  unsubUser = unsubOrders = unsubAdmin = null;
  S.user = user; S.premium = false; S.until = 0; S._seenFalse = false; clearTimeout(S.expTimer);
  if (user) applyUntil(readCache(user.uid), false);   // จำสถานะที่เคยซื้อไว้ทันที (ก่อน Firestore ตอบ)
  S.orders = []; S.ready = !user; adminOrders = [];
  refreshLocks(); renderIfOpen(); buildDock();
  if (!user) return;

  // ฟังสิทธิ์แบบ real-time → ปลดล็อกอัตโนมัติเมื่อแอดมินอนุมัติ
  unsubUser = onSnapshot(doc(db, "vip", user.uid), (snap) => {
    const until = snap.exists() && snap.data().premiumUntil && snap.data().premiumUntil.toMillis ? snap.data().premiumUntil.toMillis() : 0;
    const was = applyUntil(until, true);
    S.ready = true;
    if (S.premium && !was && S._seenFalse) { S.step = "active"; toast("🎉 ປົດລັອກ VIP ແລ້ວ! ໃຊ້ງານໝວດພຣີມຽມໄດ້ເລີຍ"); }
    if (!S.premium) S._seenFalse = true;
    refreshLocks(); renderIfOpen(); buildDock();
  }, (e) => { console.warn("VIP snapshot:", e); S.ready = true; renderIfOpen(); });

  // ฟังรายการแจ้งโอนของตัวเอง
  unsubOrders = onSnapshot(query(collection(db, "orders"), where("uid", "==", user.uid)), (snap) => {
    S.orders = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
    renderIfOpen();
  }, (e) => console.warn("VIP orders snapshot:", e));

  if (isAdmin()) {
    unsubAdmin = onSnapshot(query(collection(db, "orders"), where("status", "==", "pending")), (snap) => {
      adminOrders = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => millis(a.createdAt) - millis(b.createdAt));
      buildDock(); if (!$("vip-admin").hidden) renderAdmin();
    }, (e) => { console.warn("VIP admin snapshot:", e); toast("ອ່ານລາຍການ Admin ບໍ່ໄດ້ (ກວດ Security Rules)", true); });
  }
}

async function refreshStatus() {
  if (!S.user) return;
  const btn = $("vip-refresh"); if (btn) btn.disabled = true;
  try {
    const u = await getDocFromServer(doc(db, "vip", S.user.uid));
    applyUntil(u.exists() && u.data().premiumUntil && u.data().premiumUntil.toMillis ? u.data().premiumUntil.toMillis() : 0, true);
    const os = await getDocsFromServer(query(collection(db, "orders"), where("uid", "==", S.user.uid)));
    S.orders = os.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => millis(b.createdAt) - millis(a.createdAt));
    refreshLocks(); buildDock(); renderIfOpen();
    toast(S.premium ? "✅ ສິດ VIP ຖືກຕ້ອງ" : "ອັບເດດສະຖານະແລ້ວ");
  } catch (e) { toast("ເຊື່ອມຕໍ່ບໍ່ໄດ້ ກະລຸນາລອງໃໝ່", true); }
  finally { const b = $("vip-refresh"); if (b) b.disabled = false; }
}

/* ───────────── 6) Category locking ───────────── */
function hookCategories() {
  const tabs = $("tabs"); if (!tabs) return;
  // (a) กดหมวดที่ล็อก → เปิด modal VIP แทน (capture ก่อน onclick เดิม)
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (isCatBtn(b) && locked(catName(b))) { e.stopImmediatePropagation(); e.preventDefault(); openModal("offer"); }
  }, true);
  // (b) ใส่ป้าย 🔒 ทุกครั้งที่แอปวาดรายการหมวดใหม่
  let busy = false;
  new MutationObserver(() => { if (busy) return; busy = true; try { refreshLocks(); } finally { busy = false; } }).observe(tabs, { childList: true, subtree: true });
  // (c) กันทางลัดอื่น ๆ: ถ้า cur เป็นหมวดล็อก ให้เด้งกลับไปสุ่ม
  try {
    const od = window.draw;
    if (typeof od === "function" && typeof window.cur !== "undefined") {
      window.draw = function () {
        if (locked(window.cur)) { window.cur = window.RND; openModal("offer"); }
        return od.apply(this, arguments);
      };
    }
  } catch (_) {}
  refreshLocks();
}
function refreshLocks() {
  const tabs = $("tabs"); if (!tabs) return;
  tabs.querySelectorAll("button").forEach((b) => {
    if (!isCatBtn(b)) return;
    const on = locked(catName(b));
    b.classList.toggle("vip-locked", on);
    const old = b.querySelector(":scope > .vip-lock-badge");
    if (on && !old) { const s = document.createElement("span"); s.className = "vip-lock-badge"; s.textContent = "🔒"; b.appendChild(s); }
    if (!on && old) old.remove();
  });
  // ถ้าผู้ใช้อยู่ในหมวดที่เพิ่งถูกล็อก (เช่น ออกจากระบบ/สลับบัญชี) ให้เด้งกลับไปหมวดสุ่ม
  if (typeof window.cur !== "undefined" && locked(window.cur) && typeof window.draw === "function") { window.cur = window.RND; try { window.draw(); } catch (_) {} }
}

/* ───────────── 7) Dock buttons ───────────── */
function buildDock() {
  const dock = $("dock"); if (!dock) return;
  let b = $("dk-vip");
  if (CONFIG.FREE_FOR_ALL) { if (b) b.remove(); } else if (!b) { b = document.createElement("button"); b.id = "dk-vip"; b.type = "button"; b.onclick = () => openModal(); dock.appendChild(b); }
  if (b && !CONFIG.FREE_FOR_ALL) { b.classList.toggle("vip-dk-on", S.premium);
  b.innerHTML = `<span class="di">👑</span><span>${S.premium ? "VIP ✓" : "VIP"}</span>`; }
  let a = $("dk-vipadmin");
  if (isAdmin()) {
    if (!a) { a = document.createElement("button"); a.id = "dk-vipadmin"; a.type = "button"; a.onclick = openAdmin; dock.appendChild(a); }
    a.innerHTML = `<span class="di">🛠</span><span>Admin${adminOrders.length ? " (" + adminOrders.length + ")" : ""}</span>`;
  } else if (a) a.remove();
}

/* ───────────── 8) Learner modal ───────────── */
let lastFocus = null;
function openModal(step) {
  if (CONFIG.FREE_FOR_ALL && !isAdmin()) return;
  lastFocus = document.activeElement;
  S.step = step || (S.premium ? "active" : "offer");
  $("vip-modal").hidden = false; document.body.style.overflow = "hidden";
  render(); $("vip-close").focus();
}
function closeModal() {
  if ($("vip-modal").hidden) return;
  $("vip-modal").hidden = true; document.body.style.overflow = "";
  if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (_) {}
}
function renderIfOpen() { if (!$("vip-modal").hidden) render(); }

function render() {
  const body = $("vip-body");
  if (!S.user) return renderLogin(body);
  if (!S.ready) { body.innerHTML = `<div class="vip-center"><div class="vip-spin"></div><p>ກຳລັງໂຫຼດສະຖານະ…</p></div>`; return; }
  if (pendingOrder()) return renderPending(body, pendingOrder());
  if (S.premium && S.step !== "offer" && S.step !== "pay") return renderActive(body);
  if (S.step === "pay") return renderPay(body);
  return renderOffer(body);
}

function benefitsHtml() {
  return `<div class="vip-crown">👑</div>
  <ul class="vip-list">
    <li>ປົດລັອກໝວດພຣີມຽມທັງໝົດ: ບົດສົນທະນາວຽກ / ທຸລະກິດ</li>
    <li>ຄຳສັບສະເພາະທາງ: ແພດ, ກົດໝາຍ, ເຕັກໂນໂລຢີ, ວິທະຍາສາດ</li>
    <li>ສຳນວນ ແລະ ພາສິດ, ຊຸດກິລິຍາຍາວ</li>
    <li>ນັບວັນເລີ່ມແຕ່ແອດມິນອະນຸມັດ · ຜູກສິດກັບບັນຊີ — ປ່ຽນເຄື່ອງ ຫຼື ຣີເຟຣຊ ສິດບໍ່ຫາຍ</li>
  </ul>`;
}
function plansHtml() {
  return `<div class="vip-plans" role="radiogroup" aria-label="ເລືອກແພັກເກັດ">` + CONFIG.PLANS.map((p) => `
    <button type="button" class="vip-plan${S.plan === p.id ? " on" : ""}" data-plan="${p.id}" role="radio" aria-checked="${S.plan === p.id}">
      <b>${esc(p.label)}</b><span>${fmtLak(p.amount)}</span><small>≈ ${Math.round(p.amount / p.months).toLocaleString("en-US")} LAK/ເດືອນ</small>
    </button>`).join("") + `</div>`;
}

function renderLogin(body) {
  const up = S.loginMode === "up";
  body.innerHTML = benefitsHtml() + `
  <p class="vip-note">🔐 ກະລຸນາເຂົ້າສູ່ລະບົບກ່ອນ ເພື່ອຜູກສິດ VIP ເຂົ້າກັບບັນຊີຂອງທ່ານ</p>
  <div id="vip-lerr" class="vip-warn" hidden></div>
  <button class="vip-btn" id="vip-google" type="button">Google</button>
  <div class="vip-f"><label for="vip-em">ອີເມລ</label><input id="vip-em" type="email" autocomplete="email" inputmode="email"></div>
  <div class="vip-f"><label for="vip-pw">ລະຫັດຜ່ານ</label><input id="vip-pw" type="password" autocomplete="${up ? "new-password" : "current-password"}"></div>
  <button class="vip-btn go" id="vip-login" type="button">${up ? "ສະໝັກບັນຊີ" : "ເຂົ້າສູ່ລະບົບ"}</button>
  <button class="vip-btn" id="vip-switch" type="button">${up ? "ມີບັນຊີແລ້ວ? ເຂົ້າສູ່ລະບົບ" : "ຍັງບໍ່ມີບັນຊີ? ສະໝັກ"}</button>`;
  const err = (m) => { const e = $("vip-lerr"); e.textContent = m; e.hidden = !m; };
  const run = async (fn) => { try { err(""); await fn(); } catch (e) { err(window.LRFB.friendly(e)); } };
  $("vip-google").onclick = () => run(() => window.LRFB.google());
  $("vip-switch").onclick = () => { S.loginMode = up ? "in" : "up"; render(); };
  $("vip-login").onclick = () => run(async () => {
    const em = $("vip-em").value.trim(), pw = $("vip-pw").value;
    if (!/^\S+@\S+\.\S+$/.test(em) || !pw) throw { code: "auth/invalid-email" };
    if (up && pw.length < 8) throw { code: "auth/weak-password" };
    await (up ? window.LRFB.signUp(em, pw) : window.LRFB.signIn(em, pw));
  });
}

function renderOffer(body) {
  const rej = lastOrder() && lastOrder().status === "rejected";
  const p = planById(S.plan);
  body.innerHTML = (rej ? `<div class="vip-warn">❌ ການແຈ້ງໂອນຄັ້ງກ່ອນຖືກປະຕິເສດ ກະລຸນາກວດສະລິບ ແລ້ວສົ່ງໃໝ່ ຫຼື ຕິດຕໍ່ແອດມິນ</div>` : "")
    + (S.premium ? `<div class="vip-ok">ຕໍ່ອາຍຸ: ວັນໃໝ່ຈະບວກຕໍ່ຈາກວັນໝົດອາຍຸເດີມ (${fmtDate(S.until)})</div>` : "")
    + benefitsHtml() + plansHtml()
    + `<p class="vip-note">ບັນຊີ: ${esc(S.user.email)}</p>
    <button class="vip-btn go" id="vip-next" type="button">ຊຳລະເງິນ ${fmtLak(p.amount)} · ${esc(p.label)}</button>
    ${waBtn("ສະບາຍດີ ຂ້ອຍຢາກສອບຖາມກ່ຽວກັບ LaoRus VIP")}
    ${S.premium ? '<button class="vip-btn" id="vip-back0" type="button">← ກັບຄືນ</button>' : ""}`;
  body.querySelectorAll(".vip-plan").forEach((b) => (b.onclick = () => { S.plan = b.dataset.plan; render(); }));
  $("vip-next").onclick = () => { S.step = "pay"; render(); };
  const bk = $("vip-back0"); if (bk) bk.onclick = () => { S.step = "active"; render(); };
}

function renderPay(body) {
  const p = planById(S.plan);
  body.innerHTML = `
  <div class="vip-pay">
    <p class="vip-note" style="margin:0">ສະແກນ QR ດ້ວຍແອັບທະນາຄານ (${esc(CONFIG.BANK_NAME)})</p>
    <img id="lao-qr-img" class="vip-qr" alt="LAO QR ${esc(p.label)} ${p.amount}" src="${esc(p.qr)}" />
    <div>ຊື່ບັນຊີ</div><div class="acc">${esc(CONFIG.ACCOUNT_NAME)}</div><div class="vip-note" style="margin:0">${esc(CONFIG.ACCOUNT_NO)}</div>
    <div style="margin-top:6px">ຍອດໂອນ</div><div class="amt">${fmtLak(p.amount)}</div><div class="vip-note" style="margin:2px 0 0">ແພັກເກັດ ${esc(p.label)} · ໂອນຍອດໃຫ້ຖືກຕ້ອງຕາມແພັກເກັດ (QR ບໍ່ໄດ້ກຳນົດຍອດ ໃຫ້ພິມຍອດເອງ)</div>
  </div>
  <div id="vip-ferr" class="vip-warn" hidden></div>
  <div class="vip-f"><label for="vip-slip">1) ອັບໂຫຼດຮູບສະລິບໂອນເງິນ</label><input id="vip-slip" type="file" accept="image/*"><img id="vip-prev" class="vip-prev" alt=""></div>
  <div class="vip-f"><label for="vip-ref">2) ເລກທີອ້າງອີງ (Transaction Ref)</label><input id="vip-ref" type="text" autocomplete="off" maxlength="60"></div>
  <div class="vip-f"><label for="vip-wa">3) ເບີໂທ / WhatsApp ສຳລັບຕິດຕໍ່ກັບ (ບໍ່ບັງຄັບ)</label><input id="vip-wa" type="tel" inputmode="tel" placeholder="85620xxxxxxxx" maxlength="20"></div>
  <button class="vip-btn go" id="vip-submit" type="button">ສົ່ງຫຼັກຖານການໂອນ</button>
  ${waBtn("ສະບາຍດີ ຂ້ອຍມີບັນຫາໃນການຊຳລະ LaoRus VIP ອີເມລ: " + S.user.email)}
  <button class="vip-btn" id="vip-back" type="button">← ກັບຄືນ</button>`;
  const prev = $("vip-prev");
  $("vip-slip").onchange = (e) => {
    const f = e.target.files[0]; if (!f) { prev.style.display = "none"; return; }
    prev.src = URL.createObjectURL(f); prev.style.display = "block";
  };
  $("vip-back").onclick = () => { S.step = "offer"; render(); };
  $("vip-submit").onclick = submitOrder;
}

function renderPending(body, o) {
  const ph = (S.user.email || "");
  body.innerHTML = `<div class="vip-center">
    <div class="vip-spin" aria-hidden="true"></div>
    <h3>⏳ ກຳລັງກວດສອບຍອດເງິນ</h3>
    <p>ປົກກະຕິໃຊ້ເວລາບໍ່ເກີນ 15–30 ນາທີ</p>
    <p class="vip-note">ທ່ານປິດໜ້ານີ້ໄດ້ ເມື່ອແອດມິນອະນຸມັດ ໝວດ VIP ຈະປົດລັອກອັດຕະໂນມັດ ບໍ່ຕ້ອງຣີໂຫຼດ</p>
    <p class="vip-oid">ລະຫັດລາຍການ: ${esc(o.orderId || o.id)}<br>Ref: ${esc(o.refNumber)} · ${fmtLak(o.amountLak)}${o.months ? " · " + o.months + " ເດືອນ" : ""}</p>
  </div>
  <button class="vip-btn go" id="vip-refresh" type="button">🔄 ຣີເຟຣຊສະຖານະສິດ</button>
  ${waBtn(`ສະບາຍດີ ຂ້ອຍສົ່ງສະລິບ LaoRus VIP ແລ້ວ ລະຫັດ: ${o.orderId || o.id} ອີເມລ: ${ph}`)}`;
  $("vip-refresh").onclick = refreshStatus;
}

function renderActive(body) {
  const d = daysLeft(S.until), soon = d <= 7;
  body.innerHTML = `<div class="vip-center"><div class="vip-crown">🎉</div><h3>ທ່ານເປັນສະມາຊິກ VIP ແລ້ວ</h3>
  <div class="vip-ok">ປົດລັອກໝວດພຣີມຽມທັງໝົດແລ້ວ · ບັນຊີ ${esc(S.user.email)}</div>
  <p class="vip-note">ໃຊ້ໄດ້ຮອດ <b>${fmtDate(S.until)}</b> · ເຫຼືອ <b>${d}</b> ວັນ</p>
  ${soon ? '<div class="vip-warn">⏰ ໃກ້ໝົດອາຍຸ — ຕໍ່ອາຍຸໄດ້ເລີຍ ວັນຈະບວກຕໍ່ໃຫ້</div>' : ""}</div>
  <button class="vip-btn go" id="vip-done" type="button">ເລີ່ມຮຽນ</button>
  <button class="vip-btn" id="vip-renew" type="button">➕ ຕໍ່ອາຍຸ</button>
  <button class="vip-btn" id="vip-refresh" type="button">🔄 ຣີເຟຣຊສະຖານະສິດ</button>`;
  $("vip-done").onclick = closeModal; $("vip-refresh").onclick = refreshStatus;
  $("vip-renew").onclick = () => { S.step = "offer"; render(); };
}

/* ───────────── 9) Submit order ───────────── */
function compressImage(file, maxSide = 960) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      let q = 0.7, out = c.toDataURL("image/jpeg", q);
      while (out.length > 700000 && q > 0.3) { q -= 0.1; out = c.toDataURL("image/jpeg", q); }
      out.length > 850000 ? reject(new Error("big")) : resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("img")); };
    img.src = url;
  });
}
const genOrderId = () => "LR-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2, 6).toUpperCase();

async function submitOrder() {
  if (S.busy) return;
  const ferr = $("vip-ferr"), fail = (m) => { ferr.textContent = m; ferr.hidden = false; ferr.scrollIntoView({ block: "nearest" }); };
  ferr.hidden = true;
  const file = $("vip-slip").files[0], ref = $("vip-ref").value.trim(), wa = $("vip-wa").value.replace(/[\s\-()+]/g, "");
  if (!file || !file.type.startsWith("image/")) return fail("ກະລຸນາອັບໂຫຼດຮູບສະລິບ");
  if (ref.length < 4) return fail("ກະລຸນາໃສ່ເລກທີອ້າງອີງ (ຢ່າງໜ້ອຍ 4 ຕົວ)");
  if (wa && !/^\d{8,15}$/.test(wa)) return fail("ເບີບໍ່ຖືກຕ້ອງ (ໃສ່ເປັນຕົວເລກ ພ້ອມລະຫັດປະເທດ ເຊັ່ນ 85620xxxxxxxx) ຫຼື ປ່ອຍຫວ່າງ");
  if (pendingOrder()) return;
  S.busy = true; const btn = $("vip-submit"); btn.disabled = true; btn.textContent = "ກຳລັງສົ່ງ…";
  try {
    const plan = planById(S.plan);
    const slip = await compressImage(file);
    const orderId = genOrderId();
    await setDoc(doc(db, "orders", orderId), {
      orderId, uid: S.user.uid, email: S.user.email, planId: plan.id, months: plan.months, amountLak: plan.amount, refNumber: ref,
      slipImageUrl: slip, whatsappContact: wa, status: "pending", createdAt: serverTimestamp()
    });
    toast("ສົ່ງຫຼັກຖານແລ້ວ ກຳລັງກວດສອບ");
    // onSnapshot ຂອງ orders ຈະສະຫຼັບເປັນໜ້າ "ກຳລັງກວດສອບ" ເອງ
  } catch (e) {
    console.warn("VIP submit:", e);
    S.busy = false; if ($("vip-submit")) { $("vip-submit").disabled = false; $("vip-submit").textContent = "ສົ່ງຫຼັກຖານການໂອນ"; }
    return fail(e && e.code === "permission-denied" ? "ບໍ່ມີສິດບັນທຶກ (ກວດ Firestore Rules)" : "ສົ່ງບໍ່ສຳເລັດ ກະລຸນາລອງໃໝ່");
  }
  S.busy = false;
}

/* ───────────── 10) Admin panel ───────────── */
function openAdmin() { if (!isAdmin()) return; $("vip-admin").hidden = false; document.body.style.overflow = "hidden"; renderAdmin(); }
function closeAdmin() { if ($("vip-admin").hidden) return; $("vip-admin").hidden = true; document.body.style.overflow = ""; }

function renderAdmin() {
  const b = $("vip-admin-body");
  if (!isAdmin()) { b.innerHTML = `<p class="vip-warn">ບໍ່ມີສິດ Admin</p>`; return; }
  if (!adminOrders.length) { b.innerHTML = `<p class="vip-center vip-note">ບໍ່ມີລາຍການລໍຖ້າ ✅</p>`; return; }
  b.innerHTML = adminOrders.map((o) => `
  <div class="vip-order" data-id="${esc(o.id)}">
    <div class="row"><b>${esc(o.email)}</b><span>${fmtLak(o.amountLak)}</span></div>
    <div>Ref: <b>${esc(o.refNumber)}</b></div>
    <div>ແພັກເກັດ: <b>${esc(o.months || "?")} ເດືອນ</b>${o.whatsappContact ? ` · ຕິດຕໍ່: <a href="https://wa.me/${esc(o.whatsappContact)}" target="_blank" rel="noopener" style="color:#25d366">${esc(o.whatsappContact)}</a>` : ""}</div>
    <div class="vip-oid">${esc(o.orderId)} · ${o.createdAt && o.createdAt.toDate ? esc(o.createdAt.toDate().toLocaleString()) : ""}</div>
    <button class="vip-btn" data-act="slip" type="button">🖼 ເບິ່ງສະລິບ</button>
    <div class="acts"><button class="vip-btn appr" data-act="ok" type="button">ອະນຸມັດ (Approve)</button><button class="vip-btn rej" data-act="no" type="button">ປະຕິເສດ (Reject)</button></div>
  </div>`).join("");
  b.querySelectorAll(".vip-order").forEach((card) => {
    const o = adminOrders.find((x) => x.id === card.dataset.id);
    card.querySelector('[data-act="slip"]').onclick = () => {
      const w = document.createElement("div"); w.className = "vip-bg"; w.style.zIndex = 2147483000;
      w.innerHTML = `<div class="vip-sheet"><div class="vip-hd"><h2>ສະລິບ</h2><button class="vip-x" type="button" aria-label="ປິດ">✕</button></div><img class="vip-slipimg" alt="slip"></div>`;
      w.querySelector("img").src = o.slipImageUrl;
      const close = () => w.remove(); w.querySelector("button").onclick = close; w.onclick = (e) => { if (e.target === w) close(); };
      document.body.appendChild(w);
    };
    card.querySelector('[data-act="ok"]').onclick = () => decide(o, "approved", card);
    card.querySelector('[data-act="no"]').onclick = () => decide(o, "rejected", card);
  });
}

async function decide(o, status, card) {
  if (!isAdmin()) return;
  if (!confirm(status === "approved" ? `ອະນຸມັດ ${o.email} ?` : `ປະຕິເສດ ${o.email} ?`)) return;
  card.querySelectorAll("button").forEach((x) => (x.disabled = true));
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, "orders", o.id), { status, reviewedAt: serverTimestamp(), reviewedBy: S.user.email });
    if (status === "approved") {
      const months = Number(o.months) || (CONFIG.PLANS.find((p) => p.amount === o.amountLak) || {}).months;
      if (!months) throw new Error("unknown plan");
      const cur = await getDocFromServer(doc(db, "vip", o.uid));
      const old = cur.exists() && cur.data().premiumUntil && cur.data().premiumUntil.toMillis ? cur.data().premiumUntil.toMillis() : 0;
      const until = addMonths(Math.max(old, Date.now()), months);
      batch.set(doc(db, "vip", o.uid), {
        email: o.email, planId: o.planId || "", months, amountLak: o.amountLak, lastOrderId: o.id,
        premiumUntil: Timestamp.fromMillis(until), unlockedAt: cur.exists() && cur.data().unlockedAt ? cur.data().unlockedAt : serverTimestamp(), updatedAt: serverTimestamp()
      }, { merge: true });
    }
    await batch.commit();
    toast(status === "approved" ? "✅ ອະນຸມັດແລ້ວ — ນັບວັນເລີ່ມແລ້ວ" : "ປະຕິເສດແລ້ວ");
  } catch (e) {
    console.warn("VIP decide:", e); toast("ບັນທຶກບໍ່ສຳເລັດ: " + (e.code || e.message), true);
    card.querySelectorAll("button").forEach((x) => (x.disabled = false));
  }
}

/* ───────────── 11) Start (ต้องอยู่ท้ายไฟล์ เพื่อให้ const ทั้งหมดถูกประกาศก่อน) ───────────── */
if (!db || !auth) console.warn("VIP module disabled: Firebase app/auth not found");
else init();
