/* === SQUAD CORE: Sabitler, Puan Tablosu, PP, Yönetici & Üye Girişi === */

const WORKER_BASE = "https://squad-admin.ayazinlikocer.workers.dev";
const API_URL = WORKER_BASE + "/api/scoreboard";
const AVATAR_API = WORKER_BASE + "/api/avatar";
const BANNER_API = WORKER_BASE + "/api/banner";
const MEMBER_AUTH_API = WORKER_BASE + "/api/member-auth";
const POLLS_API = WORKER_BASE + "/api/polls";
const PUSH_API = WORKER_BASE + "/api/push";
const LOGS_API = WORKER_BASE + "/api/logs";
const COMMENTS_API = WORKER_BASE + "/api/comments";
const CHANGELOG_API = WORKER_BASE + "/api/changelog";
const SEEN_CHANGELOG_KEY = "squad_seen_changelog";
const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
const MAX_BANNER_BYTES = 10 * 1024 * 1024;
const $ = id => document.getElementById(id);
const TOKEN_KEY = "squad_score_admin_password";
const MEMBER_AUTH_KEY = "squad_member_auth";
const ADMIN_MEMBER_IDS = new Set(["9df39541-d6da-404a-b9e9-1693002bbae9"]); // Hazım (yönetici — üye girişi ve oy kullanma dışı, anket hedefi olabilir)
const isAdminMember = m => !!m && ADMIN_MEMBER_IDS.has(m.id);
let data = { categories: [], members: [] }, isAdmin = false, dirty = false, avatarTargetId = null, bannerTargetId = null;
let memberPins = {}, pollsData = [], logsData = [], changelogData = [], logLimit = 10;
let savedScoresSnapshot = {}, pendingLogNotes = {};
let myPerms = { mediaDirect: false, polls: false, scores: false };
let memberPermsMap = {};
let memberTagsMap = {};
const canEditScores = () => isAdmin || !!myPerms.scores;
const canManagePolls = () => isAdmin || !!myPerms.polls;
const openPollComments = new Set();
const commentsCache = {};
let activeModalComment = null;

window.addEventListener("beforeunload", e => {
  if (!dirty) return;
  e.preventDefault();
  e.returnValue = "";
});

