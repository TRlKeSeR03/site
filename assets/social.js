/* === SQUAD YORUMLAR, BİLDİRİMLER, CHANGELOG & BAŞLATMA === */

/* === WHATSAPP TARZI YORUM SİSTEMİ (ANKETLER & MEDYA) === */
function commentKey(scope, targetId) { return `${scope}_${targetId}`; }

function commentAuthHeaders() {
  if (isAdmin) {
    return {
      ok: true,
      isAdmin: true,
      authorId: "admin",
      authorName: "Hazım",
      headers: { "X-Admin-Password": localStorage.getItem(TOKEN_KEY) || "" }
    };
  }
  const auth = getMemberAuth();
  if (auth) {
    return {
      ok: true,
      isAdmin: false,
      authorId: auth.memberId,
      authorName: memberNameById(auth.memberId),
      headers: { "X-Member-Id": auth.memberId, "X-Member-Pin": auth.pin }
    };
  }
  return { ok: false, isAdmin: false, authorId: "", authorName: "", headers: {} };
}

function renderBubblesHtml(scope, targetId, list) {
  if (!Array.isArray(list)) return '<p class="empty" style="margin:0.3rem 0">Yükleniyor...</p>';
  if (!list.length) return '<p class="empty" style="margin:0.3rem 0">Henüz yorum yok. İlk yorumu sen yaz!</p>';
  const me = commentAuthHeaders();
  return list.map((c, idx) => {
    const prev = idx > 0 ? list[idx - 1] : null;
    const sameSender = !!prev && ((!!c.isAdmin && !!prev.isAdmin) || (!c.isAdmin && !prev.isAdmin && c.authorId && c.authorId === prev.authorId));
    const isMine = me.ok && ((me.isAdmin && c.isAdmin) || (!me.isAdmin && c.authorId === me.authorId));
    const canDel = isAdmin || (me.ok && !me.isAdmin && c.authorId === me.authorId);
    const liveName = c.isAdmin ? "Hazım" : (c.authorId ? memberNameById(c.authorId) : (c.authorName || "Üye"));
    const headHtml = sameSender
      ? ""
      : `<div class="chat-head"><span class="chat-author">${esc(liveName)}</span>${c.isAdmin ? memberTagHtml([...ADMIN_MEMBER_IDS][0]) : memberTagHtml(c.authorId)}</div>`;
    const votesObj = (c.votes && typeof c.votes === "object") ? c.votes : {};
    let upCount = 0, downCount = 0;
    for (const v of Object.values(votesObj)) {
      if (v === "up") upCount++;
      else if (v === "down") downCount++;
    }
    const myVote = me.ok ? votesObj[me.authorId] : null;
    const voteHtml = `<div class="chat-foot-left"><button type="button" class="chat-vote-btn up${myVote === "up" ? " active" : ""}" data-vote-comment="${esc(c.id)}" data-vote-val="up" data-vote-scope="${esc(scope)}" data-vote-target="${esc(targetId)}" title="Upvote">▲${upCount ? " " + upCount : ""}</button><button type="button" class="chat-vote-btn down${myVote === "down" ? " active" : ""}" data-vote-comment="${esc(c.id)}" data-vote-val="down" data-vote-scope="${esc(scope)}" data-vote-target="${esc(targetId)}" title="Downvote">▼${downCount ? " " + downCount : ""}</button></div>`;
    return `<div class="chat-bubble-wrap ${isMine ? "mine" : "other"}${sameSender ? " same-sender" : ""}"><div class="chat-bubble">${headHtml}<div class="chat-text">${esc(c.text)}</div><div class="chat-foot">${voteHtml}<div class="chat-foot-right"><span>${esc(formatPollDate(c.created))}</span>${canDel ? `<button type="button" class="chat-del-btn" data-del-comment="${esc(c.id)}" data-del-scope="${esc(scope)}" data-del-target="${esc(targetId)}" title="Yorumu sil">✕</button>` : ""}</div></div></div></div>`;
  }).join("");
}