function esc(v) { return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function setStatus(id, msg, type = "") { const el = $(id); if (!el) return; el.textContent = msg; el.className = "status " + type; }
function memberTagHtml(memberId) {
  const custom = String(memberTagsMap[memberId] || "").trim();
  if (ADMIN_MEMBER_IDS.has(memberId)) {
    return `<span class="member-tag-badge admin-glow">${esc(custom || "Yönetici")}</span>`;
  }
  const t = custom;
  return t ? `<span class="member-tag-badge">${esc(t)}</span>` : "";
}

function avatarHtml(m) {
  if (m.avatar && m.avatar.type) {
    const src = `${AVATAR_API}/${encodeURIComponent(m.id)}?v=${m.avatar.v || 1}`;
    if (m.avatar.type === "video") {
      return `<div class="avatar" data-pp-open="${esc(m.id)}" title="Büyütmek için tıkla"><video autoplay muted loop playsinline preload="metadata" src="${src}"></video></div>`;
    }
    return `<div class="avatar" data-pp-open="${esc(m.id)}" title="Büyütmek için tıkla"><img src="${src}" alt="${esc(m.name)}" loading="lazy"></div>`;
  }
  const initial = (String(m.name || "?").trim()[0] || "?").toLocaleUpperCase("tr");
  return `<div class="avatar" title="${esc(m.name)}">${esc(initial)}</div>`;
}

function openPpModal(member) {
  if (!member || !member.avatar) return;
  const src = `${AVATAR_API}/${encodeURIComponent(member.id)}?v=${member.avatar.v || 1}`;
  $("ppModalName").textContent = member.name;
  const body = $("ppModalBody");
  body.replaceChildren();
  if (member.avatar.type === "video") {
    const v = document.createElement("video");
    v.src = src;
    v.controls = true;
    v.autoplay = true;
    v.loop = true;
    v.playsInline = true;
    body.append(v);
  } else {
    const img = document.createElement("img");
    img.src = src;
    img.alt = member.name;
    body.append(img);
  }
  $("ppModal").classList.remove("hidden");
}

function closePpModal() {
  $("ppModal").classList.add("hidden");
  $("ppModalBody").replaceChildren();
}
$("ppModalClose").onclick = closePpModal;
$("ppModal").onclick = e => { if (e.target === $("ppModal")) closePpModal(); };
document.addEventListener("keydown", e => { if (e.key === "Escape") { closePpModal(); closeAdminModal(); closeMemberModal(); closePushModal(); closeCommentsModal(); closeChangelogModal(); } });


function updateAuthGateUI() {
  // Kayıtlı yönetici oturumu doğrulanırken giriş ekranını gösterme
  const authed = isAdmin || !!getMemberAuth() || !!localStorage.getItem(TOKEN_KEY);
  $("authGateWall")?.classList.toggle("hidden", authed);
  $("appShell")?.classList.toggle("hidden", !authed);
  $("siteNav")?.classList.toggle("hidden", !authed);
  $("pushTrigger")?.classList.toggle("hidden", !authed);
}

async function loadRosterForLogin() {
  try {
    const r = await fetch(MEMBER_AUTH_API + "/roster?_=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const res = await r.json().catch(() => ({}));
    if (Array.isArray(res.members) && res.members.length && !data.members.length) {
      data.members = res.members.map(m => ({ id: m.id, name: m.name, scores: {} }));
      syncMemberAndPollSelects();
    }
  } catch {}
}

let scoreboardLoaded = false;
function authHeaders() {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) return { "X-Admin-Password": t };
  const m = getMemberAuth();
  return m ? { "X-Member-Id": m.memberId, "X-Member-Pin": m.pin } : {};
}

async function loadData() {
  try {
    const r = await fetch(API_URL + "?_=" + Date.now(), { headers: authHeaders(), cache: "no-store" });
    if (r.status === 401) {
      scoreboardLoaded = false;
      data = { categories: [], members: [] };
      updateAuthGateUI();
      await loadRosterForLogin();
      return;
    }
    if (!r.ok) throw Error("HTTP " + r.status);
    data = await r.json();
    if (!Array.isArray(data.categories)) data.categories = [];
    if (!Array.isArray(data.members)) data.members = [];
    scoreboardLoaded = true;
    snapshotScores();
    render();
    setStatus("publicStatus", "");
  } catch (e) {
    setStatus("publicStatus", "Veriler yüklenemedi. Cloudflare Worker ve GitHub ayarlarını kontrol et.", "err");
    $("members").innerHTML = '<p class="empty">Veriler yüklenemedi.</p>';
  }
}
window.loadData = loadData;
window.canEditScores = canEditScores;
window.getScoreboardData = () => ({ data, catSign, catWeight, fmtNum });

function catSign(c) {
  return (c.type === "negative" || c.polarity === "negative") ? -1 : 1;
}
function catWeight(c) {
  const w = Number(c?.weight);
  return Number.isFinite(w) && w > 0 ? w : 1;
}
function fmtNum(n) {
  const r = Math.round(Number(n || 0) * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}
function total(m) {
  return data.categories.reduce((s, c) => s + catSign(c) * catWeight(c) * (Number(m.scores?.[c.id]) || 0), 0);
}

function render() {
  const q = $("search").value.trim().toLocaleLowerCase("tr");
  let ms = data.members.filter(m => String(m.name || "").toLocaleLowerCase("tr").includes(q));
  if ($("sort").value === "score") ms.sort((a, b) => total(b) - total(a));
  else ms.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "tr"));
  const host = $("members");
  if (!ms.length) {
    host.innerHTML = '<p class="empty">Henüz üye yok. Yönetici panelinden üye eklenebilir.</p>';
    renderCategories();
    return;
  }
  const memberAuth = getMemberAuth();
  const scoreNotifOn = typeof window.isScoreNotifySubscribed === "function" && window.isScoreNotifySubscribed();
  host.innerHTML = ms.map(m => {
    const isMyCard = (isAdmin && isAdminMember(m)) || (!!memberAuth && memberAuth.memberId === m.id);
    const canEditPp = isAdmin || (memberAuth && memberAuth.memberId === m.id);
    const hasBanner = !!(m.banner && m.banner.v);
    const bannerStyle = hasBanner
      ? ` style="--member-banner:url('${BANNER_API}/${encodeURIComponent(m.id)}?v=${encodeURIComponent(m.banner.v)}')"`
      : "";
    const scoreNotifBtn = isMyCard
      ? `<button type="button" class="small${scoreNotifOn ? " push-active-btn" : ""}" data-score-notify-btn="1">${scoreNotifOn ? "🔔 Puan Bildirimi: Açık" : "🔕 Puan Bildirimi"}</button>`
      : "";
    const bar = canEditPp
      ? `<div class="member-admin-bar"><button type="button" class="small" data-pp-upload="${esc(m.id)}">📷 PP Ekle / Değiştir</button>${m.avatar ? `<button type="button" class="small" data-pp-remove="${esc(m.id)}">PP Kaldır</button>` : ""}<button type="button" class="small" data-banner-upload="${esc(m.id)}">Arka Plan</button>${hasBanner ? `<button type="button" class="small" data-banner-remove="${esc(m.id)}">Arka Plan Kaldır</button>` : ""}${scoreNotifBtn}${isAdmin ? `<button type="button" class="small" style="color:#ff8d8d" data-remove-member="${esc(m.id)}">Üyeyi sil</button>` : ""}</div>`
      : "";
    return `<details class="member${hasBanner ? " has-banner" : ""}"${bannerStyle}><summary class="member-head"><div class="member-summary"><span class="member-chevron">▶</span>${avatarHtml(m)}<span class="member-name">${esc(m.name)}</span>${memberTagHtml(m.id)}</div><div class="right"><span class="member-total">TOPLAM ${fmtNum(total(m))}</span></div></summary><div class="member-details">${bar}${data.categories.length ? data.categories.map(c => `<div class="category-row"><div class="category-name">${esc(c.name)}<span class="category-kind">${catSign(c) < 0 ? "−" : "+"}${fmtNum(catWeight(c))} puan</span></div><div class="controls">${canEditScores() ? `<button type="button" class="minus" data-score="-1" data-member="${esc(m.id)}" data-cat="${esc(c.id)}" aria-label="${esc(c.name)} puan azalt">−</button>` : ""}<span class="value">${Number(m.scores?.[c.id]) || 0}</span>${canEditScores() ? `<button type="button" class="plus" data-score="1" data-member="${esc(m.id)}" data-cat="${esc(c.id)}" aria-label="${esc(c.name)} puan artır">+</button>` : ""}</div></div>`).join("") : '<p class="empty">Henüz kategori yok.</p>'}</div></details>`;
  }).join("");

  host.querySelectorAll("[data-pp-open]").forEach(el => el.onclick = e => {
    e.preventDefault();
    e.stopPropagation();
    const m = data.members.find(x => x.id === el.dataset.ppOpen);
    openPpModal(m);
  });

  host.querySelectorAll("[data-pp-upload]").forEach(b => b.onclick = () => {
    avatarTargetId = b.dataset.ppUpload;
    $("avatarPicker").value = "";
    $("avatarPicker").click();
  });

  host.querySelectorAll("[data-pp-remove]").forEach(b => b.onclick = async () => {
    const m = data.members.find(x => x.id === b.dataset.ppRemove);
    await removeAvatarForMember(m);
  });

  host.querySelectorAll("[data-banner-upload]").forEach(b => b.onclick = () => {
    bannerTargetId = b.dataset.bannerUpload;
    $("bannerPicker").value = "";
    $("bannerPicker").click();
  });

  host.querySelectorAll("[data-banner-remove]").forEach(b => b.onclick = async () => {
    const m = data.members.find(x => x.id === b.dataset.bannerRemove);
    await removeBannerForMember(m);
  });

  host.querySelectorAll("[data-score-notify-btn]").forEach(b => b.onclick = async () => {
    if (typeof window.toggleScoreNotify === "function") await window.toggleScoreNotify("publicStatus");
  });

  host.querySelectorAll("[data-score]").forEach(b => b.onclick = () => {
    const m = data.members.find(x => x.id === b.dataset.member);
    if (!m.scores) m.scores = {};
    const k = b.dataset.cat;
    m.scores[k] = (Number(m.scores[k]) || 0) + Number(b.dataset.score);
    dirty = true;
    setStatus("saveStatus", "Kaydedilmemiş değişiklikler var.");
    render();
  });

  host.querySelectorAll("[data-remove-member]").forEach(b => b.onclick = () => {
    const m = data.members.find(x => x.id === b.dataset.removeMember);
    if (m && confirm(`${m.name} silinsin mi?`)) {
      data.members = data.members.filter(x => x.id !== m.id);
      dirty = true;
      render();
      setStatus("saveStatus", "Kaydedilmemiş değişiklikler var.");
    }
  });
  renderCategories();
}

function avatarAuthHeaders(memberId) {
  if (isAdmin) {
    return { mode: "admin", headers: { "X-Admin-Password": localStorage.getItem(TOKEN_KEY) || "" } };
  }
  const auth = getMemberAuth();
  if (auth && auth.memberId === memberId) {
    return { mode: "member", headers: { "X-Member-Id": auth.memberId, "X-Member-Pin": auth.pin } };
  }
  return null;
}

async function removeAvatarForMember(m) {
  if (!m || !confirm(`${m.name} adlı üyenin PP'si kaldırılsın mı?`)) return;
  const authInfo = avatarAuthHeaders(m.id);
  if (!authInfo) { alert("Bu işlem için giriş yapmalısın."); return; }
  const isSelf = authInfo.mode === "member";
  if (isSelf) {
    setStatus("publicStatus", "PP kaldırılıyor...");
    setStatus("memberPpStatus", "PP kaldırılıyor...");
  }
  try {
    const r = await fetch(`${AVATAR_API}/${encodeURIComponent(m.id)}`, {
      method: "DELETE",
      headers: authInfo.headers
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "PP silinemedi.");
    delete m.avatar;
    if (!res.saved) dirty = true;
    render();
    if (res.saved) {
      setStatus("publicStatus", "PP'n kaldırıldı ✓", "ok");
      setStatus("memberPpStatus", "PP'n kaldırıldı ✓", "ok");
    } else {
      setStatus("saveStatus", "PP kaldırıldı. Kalıcı olması için 'Değişiklikleri kaydet'e bas.");
    }
  } catch (e) {
    if (isSelf) {
      setStatus("publicStatus", e.message, "err");
      setStatus("memberPpStatus", e.message, "err");
    }
    alert(e.message);
  }
}

$("avatarPicker").onchange = async e => {
  const file = e.target.files[0];
  if (!file || !avatarTargetId) return;
  if (file.size > MAX_AVATAR_BYTES) {
    alert("Profil dosyası en fazla 10 MB olabilir.");
    return;
  }
  const m = data.members.find(x => x.id === avatarTargetId);
  if (!m) return;
  const authInfo = avatarAuthHeaders(m.id);
  if (!authInfo) { alert("Bu işlem için giriş yapmalısın."); return; }
  const isSelf = authInfo.mode === "member";
  if (isSelf) {
    setStatus("publicStatus", "PP yükleniyor...");
    setStatus("memberPpStatus", "PP yükleniyor...");
  } else {
    setStatus("saveStatus", `${m.name} için PP yükleniyor...`);
  }
  try {
    const r = await fetch(`${AVATAR_API}/${encodeURIComponent(m.id)}`, {
      method: "POST",
      headers: {
        ...authInfo.headers,
        "Content-Type": file.type || "image/jpeg"
      },
      body: file
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "PP yüklenemedi.");
    m.avatar = { type: res.type, v: res.v || Date.now() };
    if (!res.saved) dirty = true;
    render();
    if (res.saved) {
      setStatus("publicStatus", "PP'n güncellendi ✓", "ok");
      setStatus("memberPpStatus", "PP'n güncellendi ✓", "ok");
    } else {
      setStatus("saveStatus", `${m.name} PP'si yüklendi ✓ Kalıcı olması için 'Değişiklikleri kaydet'e bas.`, "ok");
    }
  } catch (err) {
    if (isSelf) {
      setStatus("publicStatus", err.message, "err");
      setStatus("memberPpStatus", err.message, "err");
    } else {
      setStatus("saveStatus", err.message, "err");
    }
    alert(err.message);
  }
};


async function removeBannerForMember(m) {
  if (!m || !confirm(`${m.name} adlı üyenin kart arka planı kaldırılsın mı?`)) return;
  const authInfo = avatarAuthHeaders(m.id);
  if (!authInfo) { alert("Bu işlem için giriş yapmalısın."); return; }
  const isSelf = authInfo.mode === "member";
  if (isSelf) {
    setStatus("publicStatus", "Arka plan kaldırılıyor...");
    setStatus("memberBannerStatus", "Arka plan kaldırılıyor...");
  }
  try {
    const r = await fetch(`${BANNER_API}/${encodeURIComponent(m.id)}`, {
      method: "DELETE",
      headers: authInfo.headers
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Arka plan silinemedi.");
    delete m.banner;
    if (!res.saved) dirty = true;
    render();
    if (res.saved) {
      setStatus("publicStatus", "Kart arka planın kaldırıldı ✓", "ok");
      setStatus("memberBannerStatus", "Kart arka planın kaldırıldı ✓", "ok");
    } else {
      setStatus("saveStatus", "Arka plan kaldırıldı. Kalıcı olması için 'Değişiklikleri kaydet'e bas.");
    }
  } catch (e) {
    if (isSelf) {
      setStatus("publicStatus", e.message, "err");
      setStatus("memberBannerStatus", e.message, "err");
    }
    alert(e.message);
  }
}

$("bannerPicker").onchange = async e => {
  const file = e.target.files[0];
  if (!file || !bannerTargetId) return;
  if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(file.type || "")) {
    alert("Kart arka planı için sadece fotoğraf (JPG, PNG, WebP veya GIF) seçebilirsin.");
    return;
  }
  if (file.size > MAX_BANNER_BYTES) {
    alert("Arka plan fotoğrafı en fazla 10 MB olabilir.");
    return;
  }
  const m = data.members.find(x => x.id === bannerTargetId);
  if (!m) return;
  const authInfo = avatarAuthHeaders(m.id);
  if (!authInfo) { alert("Bu işlem için giriş yapmalısın."); return; }
  const isSelf = authInfo.mode === "member";
  if (isSelf) {
    setStatus("publicStatus", "Arka plan yükleniyor...");
    setStatus("memberBannerStatus", "Arka plan yükleniyor...");
  } else {
    setStatus("saveStatus", `${m.name} için arka plan yükleniyor...`);
  }
  try {
    const r = await fetch(`${BANNER_API}/${encodeURIComponent(m.id)}`, {
      method: "POST",
      headers: {
        ...authInfo.headers,
        "Content-Type": file.type === "image/jpg" ? "image/jpeg" : (file.type || "image/jpeg")
      },
      body: file
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Arka plan yüklenemedi.");
    m.banner = { v: res.v || Date.now() };
    if (!res.saved) dirty = true;
    render();
    if (res.saved) {
      setStatus("publicStatus", "Kart arka planın güncellendi ✓", "ok");
      setStatus("memberBannerStatus", "Kart arka planın güncellendi ✓", "ok");
    } else {
      setStatus("saveStatus", `${m.name} arka planı yüklendi ✓ Kalıcı olması için 'Değişiklikleri kaydet'e bas.`, "ok");
    }
  } catch (err) {
    if (isSelf) {
      setStatus("publicStatus", err.message, "err");
      setStatus("memberBannerStatus", err.message, "err");
    } else {
      setStatus("saveStatus", err.message, "err");
    }
    alert(err.message);
  }
};

function snapshotScores() {
  savedScoresSnapshot = {};
  for (const m of (data.members || [])) {
    const sc = {};
    for (const [cid, val] of Object.entries(m.scores || {})) {
      sc[cid] = Number(val) || 0;
    }
    savedScoresSnapshot[m.id] = sc;
  }
  pendingLogNotes = {};
}

function getPendingScoreDiffs() {
  const diffs = [];
  const catMap = new Map((data.categories || []).map(c => [c.id, c]));
  for (const m of (data.members || [])) {
    const prevSc = savedScoresSnapshot[m.id];
    if (!prevSc) continue;
    const curSc = m.scores || {};
    const cids = new Set([...Object.keys(prevSc), ...Object.keys(curSc)]);
    for (const cid of cids) {
      const cat = catMap.get(cid);
      if (!cat) continue;
      const before = Number(prevSc[cid]) || 0;
      const after = Number(curSc[cid]) || 0;
      const delta = after - before;
      if (!delta) continue;
      const pts = Math.round(catSign(cat) * catWeight(cat) * delta * 100) / 100;
      diffs.push({
        key: `${m.id}:${cid}`,
        memberName: m.name || "Üye",
        catName: cat.name || "Kategori",
        delta,
        pts
      });
    }
  }
  return diffs;
}

function buildPendingNotesMarkup(diffs) {
  return `<div class="pending-notes-title">KAYDEDİLECEK PUAN DEĞİŞİKLİKLERİ (${diffs.length})</div>` +
    diffs.map(d => {
      const deltaLabel = `${d.delta > 0 ? "+" : ""}${d.delta} adet (${d.pts > 0 ? "+" : ""}${fmtNum(d.pts)} puan)`;
      const val = pendingLogNotes[d.key] || "";
      return `<div class="pending-note-item">
        <div class="pending-note-head">
          <span><strong>${esc(d.memberName)}</strong> <span class="muted">→ ${esc(d.catName)}</span></span>
          <span class="log-delta ${d.pts >= 0 ? "pos" : "neg"}">${esc(deltaLabel)}</span>
        </div>
        <input class="field" maxlength="200" data-pending-note="${esc(d.key)}" value="${esc(val)}" placeholder="Bu değişiklik için sebep (isteğe bağlı)">
      </div>`;
    }).join("");
}

function bindPendingNoteInputs(container) {
  container.querySelectorAll("[data-pending-note]").forEach(inp => {
    inp.addEventListener("input", () => {
      pendingLogNotes[inp.dataset.pendingNote] = inp.value;
    });
  });
}

function renderPendingScoreNotes() {
  const diffs = getPendingScoreDiffs();
  const adminHost = $("pendingScoreNotes");
  if (adminHost) {
    if (!diffs.length || !isAdmin) {
      adminHost.classList.add("hidden");
      adminHost.replaceChildren();
    } else {
      adminHost.classList.remove("hidden");
      adminHost.innerHTML = buildPendingNotesMarkup(diffs);
      bindPendingNoteInputs(adminHost);
    }
  }
  const memberBox = $("memberScoreSaveBox");
  const memberHost = $("memberPendingNotes");
  if (memberBox && memberHost) {
    if (!diffs.length || isAdmin || !myPerms.scores) {
      memberBox.classList.add("hidden");
      memberHost.replaceChildren();
    } else {
      memberBox.classList.remove("hidden");
      memberHost.innerHTML = buildPendingNotesMarkup(diffs);
      bindPendingNoteInputs(memberHost);
    }
  }
}

function renderCategories() {
  $("categoryAdmin").innerHTML = data.categories.map(c => {
    const isNeg = catSign(c) < 0;
    const w = catWeight(c);
    return `<div class="category-admin">
      <span>${esc(c.name)}</span>
      <div class="category-admin-controls">
        <select class="mini-field" data-cat-type="${esc(c.id)}" aria-label="Tür">
          <option value="positive"${!isNeg ? " selected" : ""}>+</option>
          <option value="negative"${isNeg ? " selected" : ""}>−</option>
        </select>
        <input class="mini-field" type="number" step="0.5" min="0.1" style="width:68px" value="${esc(fmtNum(w))}" data-cat-weight="${esc(c.id)}" title="Katsayı (çarpan)">
        <button type="button" data-remove-category="${esc(c.id)}">Sil</button>
      </div>
    </div>`;
  }).join("");

  $("categoryAdmin").querySelectorAll("[data-cat-type]").forEach(sel => sel.onchange = () => {
    const c = data.categories.find(x => x.id === sel.dataset.catType);
    if (!c) return;
    c.type = sel.value;
    delete c.polarity;
    dirty = true;
    render();
    setStatus("saveStatus", "Katsayı/tür değişti. Kalıcı olması için 'Değişiklikleri kaydet'e bas.");
  });

  $("categoryAdmin").querySelectorAll("[data-cat-weight]").forEach(inp => inp.onchange = () => {
    const c = data.categories.find(x => x.id === inp.dataset.catWeight);
    if (!c) return;
    const v = parseFloat(inp.value);
    c.weight = (Number.isFinite(v) && v > 0) ? v : 1;
    dirty = true;
    render();
    setStatus("saveStatus", "Katsayı değişti. Kalıcı olması için 'Değişiklikleri kaydet'e bas.");
  });

  $("categoryAdmin").querySelectorAll("[data-remove-category]").forEach(b => b.onclick = () => {
    const c = data.categories.find(x => x.id === b.dataset.removeCategory);
    if (c && confirm(`"${c.name}" kategorisi ve tüm üye puanları silinsin mi?`)) {
      data.categories = data.categories.filter(x => x.id !== c.id);
      data.members.forEach(m => { if (m.scores) delete m.scores[c.id]; });
      dirty = true;
      render();
      setStatus("saveStatus", "Kaydedilmemiş değişiklikler var.");
    }
  });
  syncMemberAndPollSelects();
  renderPendingScoreNotes();
  if (isAdmin) renderPermsList();
  if (typeof window.syncEditScoreForm === "function") window.syncEditScoreForm();
}

$("search").addEventListener("input", render);
$("sort").addEventListener("change", render);
function openAdminModal() {
  renderPendingScoreNotes();
  $("adminPanel").classList.remove("hidden");
  if (!isAdmin) setTimeout(() => $("token").focus(), 40);
}
function closeAdminModal() {
  $("adminPanel").classList.add("hidden");
}
$("adminTrigger").onclick = () => {
  if ($("adminPanel").classList.contains("hidden")) openAdminModal();
  else closeAdminModal();
};
$("adminModalClose").onclick = closeAdminModal;
$("adminPanel").onclick = e => { if (e.target === $("adminPanel")) closeAdminModal(); };

async function verifyAdminPassword(password) {
  try {
    const r = await fetch(MEMBER_AUTH_API + "/pins", {
      headers: { "X-Admin-Password": password },
      cache: "no-store"
    });
    const res = await r.json().catch(() => ({}));
    if (r.status === 401) return { ok: false, invalid: true, error: res.error || "Yönetici şifresi yanlış." };
    if (!r.ok) return { ok: false, invalid: false, error: res.error || ("Sunucu yanıt vermedi (HTTP " + r.status + ").") };
    return { ok: true, pins: res.pins || {}, token: res.token || password };
  } catch {
    return { ok: false, invalid: false, error: "Bağlantı kurulamadı. Tekrar dene." };
  }
}

function switchAdminTab(tabName) {
  const panes = {
    general: $("adminTabGeneral"),
    members: $("adminTabMembers"),
    publish: $("adminTabPublish")
  };
  document.querySelectorAll("[data-admin-tab]").forEach(btn => {
    btn.setAttribute("aria-selected", btn.dataset.adminTab === tabName ? "true" : "false");
  });
  for (const [k, el] of Object.entries(panes)) {
    if (el) el.classList.toggle("hidden", k !== tabName);
  }
}

document.querySelectorAll("[data-admin-tab]").forEach(btn => {
  btn.addEventListener("click", () => switchAdminTab(btn.dataset.adminTab));
});

function showEditor(password, preloadedPins = null) {
  localStorage.setItem(TOKEN_KEY, password);
  isAdmin = true;
  $("adminTrigger").classList.add("admin-active-btn");
  $("authBox").classList.add("hidden");
  $("editor").classList.remove("hidden");
  $("adminModalFoot")?.classList.remove("hidden");
  switchAdminTab("general");
  setStatus("authStatus", "");
  $("pollAddToggle").classList.remove("hidden");
  render();
  if (preloadedPins) {
    memberPins = preloadedPins;
    renderPinList();
  } else {
    loadMemberPins();
  }
  loadMemberPerms();
  loadPushAdminInfo();
  renderLogs();
  renderPolls();
  refreshOpenCommentsUI();
  if (typeof window.refreshScoreNotifyUI === "function") window.refreshScoreNotifyUI();
  if (typeof window.syncEditScoreForm === "function") window.syncEditScoreForm();
  setStatus("saveStatus", "Yönetici girişi doğrulandı ✓", "ok");
}

$("connect").onclick = async () => {
  const password = $("token").value;
  if (!password.trim()) { setStatus("authStatus", "Yönetici şifresini gir.", "err"); return; }
  const btn = $("connect");
  btn.disabled = true;
  setStatus("authStatus", "Şifre kontrol ediliyor...");
  const check = await verifyAdminPassword(password);
  btn.disabled = false;
  if (!check.ok) {
    setStatus("authStatus", check.error || (check.invalid ? "Yönetici şifresi yanlış." : "Doğrulama başarısız."), "err");
    return;
  }
  $("token").value = "";
  showEditor(check.token || password, check.pins);
  loadData(); loadPolls(); loadLogs(); loadChangelog(); loadMemberTags();
};
$("token").addEventListener("keydown", e => { if (e.key === "Enter") $("connect").click(); });

$("addMember").onclick = () => {
  const name = $("newMember").value.trim();
  if (!name) return;
  if (data.members.some(m => String(m.name || "").toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))) {
    setStatus("saveStatus", "Bu üye zaten var.", "err"); return;
  }
  data.members.push({ id: crypto.randomUUID(), name, scores: {} });
  $("newMember").value = "";
  dirty = true;
  render();
  setStatus("saveStatus", "Üye eklendi. Kalıcı olması için kaydet.");
};

$("addCategory").onclick = () => {
  const name = $("newCategory").value.trim();
  if (!name) return;
  if (data.categories.some(c => String(c.name || "").toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))) {
    setStatus("saveStatus", "Bu kategori zaten var.", "err"); return;
  }
  const rawW = parseFloat($("newCategoryWeight").value);
  const weight = (Number.isFinite(rawW) && rawW > 0) ? rawW : 1;
  data.categories.push({ id: crypto.randomUUID(), name, type: $("newCategoryType").value, weight });
  $("newCategory").value = "";
  $("newCategoryType").value = "positive";
  $("newCategoryWeight").value = "1";
  dirty = true;
  render();
  setStatus("saveStatus", "Kategori eklendi. Kalıcı olması için kaydet.");
};

async function saveScoreChanges(statusId) {
  if (!scoreboardLoaded) { setStatus(statusId, "Puan verisi yüklenemedi, üzerine yazmamak için kayıt engellendi. Sayfayı yenile.", "err"); return; }
  let headers = { "Content-Type": "application/json" };
  if (isAdmin) {
    const password = localStorage.getItem(TOKEN_KEY);
    if (!password) { setStatus(statusId, "Önce yönetici şifresiyle giriş yap.", "err"); return; }
    headers["X-Admin-Password"] = password;
  } else {
    const auth = getMemberAuth();
    if (!auth || !myPerms.scores) { setStatus(statusId, "Puan kaydetme yetkin yok.", "err"); return; }
    headers["X-Member-Id"] = auth.memberId;
    headers["X-Member-Pin"] = auth.pin;
  }
  setStatus(statusId, "Kaydediliyor...");
  try {
    const logNotes = {};
    for (const d of getPendingScoreDiffs()) {
      const txt = String(pendingLogNotes[d.key] || "").trim();
      if (txt) logNotes[d.key] = txt.slice(0, 200);
    }
    const r = await fetch(API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ categories: data.categories, members: data.members, logNotes })
    });
    const result = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (r.status === 401) throw Error(isAdmin ? "Yönetici şifresi yanlış." : "Yetkisiz. Üye girişini veya iznini kontrol et.");
      throw Error(result.error || ("Kayıt başarısız (HTTP " + r.status + ")."));
    }
    dirty = false;
    snapshotScores();
    renderPendingScoreNotes();
    setStatus(statusId, "Kaydedildi ✓ Herkes yeni puanları görebilir.", "ok");
    if (!isAdmin) setStatus("publicStatus", "Puan değişiklikleri kaydedildi ✓", "ok");
    loadLogs();
  } catch (e) {
    setStatus(statusId, e.message, "err");
  }
}