function buildInlineCommentsHtml(scope, targetId) {
  const list = commentsCache[commentKey(scope, targetId)];
  const me = commentAuthHeaders();
  const formHtml = me.ok
    ? `<form class="chat-input-bar" data-comment-form="${esc(targetId)}">
        <input class="field" maxlength="500" placeholder="Yorum yaz (${esc(me.authorName)})...">
        <button class="primary small" type="submit">Gönder</button>
      </form>`
    : `<p class="chat-hint">Yorum yazmak için sağ üstten Üye veya Yönetici girişi yap.</p>`;
  return `<div class="chat-thread" data-comment-thread="${esc(targetId)}">${renderBubblesHtml(scope, targetId, list)}</div>${formHtml}`;
}

async function fetchComments(scope, targetId) {
  try {
    const r = await fetch(`${COMMENTS_API}/${scope}/${targetId}?_=${Date.now()}`, { headers: authHeaders(), cache: "no-store" });
    if (!r.ok) return null;
    const res = await r.json();
    const list = Array.isArray(res.comments) ? res.comments : [];
    commentsCache[commentKey(scope, targetId)] = list;
    syncCommentCountEverywhere(scope, targetId, list.length);
    return list;
  } catch {
    return null;
  }
}

function syncCommentCountEverywhere(scope, targetId, count) {
  if (scope === "poll") {
    const p = pollsData.find(x => x.id === targetId);
    if (p) p.commentCount = count;
    const btn = document.querySelector(`[data-toggle-poll-comments="${targetId}"]`);
    if (btn) btn.textContent = `💬 Yorumlar (${count})`;
  } else if (scope === "media" && typeof window.updateMediaCommentBadge === "function") {
    window.updateMediaCommentBadge(targetId, count);
  }
}