$("save").onclick = () => saveScoreChanges("saveStatus");
$("memberSaveScoresBtn")?.addEventListener("click", () => saveScoreChanges("memberSaveStatus"));

$("disconnect").onclick = () => {
  if (dirty && !confirm("Kaydedilmemiş değişiklikler kaybolabilir. Bağlantı kesilsin mi?")) return;
  localStorage.removeItem(TOKEN_KEY);
  isAdmin = false;
  $("adminTrigger").classList.remove("admin-active-btn");
  $("authBox").classList.remove("hidden");
  $("editor").classList.add("hidden");
  $("adminModalFoot")?.classList.add("hidden");
  $("token").value = "";
  $("pollAddToggle").classList.toggle("hidden", !canManagePolls());
  if (!canManagePolls()) $("pollForm").hidden = true;
  memberPins = {};
  memberPermsMap = {};
  renderPinList();
  renderPermsList();
  render();
  renderLogs();
  renderPolls();
  refreshOpenCommentsUI();
  if (typeof window.refreshScoreNotifyUI === "function") window.refreshScoreNotifyUI();
  if (typeof window.syncEditScoreForm === "function") window.syncEditScoreForm();
  updateAuthGateUI();
  setStatus("authStatus", "");
};


/* === ÜYE GİRİŞİ & ŞİFRE YÖNETİMİ === */
function getMemberAuth() {
  try {
    const raw = localStorage.getItem(MEMBER_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.memberId && parsed.pin) {
      if (ADMIN_MEMBER_IDS.has(parsed.memberId)) {
        localStorage.removeItem(MEMBER_AUTH_KEY);
        return null;
      }
      return parsed;
    }
  } catch {}
  return null;
}

function updateMemberUI() {
  const auth = getMemberAuth();
  const trigger = $("memberTrigger");
  if (auth) {
    const m = data.members.find(x => x.id === auth.memberId);
    const label = m ? m.name : "Üye";
    trigger.textContent = "👤 " + label;
    trigger.classList.add("member-active-btn");
    $("memberLoginBox").classList.add("hidden");
    $("memberLoggedBox").classList.remove("hidden");
    $("memberLoggedName").textContent = label;
    if (m && m.avatar) $("memberPpRemoveBtn").classList.remove("hidden");
    else $("memberPpRemoveBtn").classList.add("hidden");
    if (m && m.banner && m.banner.v) $("memberBannerRemoveBtn")?.classList.remove("hidden");
    else $("memberBannerRemoveBtn")?.classList.add("hidden");
    const permHost = $("memberMyPerms");
    if (permHost) {
      const labels = [];
      if (myPerms.mediaDirect) labels.push("Onaysız Medya");
      if (myPerms.polls) labels.push("Anket & Tartışma");
      if (myPerms.scores) labels.push("Puan Düzenleme");
      if (labels.length) {
        permHost.classList.remove("hidden");
        permHost.innerHTML = labels.map(l => `<span class="my-perm-chip">${esc(l)}</span>`).join("");
      } else {
        permHost.classList.add("hidden");
        permHost.replaceChildren();
      }
    }
  } else {
    trigger.textContent = "👤 Üye";
    trigger.classList.remove("member-active-btn");
    $("memberLoginBox").classList.remove("hidden");
    $("memberLoggedBox").classList.add("hidden");
    $("memberPpRemoveBtn").classList.add("hidden");
    $("memberBannerRemoveBtn")?.classList.add("hidden");
    $("memberMyPerms")?.classList.add("hidden");
  }
  $("pollAddToggle")?.classList.toggle("hidden", !canManagePolls());
  updateAuthGateUI();
}