async function postComment(scope, targetId, text) {
  const me = commentAuthHeaders();
  if (!me.ok) throw Error("Yorum yazmak için giriş yapmalısın.");
  const r = await fetch(`${COMMENTS_API}/${scope}/${targetId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...me.headers },
    body: JSON.stringify({ text, authorName: me.authorName })
  });
  const res = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(res.error || "Yorum gönderilemedi.");
  const list = Array.isArray(res.comments) ? res.comments : [];
  commentsCache[commentKey(scope, targetId)] = list;
  syncCommentCountEverywhere(scope, targetId, list.length);
  return list;
}

async function deleteComment(scope, targetId, commentId) {
  const me = commentAuthHeaders();
  if (!me.ok) throw Error("Yetkisiz.");
  const r = await fetch(`${COMMENTS_API}/${scope}/${targetId}/${commentId}`, {
    method: "DELETE",
    headers: me.headers
  });
  const res = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(res.error || "Yorum silinemedi.");
  const list = Array.isArray(res.comments) ? res.comments : [];
  commentsCache[commentKey(scope, targetId)] = list;
  syncCommentCountEverywhere(scope, targetId, list.length);
  return list;
}

async function voteComment(scope, targetId, commentId, vote) {
  const me = commentAuthHeaders();
  if (!me.ok) throw Error("Oy vermek için sağ üstten Üye veya Yönetici girişi yap.");
  const r = await fetch(`${COMMENTS_API}/${scope}/${targetId}/${commentId}/vote`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...me.headers },
    body: JSON.stringify({ vote })
  });
  const res = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(res.error || "Oy verilemedi.");
  const list = Array.isArray(res.comments) ? res.comments : [];
  commentsCache[commentKey(scope, targetId)] = list;
  return list;
}

function bindDeleteButtons(container, onDone) {
  container.querySelectorAll("[data-del-comment]").forEach(b => b.onclick = async () => {
    if (!confirm("Bu yorum silinsin mi?")) return;
    try {
      await deleteComment(b.dataset.delScope, b.dataset.delTarget, b.dataset.delComment);
      onDone();
    } catch (e) { alert(e.message); }
  });
  container.querySelectorAll("[data-vote-comment]").forEach(b => b.onclick = async () => {
    b.disabled = true;
    try {
      await voteComment(b.dataset.voteScope, b.dataset.voteTarget, b.dataset.voteComment, b.dataset.voteVal);
      onDone();
    } catch (e) {
      alert(e.message);
      b.disabled = false;
    }
  });
}

function renderInlinePollComments(pollId, scrollBottom = true, forceFull = false) {
  const box = document.querySelector(`[data-poll-comments-box="${pollId}"]`);
  if (!box) return;
  const existingThread = box.querySelector("[data-comment-thread]");
  if (existingThread && !forceFull) {
    const list = commentsCache[commentKey("poll", pollId)];
    const prevTop = existingThread.scrollTop;
    const nearBottom = (existingThread.scrollHeight - existingThread.scrollTop - existingThread.clientHeight) < 40;
    existingThread.innerHTML = renderBubblesHtml("poll", pollId, list);
    if (scrollBottom || nearBottom) existingThread.scrollTop = existingThread.scrollHeight;
    else existingThread.scrollTop = prevTop;
    bindDeleteButtons(existingThread, () => renderInlinePollComments(pollId, false));
    return;
  }
  const prevInput = box.querySelector("[data-comment-form] input");
  const draft = prevInput ? prevInput.value : "";
  box.innerHTML = buildInlineCommentsHtml("poll", pollId);
  const nextInput = box.querySelector("[data-comment-form] input");
  if (nextInput && draft) nextInput.value = draft;
  const thread = box.querySelector("[data-comment-thread]");
  if (thread && scrollBottom) thread.scrollTop = thread.scrollHeight;
  bindInlineCommentEvents("poll", pollId, box);
}

function bindInlineCommentEvents(scope, targetId, box) {
  bindDeleteButtons(box, () => renderInlinePollComments(targetId, false));
  const form = box.querySelector("[data-comment-form]");
  if (form) {
    form.onsubmit = async e => {
      e.preventDefault();
      const inp = form.querySelector("input");
      const btn = form.querySelector("button");
      const text = (inp.value || "").trim();
      if (!text) return;
      btn.disabled = true;
      try {
        await postComment(scope, targetId, text);
        inp.value = "";
        renderInlinePollComments(targetId, true);
      } catch (err) {
        alert(err.message);
      } finally {
        btn.disabled = false;
      }
    };
  }
}

/* Medya Yorumları Modalı */
function renderCommentsModalContent(scrollBottom = false) {
  if (!activeModalComment) return;
  const { scope, targetId } = activeModalComment;
  const thread = $("commentsModalThread");
  const list = commentsCache[commentKey(scope, targetId)];
  thread.innerHTML = renderBubblesHtml(scope, targetId, list);
  if (scrollBottom) thread.scrollTop = thread.scrollHeight;
  bindDeleteButtons(thread, () => renderCommentsModalContent(false));

  const me = commentAuthHeaders();
  if (me.ok) {
    $("commentsModalForm").classList.remove("hidden");
    $("commentsModalHint").classList.add("hidden");
    $("commentsModalInput").placeholder = `Yorum yaz (${me.authorName})...`;
  } else {
    $("commentsModalForm").classList.add("hidden");
    $("commentsModalHint").classList.remove("hidden");
  }
}

async function openCommentsModal(scope, targetId, title = "Yorumlar") {
  activeModalComment = { scope, targetId, title };
  $("commentsModalTitle").textContent = `💬 ${title}`;
  setStatus("commentsModalStatus", "");
  $("commentsModal").classList.remove("hidden");
  renderCommentsModalContent(false);
  await fetchComments(scope, targetId);
  renderCommentsModalContent(true);
}
window.openCommentsModal = openCommentsModal;

function closeCommentsModal() {
  activeModalComment = null;
  $("commentsModal")?.classList.add("hidden");
}
$("commentsModalClose")?.addEventListener("click", closeCommentsModal);
$("commentsModal")?.addEventListener("click", e => { if (e.target === $("commentsModal")) closeCommentsModal(); });

$("commentsModalForm")?.addEventListener("submit", async e => {
  e.preventDefault();
  if (!activeModalComment) return;
  const inp = $("commentsModalInput");
  const btn = $("commentsModalForm").querySelector("button");
  const text = (inp.value || "").trim();
  if (!text) return;
  btn.disabled = true;
  setStatus("commentsModalStatus", "");
  try {
    await postComment(activeModalComment.scope, activeModalComment.targetId, text);
    inp.value = "";
    renderCommentsModalContent(true);
  } catch (err) {
    setStatus("commentsModalStatus", err.message, "err");
  } finally {
    btn.disabled = false;
  }
});

function refreshOpenCommentsUI() {
  if (activeModalComment) renderCommentsModalContent(false);
  openPollComments.forEach(pid => renderInlinePollComments(pid, false, true));
}

// Açık yorumlar için sessiz 12 sn yenileme
setInterval(async () => {
  if (document.hidden) return;
  if (activeModalComment) {
    const { scope, targetId } = activeModalComment;
    await fetchComments(scope, targetId);
    renderCommentsModalContent(false);
  }
  if (openPollComments.size && !$("pollsView").hidden) {
    for (const pid of openPollComments) {
      await fetchComments("poll", pid);
      renderInlinePollComments(pid, false);
    }
  }
}, 12000);


/* === CHROME BİLDİRİMLERİ (WEB PUSH) === */
function urlB64ToUint8(b64u) {
  const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob((b64u + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getPushRegistration() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  try {
    return await navigator.serviceWorker.register("./sw.js");
  } catch {
    return null;
  }
}

async function refreshPushUI() {
  const trigger = $("pushTrigger");
  const stateEl = $("pushModalState");
  const enableBtn = $("pushEnableBtn");
  const disableBtn = $("pushDisableBtn");

  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    if (stateEl) stateEl.textContent = "Bu tarayıcı web bildirimlerini desteklemiyor.";
    enableBtn?.classList.add("hidden");
    disableBtn?.classList.add("hidden");
    return;
  }

  let cfg = { configured: false, publicKey: "" };
  try {
    const r = await fetch(PUSH_API + "/config", { cache: "no-store" });
    if (r.ok) cfg = await r.json();
  } catch {}

  const reg = await getPushRegistration();
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;

  if (sub && Notification.permission === "granted") {
    trigger?.classList.add("push-active-btn");
    if (stateEl) stateEl.textContent = "Durum: Bildirimler açık ✓";
    enableBtn?.classList.add("hidden");
    disableBtn?.classList.remove("hidden");
  } else {
    trigger?.classList.remove("push-active-btn");
    if (!cfg.configured) {
      if (stateEl) stateEl.textContent = "Bildirim anahtarları (VAPID) henüz Cloudflare Worker ayarlarına eklenmedi.";
    } else if (Notification.permission === "denied") {
      if (stateEl) stateEl.textContent = "Tarayıcıda bildirim izni engellenmiş. Adres çubuğundaki kilit ikonundan izin ver.";
    } else {
      if (stateEl) stateEl.textContent = "Durum: Bildirimler kapalı.";
    }
    enableBtn?.classList.remove("hidden");
    disableBtn?.classList.add("hidden");
  }
}

function openPushModal() {
  $("pushModal").classList.remove("hidden");
  setStatus("pushModalStatus", "");
  refreshPushUI();
}
function closePushModal() {
  $("pushModal")?.classList.add("hidden");
}
$("pushTrigger")?.addEventListener("click", () => {
  if ($("pushModal").classList.contains("hidden")) openPushModal();
  else closePushModal();
});
$("pushModalClose")?.addEventListener("click", closePushModal);
$("pushModal")?.addEventListener("click", e => { if (e.target === $("pushModal")) closePushModal(); });

$("pushEnableBtn")?.addEventListener("click", async () => {
  setStatus("pushModalStatus", "İzin isteniyor...");
  try {
    const cfgRes = await fetch(PUSH_API + "/config", { cache: "no-store" });
    const cfg = await cfgRes.json().catch(() => ({}));
    if (!cfg.configured || !cfg.publicKey) {
      throw Error("Worker ayarlarında VAPID anahtarları henüz tanımlı değil.");
    }
    const perm = await Notification.requestPermission();
    if (perm !== "granted") throw Error("Bildirim izni verilmedi.");

    const reg = await getPushRegistration();
    if (!reg) throw Error("Service Worker başlatılamadı.");
    await navigator.serviceWorker.ready;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToUint8(cfg.publicKey)
      });
    }
    const auth = getMemberAuth();
    const memberId = isAdmin ? [...ADMIN_MEMBER_IDS][0] : (auth ? auth.memberId : "");
    const r = await fetch(PUSH_API + "/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        subscription: sub.toJSON(),
        memberId
      })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Abonelik kaydedilemedi.");
    setStatus("pushModalStatus", "Bildirimler açıldı ✓", "ok");
    await refreshPushUI();
    if (isAdmin) loadPushAdminInfo();
  } catch (e) {
    setStatus("pushModalStatus", e.message, "err");
  }
});

$("pushDisableBtn")?.addEventListener("click", async () => {
  setStatus("pushModalStatus", "Kapatılıyor...");
  try {
    const reg = await getPushRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub) {
      await fetch(PUSH_API + "/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint })
      }).catch(() => {});
      await sub.unsubscribe();
    }
    setStatus("pushModalStatus", "Bildirimler kapatıldı.", "ok");
    await refreshPushUI();
    await refreshScoreNotifyUI();
    if (isAdmin) loadPushAdminInfo();
  } catch (e) {
    setStatus("pushModalStatus", e.message, "err");
  }
});

async function loadPushAdminInfo() {
  if (!isAdmin) return;
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  const el = $("pushAdminCount");
  if (!el) return;
  try {
    const r = await fetch(PUSH_API + "/count", { headers: { "X-Admin-Password": password } });
    if (!r.ok) { el.textContent = "Bildirim bilgisi alınamadı."; return; }
    const res = await r.json();
    if (!res.configured) {
      el.textContent = "VAPID anahtarları henüz Worker'da ayarlı değil. Kayıtlı cihaz: " + (res.count || 0);
    } else {
      el.textContent = `Aktif bildirim abonesi: ${res.count || 0} cihaz`;
    }
  } catch {
    el.textContent = "Bildirim bilgisi alınamadı.";
  }
}

$("sendPushBtn")?.addEventListener("click", async () => {
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  const title = $("pushTitle").value.trim() || "squad";
  const body = $("pushBody").value.trim();
  const url = $("pushUrl").value || "./";
  if (!body) { setStatus("pushAdminStatus", "Bildirim mesajı yaz.", "err"); return; }
  setStatus("pushAdminStatus", "Gönderiliyor...");
  try {
    const r = await fetch(PUSH_API + "/send", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Password": password },
      body: JSON.stringify({ title, body, url })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Bildirim gönderilemedi.");
    $("pushBody").value = "";
    const msg = res.total === 0
      ? "Kayıtlı bildirim abonesi yok."
      : `Gönderildi ✓ (${res.sent}/${res.total} cihaza ulaştı${res.removed ? `, ${res.removed} eski abonelik temizlendi` : ""})`;
    setStatus("pushAdminStatus", msg, res.sent > 0 ? "ok" : "");
    loadPushAdminInfo();
  } catch (e) {
    setStatus("pushAdminStatus", e.message, "err");
  }
});



/* === KİŞİSEL PUAN DEĞİŞİMİ BİLDİRİM ABONELİĞİ === */
let scoreNotifySubscribed = false;

function currentScoreNotifyMemberId() {
  if (isAdmin) return [...ADMIN_MEMBER_IDS][0] || "";
  const auth = getMemberAuth();
  return auth ? auth.memberId : "";
}

function updateScoreNotifyButtons() {
  const stateEl = $("memberScoreNotifyState");
  const modalBtn = $("memberScoreNotifyBtn");
  const supported = ("serviceWorker" in navigator) && ("PushManager" in window) && ("Notification" in window);

  if (stateEl && modalBtn) {
    if (!supported) {
      stateEl.textContent = "Bu tarayıcı puan bildirimlerini desteklemiyor.";
      modalBtn.classList.add("hidden");
    } else {
      modalBtn.classList.remove("hidden");
      if (scoreNotifySubscribed) {
        stateEl.textContent = "Durum: Açık ✓ Puanın değiştiğinde bu cihaza bildirim gelir.";
        modalBtn.textContent = "🔕 Puan bildirimini kapat";
        modalBtn.classList.add("push-active-btn");
      } else {
        stateEl.textContent = "Puanın arttığında veya azaldığında tarayıcına anlık bildirim gelsin.";
        modalBtn.textContent = "🔔 Puan bildirimlerine abone ol";
        modalBtn.classList.remove("push-active-btn");
      }
    }
  }

  document.querySelectorAll("[data-score-notify-btn]").forEach(btn => {
    if (!supported) {
      btn.classList.add("hidden");
      return;
    }
    btn.classList.remove("hidden");
    if (scoreNotifySubscribed) {
      btn.textContent = "🔔 Puan Bildirimi: Açık";
      btn.classList.add("push-active-btn");
    } else {
      btn.textContent = "🔕 Puan Bildirimi";
      btn.classList.remove("push-active-btn");
    }
  });
}

async function refreshScoreNotifyUI() {
  const myId = currentScoreNotifyMemberId();
  if (!myId || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    scoreNotifySubscribed = false;
    updateScoreNotifyButtons();
    return;
  }
  try {
    const reg = await getPushRegistration();
    const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
    if (sub && Notification.permission === "granted") {
      const r = await fetch(PUSH_API + "/prefs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ endpoint: sub.endpoint })
      });
      const res = await r.json().catch(() => ({}));
      scoreNotifySubscribed = !!(res.subscribed && res.scoreNotify && res.memberId === myId);
    } else {
      scoreNotifySubscribed = false;
    }
  } catch {
    scoreNotifySubscribed = false;
  }
  updateScoreNotifyButtons();
}

async function toggleScoreNotify(statusId = "memberScoreNotifyStatus") {
  const myId = currentScoreNotifyMemberId();
  if (!myId) {
    setStatus(statusId, "Puan bildirimi için giriş yapmalısın.", "err");
    return;
  }
  const btns = [ $("memberScoreNotifyBtn"), ...document.querySelectorAll("[data-score-notify-btn]") ].filter(Boolean);
  btns.forEach(b => { b.disabled = true; });
  setStatus(statusId, scoreNotifySubscribed ? "Puan bildirimi kapatılıyor..." : "Abone olunuyor...");

  try {
    const reg = await getPushRegistration();
    if (!reg) throw Error("Service Worker başlatılamadı.");
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();

    if (scoreNotifySubscribed) {
      if (sub) {
        const r = await fetch(PUSH_API + "/prefs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint, scoreNotify: false })
        });
        const res = await r.json().catch(() => ({}));
        if (!r.ok && r.status !== 404) throw Error(res.error || "Abonelik güncellenemedi.");
      }
      scoreNotifySubscribed = false;
      setStatus(statusId, "Puan bildirimleri kapatıldı.", "ok");
    } else {
      const cfgRes = await fetch(PUSH_API + "/config", { cache: "no-store" });
      const cfg = await cfgRes.json().catch(() => ({}));
      if (!cfg.configured || !cfg.publicKey) {
        throw Error("Worker ayarlarında VAPID anahtarları tanımlı değil.");
      }
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw Error("Tarayıcı bildirim izni verilmedi.");
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlB64ToUint8(cfg.publicKey)
        });
      }
      const r = await fetch(PUSH_API + "/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          memberId: myId,
          scoreNotify: true
        })
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Abonelik kaydedilemedi.");
      scoreNotifySubscribed = true;
      setStatus(statusId, "Puan bildirimlerine abone oldun ✓", "ok");
    }
    await refreshScoreNotifyUI();
    await refreshPushUI();
  } catch (e) {
    setStatus(statusId, e.message, "err");
  } finally {
    btns.forEach(b => { b.disabled = false; });
  }
}

$("memberScoreNotifyBtn")?.addEventListener("click", () => toggleScoreNotify("memberScoreNotifyStatus"));
window.isScoreNotifySubscribed = () => scoreNotifySubscribed;
window.refreshScoreNotifyUI = refreshScoreNotifyUI;
window.toggleScoreNotify = toggleScoreNotify;

/* === CHANGELOG (YENİLİKLER & GÜNCELLEME GEÇMİŞİ) === */
function markChangelogSeen() {
  if (changelogData.length && changelogData[0].id) {
    localStorage.setItem(SEEN_CHANGELOG_KEY, changelogData[0].id);
  }
}

function renderChangelogModal(isAutoPopup = false) {
  const host = $("changelogList");
  const trigger = $("changelogTrigger");
  if (trigger && changelogData.length && changelogData[0].version) {
    trigger.textContent = `✨ Yenilikler (${changelogData[0].version})`;
  }
  if (!host) return;
  if (!changelogData.length) {
    host.innerHTML = '<p class="empty">Henüz güncelleme notu yok.</p>';
    return;
  }

  const [latest, ...older] = changelogData;
  const renderCard = (r, isLatest) => {
    const items = Array.isArray(r.items) ? r.items : [];
    const canDel = isAdmin && !r.builtin;
    return `<article class="cl-card${isLatest ? " is-latest" : ""}">
      <div class="cl-head">
        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
          <span class="cl-ver">${esc(r.version)}</span>
          ${isLatest && isAutoPopup ? '<span class="cl-new-pill">YENİ</span>' : ""}
        </div>
        <div style="display:flex;align-items:center;gap:0.4rem">
          <span class="video-date">${esc(formatPollDate(r.created))}</span>
          ${canDel ? `<button type="button" class="chat-del-btn" data-del-cl="${esc(r.id)}" title="Güncellemeyi sil">✕</button>` : ""}
        </div>
      </div>
      <h3 class="cl-title">${esc(r.title)}</h3>
      <ul class="cl-items">${items.map(it => `<li>${esc(it)}</li>`).join("")}</ul>
    </article>`;
  };

  let markup = renderCard(latest, true);
  if (older.length) {
    markup += `<div class="cl-prev-title">ÖNCEKİ GÜNCELLEMELER (${older.length})</div>`;
    markup += older.map(r => renderCard(r, false)).join("");
  }
  host.innerHTML = markup;

  host.querySelectorAll("[data-del-cl]").forEach(b => b.onclick = async () => {
    if (!confirm("Bu güncelleme notu ve eşleşen log kaydı silinsin mi?")) return;
    const password = localStorage.getItem(TOKEN_KEY) || "";
    try {
      const r = await fetch(`${CHANGELOG_API}/${encodeURIComponent(b.dataset.delCl)}`, {
        method: "DELETE",
        headers: { "X-Admin-Password": password }
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Silinemedi.");
      changelogData = Array.isArray(res.releases) ? res.releases : [];
      renderChangelogModal(false);
      await loadLogs();
    } catch (e) { alert(e.message); }
  });
}

function openChangelogModal(isAutoPopup = false) {
  renderChangelogModal(isAutoPopup);
  $("changelogModal").classList.remove("hidden");
}

function closeChangelogModal() {
  if ($("changelogModal")?.classList.contains("hidden")) return;
  $("changelogModal").classList.add("hidden");
  markChangelogSeen();
}

$("changelogTrigger")?.addEventListener("click", () => openChangelogModal(false));
$("logsChangelogBtn")?.addEventListener("click", () => openChangelogModal(false));
$("changelogModalClose")?.addEventListener("click", closeChangelogModal);
$("changelogModalAck")?.addEventListener("click", closeChangelogModal);
$("changelogModal")?.addEventListener("click", e => { if (e.target === $("changelogModal")) closeChangelogModal(); });

$("publishChangelogBtn")?.addEventListener("click", async () => {
  const password = localStorage.getItem(TOKEN_KEY) || "";
  if (!password) return;
  const version = $("clVersionInput").value.trim();
  const title = $("clTitleInput").value.trim();
  const items = $("clItemsInput").value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const notify = !!$("clNotifyInput")?.checked;

  if (!version || !title || !items.length) {
    setStatus("clAdminStatus", "Sürüm, başlık ve en az 1 madde gir.", "err");
    return;
  }
  setStatus("clAdminStatus", "Yayınlanıyor...");
  try {
    const r = await fetch(CHANGELOG_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Admin-Password": password },
      body: JSON.stringify({ version, title, items, notify })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Yayınlanamadı.");
    changelogData = Array.isArray(res.releases) ? res.releases : changelogData;
    markChangelogSeen();
    $("clVersionInput").value = "";
    $("clTitleInput").value = "";
    $("clItemsInput").value = "";
    if ($("clNotifyInput")) $("clNotifyInput").checked = false;
    renderChangelogModal(false);
    await loadLogs();
    let msg = `${version} yayınlandı ve Geçmiş (Logs) listesine eklendi ✓`;
    if (res.push && res.push.configured && res.push.total > 0) {
      msg += ` (${res.push.sent}/${res.push.total} cihaza bildirim gitti.)`;
    }
    setStatus("clAdminStatus", msg, "ok");
  } catch (e) {
    setStatus("clAdminStatus", e.message, "err");
  }
});

async function loadChangelog() {
  try {
    const r = await fetch(CHANGELOG_API + "?_=" + Date.now(), { cache: "no-store" });
    if (!r.ok) return;
    const res = await r.json();
    changelogData = Array.isArray(res.releases) ? res.releases : [];
    renderChangelogModal(false);
    if (changelogData.length && changelogData[0].id) {
      const seen = localStorage.getItem(SEEN_CHANGELOG_KEY);
      if (seen !== changelogData[0].id) {
        openChangelogModal(true);
      }
    }
  } catch {}
}


(async () => {
  updateAuthGateUI(); // kayıtlı oturum varsa site hemen açılır
  const password = localStorage.getItem(TOKEN_KEY);
  // Puan verisi ve şifre kontrolü aynı anda yapılır
  const [, check] = await Promise.all([loadData(), password ? verifyAdminPassword(password) : null]);
  if (check && check.ok) {
    showEditor(check.token || password, check.pins);
  } else if (check && check.invalid) {
    localStorage.removeItem(TOKEN_KEY);
  }
  await fetchMyPerms();
  if (isAdmin || getMemberAuth()) {
    if (!scoreboardLoaded) await loadData(); else render();
    await Promise.all([loadMemberTags(), loadPolls(), loadLogs(), loadChangelog()]);
    refreshPushUI();
    refreshScoreNotifyUI();
  } else {
    updateAuthGateUI();
    await loadRosterForLogin();
  }
})();