function openMemberModal() {
  syncMemberAndPollSelects();
  updateMemberUI();
  if (typeof window.refreshScoreNotifyUI === "function") window.refreshScoreNotifyUI();
  $("memberModal").classList.remove("hidden");
  if (!getMemberAuth()) setTimeout(() => $("memberLoginPin").focus(), 40);
}
function closeMemberModal() {
  $("memberModal").classList.add("hidden");
}
$("memberTrigger").onclick = () => {
  if ($("memberModal").classList.contains("hidden")) openMemberModal();
  else closeMemberModal();
};
$("memberModalClose").onclick = closeMemberModal;
$("memberModal").onclick = e => { if (e.target === $("memberModal")) closeMemberModal(); };

$("memberLoginBtn").onclick = async () => {
  const memberId = $("memberLoginSelect").value;
  const pin = $("memberLoginPin").value.trim();
  if (!memberId || !pin) {
    setStatus("memberLoginStatus", "Üye seçip şifreni gir.", "err");
    return;
  }
  setStatus("memberLoginStatus", "Kontrol ediliyor...");
  try {
    const r = await fetch(MEMBER_AUTH_API + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId, pin })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Giriş başarısız.");
    localStorage.setItem(MEMBER_AUTH_KEY, JSON.stringify({ memberId, pin: res.token || pin }));
    myPerms = {
      mediaDirect: !!(res.permissions && res.permissions.mediaDirect),
      polls: !!(res.permissions && res.permissions.polls),
      scores: !!(res.permissions && res.permissions.scores)
    };
    $("memberLoginPin").value = "";
    setStatus("memberLoginStatus", "");
    updateMemberUI();
    closeMemberModal();
    render();
    renderPolls();
    refreshOpenCommentsUI();
    loadData(); loadMemberTags(); loadPolls(); loadLogs(); loadChangelog();
    if (typeof window.refreshScoreNotifyUI === "function") window.refreshScoreNotifyUI();
    if (typeof window.syncEditScoreForm === "function") window.syncEditScoreForm();
    if (typeof window.reloadMedia === "function") window.reloadMedia();
  } catch (e) {
    setStatus("memberLoginStatus", e.message, "err");
  }
};
$("memberLoginPin").addEventListener("keydown", e => { if (e.key === "Enter") $("memberLoginBtn").click(); });

$("memberPpUploadBtn").onclick = () => {
  const auth = getMemberAuth();
  if (!auth) return;
  avatarTargetId = auth.memberId;
  $("avatarPicker").value = "";
  $("avatarPicker").click();
};

$("memberPpRemoveBtn").onclick = async () => {
  const auth = getMemberAuth();
  if (!auth) return;
  const m = data.members.find(x => x.id === auth.memberId);
  await removeAvatarForMember(m);
};

$("memberBannerUploadBtn")?.addEventListener("click", () => {
  const auth = getMemberAuth();
  if (!auth) return;
  bannerTargetId = auth.memberId;
  $("bannerPicker").value = "";
  $("bannerPicker").click();
});

$("memberBannerRemoveBtn")?.addEventListener("click", async () => {
  const auth = getMemberAuth();
  if (!auth) return;
  const m = data.members.find(x => x.id === auth.memberId);
  await removeBannerForMember(m);
});

$("memberLogoutBtn").onclick = () => {
  localStorage.removeItem(MEMBER_AUTH_KEY);
  myPerms = { mediaDirect: false, polls: false, scores: false };
  setStatus("memberChangePinStatus", "");
  setStatus("memberPpStatus", "");
  setStatus("memberBannerStatus", "");
  updateMemberUI();
  closeMemberModal();
  render();
  renderPolls();
  refreshOpenCommentsUI();
  if (typeof window.refreshScoreNotifyUI === "function") window.refreshScoreNotifyUI();
  if (typeof window.syncEditScoreForm === "function") window.syncEditScoreForm();
  if (typeof window.reloadMedia === "function") window.reloadMedia();
};

$("memberChangePinBtn").onclick = async () => {
  const auth = getMemberAuth();
  if (!auth) return;
  const currentPin = $("memberCurrentPin").value.trim();
  const newPin = $("memberNewPin").value.trim();
  const confirmPin = $("memberNewPinConfirm").value.trim();
  if (!currentPin || !newPin) {
    setStatus("memberChangePinStatus", "Mevcut ve yeni şifreyi gir.", "err");
    return;
  }
  if (newPin.length < 6) {
    setStatus("memberChangePinStatus", "Yeni şifre en az 6 karakter olmalı.", "err");
    return;
  }
  if (newPin !== confirmPin) {
    setStatus("memberChangePinStatus", "Yeni şifreler eşleşmiyor.", "err");
    return;
  }
  setStatus("memberChangePinStatus", "Güncelleniyor...");
  try {
    const r = await fetch(MEMBER_AUTH_API + "/change-password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ memberId: auth.memberId, currentPin, newPin })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Şifre güncellenemedi.");
    localStorage.setItem(MEMBER_AUTH_KEY, JSON.stringify({ memberId: auth.memberId, pin: res.token || newPin }));
    $("memberCurrentPin").value = "";
    $("memberNewPin").value = "";
    $("memberNewPinConfirm").value = "";
    setStatus("memberChangePinStatus", "Şifren güncellendi ✓", "ok");
  } catch (e) {
    setStatus("memberChangePinStatus", e.message, "err");
  }
};
$("memberNewPinConfirm").addEventListener("keydown", e => { if (e.key === "Enter") $("memberChangePinBtn").click(); });

async function loadMemberPins() {
  if (!isAdmin) return;
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  try {
    const r = await fetch(MEMBER_AUTH_API + "/pins", {
      headers: { "X-Admin-Password": password }
    });
    if (!r.ok) return;
    const res = await r.json().catch(() => ({}));
    memberPins = res.pins || {};
    renderPinList();
  } catch {}
}

function renderPinList() {
  const host = $("pinList");
  if (!host) return;
  const entries = Object.entries(memberPins);
  if (!entries.length) {
    host.innerHTML = '<p class="empty" style="margin:0">Henüz şifre tanımlanan üye yok.</p>';
    return;
  }
  host.innerHTML = entries.map(([mid]) => {
    const m = data.members.find(x => x.id === mid);
    const name = m ? m.name : mid;
    return `<div class="pin-row">
      <span>${esc(name)}</span>
      <div style="display:flex;align-items:center;gap:0.45rem">
        <span class="pin-code" style="color:var(--green);background:rgba(61,220,132,0.12)">Şifre tanımlı ✓</span>
        <button type="button" class="small" style="color:#ff8d8d" data-del-pin="${esc(mid)}">Kaldır</button>
      </div>
    </div>`;
  }).join("");

  host.querySelectorAll("[data-del-pin]").forEach(b => b.onclick = async () => {
    await saveMemberPin(b.dataset.delPin, "");
  });
}

async function saveMemberPin(memberId, pin) {
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  setStatus("pinStatus", "Kaydediliyor...");
  try {
    const r = await fetch(MEMBER_AUTH_API + "/pins", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Password": password },
      body: JSON.stringify({ memberId, pin })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Şifre kaydedilemedi.");
    memberPins = res.pins || {};
    $("pinValue").value = "";
    renderPinList();
    setStatus("pinStatus", pin ? "Üye şifresi kaydedildi ✓" : "Üye şifresi kaldırıldı.", "ok");
  } catch (e) {
    setStatus("pinStatus", e.message, "err");
  }
}

$("savePinBtn").onclick = () => {
  const mid = $("pinMemberSelect").value;
  const pin = $("pinValue").value.trim();
  if (!mid || !pin) { setStatus("pinStatus", "Üye seçip şifre gir.", "err"); return; }
  if (pin.length < 6) { setStatus("pinStatus", "Şifre en az 6 karakter olmalı.", "err"); return; }
  saveMemberPin(mid, pin);
};


/* === ÜYE ÖZEL İZİNLERİ === */
async function fetchMyPerms() {
  const auth = getMemberAuth();
  if (!auth) {
    myPerms = { mediaDirect: false, polls: false, scores: false };
    updateMemberUI();
    return;
  }
  try {
    const r = await fetch(MEMBER_AUTH_API + "/me?_=" + Date.now(), {
      headers: { "X-Member-Id": auth.memberId, "X-Member-Pin": auth.pin },
      cache: "no-store"
    });
    if (r.status === 401) {
      localStorage.removeItem(MEMBER_AUTH_KEY);
      myPerms = { mediaDirect: false, polls: false, scores: false };
    } else if (r.ok) {
      const res = await r.json().catch(() => ({}));
      if (res.token && res.token !== auth.pin) {
        localStorage.setItem(MEMBER_AUTH_KEY, JSON.stringify({ memberId: auth.memberId, pin: res.token }));
      }
      myPerms = {
        mediaDirect: !!(res.permissions && res.permissions.mediaDirect),
        polls: !!(res.permissions && res.permissions.polls),
        scores: !!(res.permissions && res.permissions.scores)
      };
    }
  } catch {}
  updateMemberUI();
  render();
  renderPolls();
}

async function loadMemberPerms() {
  if (!isAdmin) return;
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  try {
    const r = await fetch(MEMBER_AUTH_API + "/perms?_=" + Date.now(), {
      headers: { "X-Admin-Password": password },
      cache: "no-store"
    });
    if (!r.ok) return;
    const res = await r.json().catch(() => ({}));
    memberPermsMap = (res.perms && typeof res.perms === "object") ? res.perms : {};
    renderPermsList();
  } catch {}
}

function renderPermsList() {
  const host = $("permList");
  if (!host) return;
  const list = [...data.members]
    .filter(m => !isAdminMember(m))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "tr"));
  if (!list.length) {
    host.innerHTML = '<p class="empty" style="margin:0">İzin atanacak üye yok.</p>';
    return;
  }
  const defs = [
    { key: "mediaDirect", label: "Onaysız Medya" },
    { key: "polls", label: "Anket & Tartışma" },
    { key: "scores", label: "Puan Düzenleme" }
  ];
  host.innerHTML = list.map(m => {
    const p = memberPermsMap[m.id] || {};
    const checks = defs.map(d => {
      const on = !!p[d.key];
      return `<label class="perm-pill${on ? " active" : ""}">
        <input type="checkbox" data-perm-member="${esc(m.id)}" data-perm-key="${d.key}"${on ? " checked" : ""}>
        <span>${d.label}</span>
      </label>`;
    }).join("");
    const curTag = String(memberTagsMap[m.id] || "");
    return `<div class="perm-card"><div class="perm-member-name">${esc(m.name)} ${memberTagHtml(m.id)}</div><div class="perm-checks">${checks}</div><div class="perm-tag-row"><input class="mini-field" maxlength="16" data-tag-input="${esc(m.id)}" value="${esc(curTag)}" placeholder="Üye etiketi / tag (maks. 16 krk)"><button type="button" class="small" data-tag-save="${esc(m.id)}">Kaydet</button></div></div>`;
  }).join("");

  host.querySelectorAll("[data-perm-member]").forEach(cb => {
    cb.onchange = async () => {
      const mid = cb.dataset.permMember;
      const key = cb.dataset.permKey;
      const cur = {
        mediaDirect: !!(memberPermsMap[mid] && memberPermsMap[mid].mediaDirect),
        polls: !!(memberPermsMap[mid] && memberPermsMap[mid].polls),
        scores: !!(memberPermsMap[mid] && memberPermsMap[mid].scores)
      };
      cur[key] = cb.checked;
      cb.closest(".perm-pill").classList.toggle("active", cb.checked);
      await saveMemberPerms(mid, cur);
    };
  });

  host.querySelectorAll("[data-tag-save]").forEach(btn => {
    btn.onclick = async () => {
      const mid = btn.dataset.tagSave;
      const inp = host.querySelector(`[data-tag-input="${mid}"]`);
      if (!inp) return;
      btn.disabled = true;
      await saveMemberTag(mid, inp.value.trim());
      btn.disabled = false;
    };
  });
  host.querySelectorAll("[data-tag-input]").forEach(inp => {
    inp.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        host.querySelector(`[data-tag-save="${inp.dataset.tagInput}"]`)?.click();
      }
    });
  });
}

async function loadMemberTags() {
  try {
    const r = await fetch(MEMBER_AUTH_API + "/tags?_=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const res = await r.json().catch(() => ({}));
    memberTagsMap = (res.tags && typeof res.tags === "object") ? res.tags : {};
    render();
    if (isAdmin) renderPermsList();
    if (typeof refreshOpenCommentsUI === "function") refreshOpenCommentsUI();
  } catch {}
}

async function saveMemberTag(memberId, tag) {
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  setStatus("permStatus", "Etiket kaydediliyor...");
  try {
    const r = await fetch(MEMBER_AUTH_API + "/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Password": password },
      body: JSON.stringify({ memberId, tag })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Etiket kaydedilemedi.");
    memberTagsMap = (res.tags && typeof res.tags === "object") ? res.tags : memberTagsMap;
    render();
    renderPermsList();
    if (typeof refreshOpenCommentsUI === "function") refreshOpenCommentsUI();
    setStatus("permStatus", tag ? "Üye etiketi kaydedildi ✓" : "Üye etiketi kaldırıldı.", "ok");
  } catch (e) {
    setStatus("permStatus", e.message, "err");
  }
}

async function saveMemberPerms(memberId, perms) {
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  setStatus("permStatus", "İzinler kaydediliyor...");
  try {
    const r = await fetch(MEMBER_AUTH_API + "/perms", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Password": password },
      body: JSON.stringify({ memberId, perms })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "İzin kaydedilemedi.");
    memberPermsMap = (res.perms && typeof res.perms === "object") ? res.perms : memberPermsMap;
    setStatus("permStatus", "İzinler güncellendi ✓", "ok");
  } catch (e) {
    setStatus("permStatus", e.message, "err");
    renderPermsList();
  }
}


$("gateMemberBtn")?.addEventListener("click", () => openMemberModal());
$("gateAdminBtn")?.addEventListener("click", () => openAdminModal());
$("backupScoreboardBtn")?.addEventListener("click", () => {
  const payload = {
    exportedAt: new Date().toISOString(),
    categories: data.categories || [],
    members: data.members || []
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = `squad-scoreboard-backup-${stamp}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  setStatus("saveStatus", "Yedek indirildi ✓", "ok");
});
