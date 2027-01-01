/* === SQUAD ANKETLER & GEÇMİŞ (LOGS) === */

/* === ANKETLER SİSTEMİ === */
function syncMemberAndPollSelects() {
  const allMembers = [...data.members]
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "tr"));
  const pollMembers = allMembers.filter(m => !isAdminMember(m));
  const allMemberOpts = allMembers.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");
  const memberOpts = pollMembers.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("");

  ["pinMemberSelect", "memberLoginSelect", "pollTargetMember"].forEach(id => {
    const el = $(id);
    if (!el) return;
    const prev = el.value;
    const isTarget = id === "pollTargetMember";
    const list = isTarget ? allMembers : pollMembers;
    el.innerHTML = (isTarget ? allMemberOpts : memberOpts) || '<option value="">Üye yok</option>';
    if (prev && list.some(m => m.id === prev)) el.value = prev;
  });

  const catEl = $("pollCategory");
  if (catEl) {
    const prevCat = catEl.value;
    catEl.innerHTML = data.categories.map(c =>
      `<option value="${esc(c.id)}">${esc(c.name)} (${catSign(c) < 0 ? "−" : "+"}${fmtNum(catWeight(c))} puan)</option>`
    ).join("") || '<option value="">Kategori yok</option>';
    if (prevCat && data.categories.some(c => c.id === prevCat)) catEl.value = prevCat;
  }

  const votersHost = $("pollVotersList");
  if (votersHost) {
    const checkedIds = new Set([...votersHost.querySelectorAll("input:checked")].map(i => i.value));
    votersHost.innerHTML = allMembers.map(m => {
      const checked = checkedIds.has(m.id);
      return `<label class="voter-pill${checked ? " selected" : ""}">
        <input type="checkbox" value="${esc(m.id)}"${checked ? " checked" : ""}>
        <span>${esc(m.name)}</span>
      </label>`;
    }).join("");
    votersHost.querySelectorAll("input[type=checkbox]").forEach(cb => cb.onchange = () => {
      cb.closest(".voter-pill").classList.toggle("selected", cb.checked);
      updateSelectedVotersCount();
    });
    updateSelectedVotersCount();
  }
  const logFilter = $("logMemberFilter");
  if (logFilter) {
    const prevLog = logFilter.value;
    logFilter.innerHTML =
      '<option value="">Tümü</option>' +
      '<option value="__updates__">✨ Sadece güncellemeler</option>' +
      '<option value="__scores__">📊 Sadece puanlar</option>' +
      allMemberOpts;
    if (prevLog && (prevLog === "__updates__" || prevLog === "__scores__" || allMembers.some(m => m.id === prevLog))) {
      logFilter.value = prevLog;
    }
  }
  updateMemberUI();
}

function updateSelectedVotersCount() {
  const count = $("pollVotersList")?.querySelectorAll("input:checked").length || 0;
  if ($("pollVotersCount")) $("pollVotersCount").textContent = `${count} kişi seçildi`;
}

function pollManageHeaders() {
  if (isAdmin) {
    return { "X-Admin-Password": localStorage.getItem(TOKEN_KEY) || "" };
  }
  const auth = getMemberAuth();
  if (auth) {
    return { "X-Member-Id": auth.memberId, "X-Member-Pin": auth.pin };
  }
  return null;
}

function currentVoterInfo() {
  if (isAdmin) {
    const pw = localStorage.getItem(TOKEN_KEY) || "";
    if (!pw) return null;
    return { id: [...ADMIN_MEMBER_IDS][0], isAdmin: true, headers: { "X-Admin-Password": pw } };
  }
  const auth = getMemberAuth();
  if (auth) {
    return { id: auth.memberId, isAdmin: false, headers: { "X-Member-Id": auth.memberId, "X-Member-Pin": auth.pin } };
  }
  return null;
}

function togglePollKindFields() {
  const kind = $("pollKind")?.value || "score";
  const isScore = kind === "score";
  const isDiscussion = kind === "discussion";
  if ($("pollScoreFields")) $("pollScoreFields").hidden = !isScore;
  if ($("pollGeneralFields")) $("pollGeneralFields").hidden = isScore;
  if ($("pollOptionsWrap")) $("pollOptionsWrap").hidden = isDiscussion;
  if ($("pollQuestionLabel")) {
    $("pollQuestionLabel").textContent = isDiscussion ? "Tartışma / Fikir başlığı" : "Anket sorusu";
  }
  if ($("pollQuestion")) {
    $("pollQuestion").placeholder = isDiscussion
      ? "Örn. Sitenin devamı için neler ekleyelim?"
      : "Örn. Bu akşam hangi oyunu oynayalım?";
  }
  if ($("pollGeneralHint")) {
    $("pollGeneralHint").textContent = isDiscussion
      ? "Seçenek gerekmez; giriş yapan üyeler yorum yazabilir ve yorumlara upvote / downvote verebilir."
      : "Giriş yapan tüm üyeler oy kullanabilir (oylar açık görünür).";
  }
}

function addPollOptionRow(value = "") {
  const host = $("pollOptionsList");
  if (!host) return;
  if (host.children.length >= 8) return;
  const row = document.createElement("div");
  row.className = "poll-opt-row";
  const inp = document.createElement("input");
  inp.className = "field";
  inp.maxLength = 100;
  inp.placeholder = `Seçenek ${host.children.length + 1}`;
  inp.value = value;
  const rm = document.createElement("button");
  rm.type = "button";
  rm.className = "small";
  rm.style.color = "#ff8d8d";
  rm.textContent = "✕";
  rm.title = "Seçeneği kaldır";
  rm.onclick = () => {
    if (host.children.length <= 2) return;
    row.remove();
    [...host.querySelectorAll("input")].forEach((el, idx) => { el.placeholder = `Seçenek ${idx + 1}`; });
  };
  row.append(inp, rm);
  host.append(row);
}

function resetGeneralPollOptions() {
  const host = $("pollOptionsList");
  if (!host) return;
  host.replaceChildren();
  addPollOptionRow("");
  addPollOptionRow("");
}

$("pollKind")?.addEventListener("change", togglePollKindFields);
$("addPollOptionBtn")?.addEventListener("click", () => addPollOptionRow(""));
$("pollSelectAllVoters")?.addEventListener("click", () => {
  $("pollVotersList")?.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.checked = true;
    cb.closest(".voter-pill").classList.add("selected");
  });
  updateSelectedVotersCount();
});
$("pollClearVoters")?.addEventListener("click", () => {
  $("pollVotersList")?.querySelectorAll("input[type=checkbox]").forEach(cb => {
    cb.checked = false;
    cb.closest(".voter-pill").classList.remove("selected");
  });
  updateSelectedVotersCount();
});
resetGeneralPollOptions();

$("pollAddToggle").onclick = () => {
  syncMemberAndPollSelects();
  togglePollKindFields();
  $("pollForm").hidden = !$("pollForm").hidden;
  setStatus("pollFormStatus", "");
};
$("pollCancel").onclick = () => {
  $("pollForm").hidden = true;
  setStatus("pollFormStatus", "");
};

$("pollForm").onsubmit = async e => {
  e.preventDefault();
  const mHeaders = pollManageHeaders();
  if (!mHeaders || !canManagePolls()) { setStatus("pollFormStatus", "Anket oluşturma yetkin yok.", "err"); return; }

  const rawKind = $("pollKind")?.value || "score";
  const kind = rawKind === "general" ? "general" : (rawKind === "discussion" ? "discussion" : "score");
  const notify = !!$("pollNotify")?.checked;
  const durationHours = Number($("pollDuration")?.value || 0);
  let payload;

  if (kind === "discussion") {
    const title = $("pollQuestion").value.trim();
    const description = $("pollGeneralDesc").value.trim();
    if (!title) { setStatus("pollFormStatus", "Tartışma başlığını yaz.", "err"); return; }
    payload = { kind: "discussion", title, description, durationHours, notify };
  } else if (kind === "general") {
    const title = $("pollQuestion").value.trim();
    const description = $("pollGeneralDesc").value.trim();
    const options = [...$("pollOptionsList").querySelectorAll("input")]
      .map(i => i.value.trim())
      .filter(Boolean);
    if (!title) { setStatus("pollFormStatus", "Anket sorusunu yaz.", "err"); return; }
    if (options.length < 2) { setStatus("pollFormStatus", "En az 2 seçenek girmelisin.", "err"); return; }
    const allowMultiple = !!$("pollAllowMultiple")?.checked;
    payload = { kind: "general", title, description, options, allowMultiple, durationHours, notify };
  } else {
    const targetMemberId = $("pollTargetMember").value;
    const categoryId = $("pollCategory").value;
    const sign = Number($("pollSign").value) < 0 ? -1 : 1;
    const amount = Math.abs(parseInt($("pollAmount").value, 10) || 1);
    const delta = sign * amount;
    const reason = $("pollReason").value.trim();
    const allowedVoters = [...$("pollVotersList").querySelectorAll("input:checked")].map(i => i.value);

    if (!allowedVoters.length) {
      setStatus("pollFormStatus", "Oy kullanabilecek en az 1 üye seçmelisin.", "err");
      return;
    }

    const m = data.members.find(x => x.id === targetMemberId);
    const c = data.categories.find(x => x.id === categoryId);
    if (!m || !c) {
      setStatus("pollFormStatus", "Üye ve kategori seçimi geçersiz.", "err");
      return;
    }
    payload = {
      kind: "score",
      targetMemberId: m.id,
      targetMemberName: m.name,
      categoryId: c.id,
      categoryName: c.name,
      categoryType: catSign(c) < 0 ? "negative" : "positive",
      categoryWeight: catWeight(c),
      delta,
      reason,
      allowedVoters,
      durationHours,
      notify
    };
  }

  setStatus("pollFormStatus", "Anket oluşturuluyor...");
  try {
    const r = await fetch(POLLS_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...mHeaders },
      body: JSON.stringify(payload)
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "Anket oluşturulamadı.");

    $("pollReason").value = "";
    $("pollAmount").value = "1";
    $("pollQuestion").value = "";
    $("pollGeneralDesc").value = "";
    if ($("pollDuration")) $("pollDuration").value = "0";
    if ($("pollAllowMultiple")) $("pollAllowMultiple").checked = false;
    resetGeneralPollOptions();
    $("pollVotersList").querySelectorAll("input:checked").forEach(cb => {
      cb.checked = false;
      cb.closest(".voter-pill").classList.remove("selected");
    });
    updateSelectedVotersCount();
    $("pollForm").hidden = true;
    setStatus("pollFormStatus", "");
    await loadPolls();

    let msg = "Anket başlatıldı ✓";
    if (res.push) {
      if (!res.push.configured) msg += " (Bildirim anahtarları henüz ayarlanmamış.)";
      else if (res.push.total === 0) msg += " (Henüz bildirim abonesi yok.)";
      else msg += ` (${res.push.sent}/${res.push.total} cihaza bildirim gitti.)`;
    }
    setStatus("pollsStatus", msg, "ok");
  } catch (err) {
    setStatus("pollFormStatus", err.message, "err");
  }
};

function formatPollDate(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
  } catch { return ""; }
}

function memberNameById(id) {
  if (id === "admin") return "Hazım";
  const m = data.members.find(x => x.id === id);
  return m ? m.name : "Üye";
}
window.getMemberNameById = memberNameById;

function formatTimeLeft(iso) {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return { expired: true, text: "⏱ Süre doldu" };
  const totalMin = Math.ceil(ms / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return { expired: false, text: `⏱ ${days}g ${hours}s kaldı` };
  if (hours > 0) return { expired: false, text: `⏱ ${hours}s ${mins}dk kaldı` };
  return { expired: false, text: `⏱ ${mins}dk kaldı` };
}

function renderPolls() {
  const host = $("pollList");
  if (!host) return;
  const openCount = pollsData.filter(p => p.status === "open" && (!p.expiresAt || Date.now() < Date.parse(p.expiresAt))).length;
  const badge = $("pollsBadge");
  if (badge) {
    if (openCount > 0) {
      badge.textContent = String(openCount);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  if (!pollsData.length) {
    host.innerHTML = '<p class="empty">Henüz açılmış anket yok.</p>';
    return;
  }

  const auth = getMemberAuth();
  const sorted = [...pollsData].sort((a, b) => {
    if (a.status === "open" && b.status !== "open") return -1;
    if (a.status !== "open" && b.status === "open") return 1;
    return String(b.created || "").localeCompare(String(a.created || ""));
  });

  host.innerHTML = sorted.map(p => {
    const votes = p.votes || {};
    const timer = p.status === "open" ? formatTimeLeft(p.expiresAt) : null;
    const isExpired = !!(timer && timer.expired);
    const statusText = p.status === "open"
      ? (isExpired ? "SÜRE DOLDU" : "AÇIK")
      : (p.status === "applied" ? "UYGULANDI" : "KAPATILDI");
    const statusCls = (p.status === "open" && isExpired) ? "closed" : p.status;
    const timerHtml = timer ? `<span class="poll-timer${timer.expired ? " expired" : ""}">${esc(timer.text)}</span>` : "";

    const commentCount = Number(p.commentCount) || 0;
    const isCommentsOpen = openPollComments.has(p.id);
    const commentToggleBtn = `<button type="button" class="small" data-toggle-poll-comments="${esc(p.id)}">💬 Yorumlar (${commentCount})</button>`;
    const commentsBoxHtml = isCommentsOpen
      ? `<div class="poll-comments-box" data-poll-comments-box="${esc(p.id)}">${buildInlineCommentsHtml("poll", p.id)}</div>`
      : "";

    if (p.kind === "discussion") {
      let actionBtns = commentToggleBtn;
      if (p.status === "open" && !auth && !isAdmin) {
        actionBtns += `<span class="muted" style="font-size:0.78rem">Yorum ve oy için sağ üstten Üye Girişi yap.</span>`;
      }
      if (canManagePolls()) {
        if (p.status === "open") {
          actionBtns += `<button type="button" class="small" data-close-poll="${esc(p.id)}">✕ Kapat</button>`;
        }
        actionBtns += `<button type="button" class="small" style="color:#ff8d8d" data-del-poll="${esc(p.id)}">Sil</button>`;
      }
      return `<article class="poll-card is-${esc(statusCls)}">
        <div class="poll-head">
          <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
            <span class="poll-badge ${esc(statusCls)}">${statusText}</span>
            <span class="poll-kind-chip discussion">TARTIŞMA</span>
            ${timerHtml}
          </div>
          <span class="video-date">${esc(formatPollDate(p.created))}</span>
        </div>
        <div class="poll-title">${esc(p.title)}</div>
        ${p.description ? `<p class="poll-reason">${esc(p.description)}</p>` : ""}
        <div class="poll-actions">${actionBtns}</div>
        ${commentsBoxHtml}
      </article>`;
    }

    if (p.kind === "general") {
      const options = Array.isArray(p.options) ? p.options : [];
      const isMulti = !!p.allowMultiple;
      const asChoices = val => Array.isArray(val) ? val : (val ? [val] : []);
      const voter = currentVoterInfo();
      const voteEntries = Object.entries(votes).filter(([, val]) => asChoices(val).length > 0);
      const totalVoters = voteEntries.length;
      const canVote = p.status === "open" && !isExpired && !!voter;
      const myChoices = (voter && votes[voter.id]) ? asChoices(votes[voter.id]) : [];

      const optionsHtml = options.map(opt => {
        const votersForOpt = voteEntries.filter(([, chosen]) => asChoices(chosen).includes(opt.id)).map(([mid]) => mid);
        const cnt = votersForOpt.length;
        const pct = totalVoters > 0 ? Math.round((cnt / totalVoters) * 100) : 0;
        const isMine = myChoices.includes(opt.id);
        const marker = isMulti ? (isMine ? "☑ " : "☐ ") : (isMine ? "✓ " : "");
        const voterChips = votersForOpt.length
          ? `<div class="general-opt-voters">${votersForOpt.map(mid => `<span class="mini-voter">${esc(memberNameById(mid))}</span>`).join("")}</div>`
          : "";
        return `<div class="general-opt${canVote ? " can-vote" : ""}${isMine ? " my-choice" : ""}"${canVote ? ` data-vote-general="${esc(p.id)}" data-vote-opt="${esc(opt.id)}" role="button" tabindex="0"` : ""}>
          <div class="general-opt-bar" style="width:${pct}%"></div>
          <div class="general-opt-content">
            <span class="general-opt-label">${marker}${esc(opt.label)}</span>
            <span class="general-opt-stats">${cnt} oy · %${pct}</span>
          </div>
          ${voterChips}
        </div>`;
      }).join("");

      let actionBtns = commentToggleBtn;
      if (p.status === "open" && isExpired && !isAdmin) {
        actionBtns += `<span class="muted" style="font-size:0.78rem">Oylama süresi doldu.</span>`;
      } else if (p.status === "open" && !auth && !isAdmin) {
        actionBtns += `<span class="muted" style="font-size:0.78rem">Oy vermek için sağ üstten Üye Girişi yap.</span>`;
      }
      if (canManagePolls()) {
        if (p.status === "open") {
          actionBtns += `<button type="button" class="small" data-close-poll="${esc(p.id)}">✕ Kapat</button>`;
        }
        actionBtns += `<button type="button" class="small" style="color:#ff8d8d" data-del-poll="${esc(p.id)}">Sil</button>`;
      }

      return `<article class="poll-card is-${esc(statusCls)}">
        <div class="poll-head">
          <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
            <span class="poll-badge ${esc(statusCls)}">${statusText}</span>
            <span class="poll-kind-chip">NORMAL</span>
            ${isMulti ? '<span class="poll-kind-chip multi">ÇOKLU SEÇİM</span>' : '<span class="poll-kind-chip">TEK SEÇİM</span>'}
            ${timerHtml}
          </div>
          <span class="video-date">${esc(formatPollDate(p.created))}</span>
        </div>
        <div class="poll-title">${esc(p.title)}</div>
        ${p.description ? `<p class="poll-reason">${esc(p.description)}</p>` : ""}
        <div class="general-options">${optionsHtml}</div>
        <div class="poll-summary">${totalVoters} kişi oy kullandı · ${isMulti ? "Birden fazla seçenek işaretlenebilir" : "Tek seçenek seçilebilir"}</div>
        <div class="poll-actions">${actionBtns}</div>
        ${commentsBoxHtml}
      </article>`;
    }

    // Puanlama anketi
    const allowed = Array.isArray(p.allowedVoters) ? p.allowedVoters : [];
    let yesCount = 0, noCount = 0, pendingCount = 0;

    const votersHtml = allowed.map(vid => {
      const v = votes[vid];
      if (v === "yes") yesCount++;
      else if (v === "no") noCount++;
      else pendingCount++;
      const cls = v === "yes" ? "yes" : (v === "no" ? "no" : "pending");
      const icon = v === "yes" ? "✓ Evet" : (v === "no" ? "✕ Hayır" : "⏳ Bekliyor");
      return `<span class="voter-chip ${cls}">${esc(memberNameById(vid))}: ${icon}</span>`;
    }).join("");

    const liveCat = data.categories.find(c => c.id === p.categoryId);
    const w = liveCat ? catWeight(liveCat) : (Number(p.categoryWeight) || 1);
    const sign = liveCat ? catSign(liveCat) : (p.categoryType === "negative" ? -1 : 1);
    const pointEffect = sign * w * Number(p.delta || 0);
    const deltaLabel = `${p.delta > 0 ? "+" : ""}${p.delta} adet`;
    const effectLabel = `${pointEffect > 0 ? "+" : ""}${fmtNum(pointEffect)} puan`;

    const voter = currentVoterInfo();
    const canVote = p.status === "open" && !isExpired && !!voter && (isAdmin || allowed.includes(voter.id));
    const myVote = canVote ? votes[voter.id] : null;

    let actionBtns = "";
    if (canVote) {
      actionBtns += `<button type="button" class="small vote-btn${myVote === "yes" ? " active-yes" : ""}" data-vote-poll="${esc(p.id)}" data-vote-choice="yes">✓ Evet</button>`;
      actionBtns += `<button type="button" class="small vote-btn${myVote === "no" ? " active-no" : ""}" data-vote-poll="${esc(p.id)}" data-vote-choice="no">✕ Hayır</button>`;
    } else if (p.status === "open" && isExpired && !isAdmin) {
      actionBtns += `<span class="muted" style="font-size:0.78rem">Oylama süresi doldu.</span>`;
    } else if (p.status === "open" && !auth && !isAdmin) {
      actionBtns += `<span class="muted" style="font-size:0.78rem">Oy yetkin varsa sağ üstten Üye Girişi yap.</span>`;
    }

    actionBtns += commentToggleBtn;

    if (p.status === "open" && canEditScores()) {
      actionBtns += `<button type="button" class="small primary" data-apply-poll="${esc(p.id)}">✓ Sonucu Uygula (${esc(deltaLabel)})</button>`;
    }
    if (canManagePolls()) {
      if (p.status === "open") {
        actionBtns += `<button type="button" class="small" data-close-poll="${esc(p.id)}">✕ Kapat</button>`;
      }
      actionBtns += `<button type="button" class="small" style="color:#ff8d8d" data-del-poll="${esc(p.id)}">Sil</button>`;
    }

    return `<article class="poll-card is-${esc(statusCls)}">
      <div class="poll-head">
        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap">
          <span class="poll-badge ${esc(statusCls)}">${statusText}</span>
          <span class="poll-kind-chip">PUANLAMA</span>
          ${timerHtml}
        </div>
        <span class="video-date">${esc(formatPollDate(p.created))}</span>
      </div>
      <div class="poll-title">
        ${esc(p.targetMemberName)} → ${esc(p.categoryName)}
        <span class="poll-impact ${pointEffect >= 0 ? "pos" : "neg"}">${esc(deltaLabel)} (${esc(effectLabel)})</span>
      </div>
      ${p.reason ? `<p class="poll-reason">${esc(p.reason)}</p>` : ""}
      <div class="poll-voters">${votersHtml}</div>
      <div class="poll-summary">${yesCount} Evet · ${noCount} Hayır · ${pendingCount} Bekliyor</div>
      <div class="poll-actions">${actionBtns}</div>
      ${commentsBoxHtml}
    </article>`;
  }).join("");

  // Yorum aç/kapat
  host.querySelectorAll("[data-toggle-poll-comments]").forEach(b => b.onclick = async () => {
    const pid = b.dataset.togglePollComments;
    if (openPollComments.has(pid)) {
      openPollComments.delete(pid);
      renderPolls();
    } else {
      openPollComments.add(pid);
      renderPolls();
      await fetchComments("poll", pid);
      renderInlinePollComments(pid);
    }
  });

  // Açık yorum kutularını bağla
  host.querySelectorAll("[data-poll-comments-box]").forEach(box => {
    bindInlineCommentEvents("poll", box.dataset.pollCommentsBox, box);
  });

  // Normal anket oylama
  host.querySelectorAll("[data-vote-general]").forEach(el => {
    const submitVote = async () => {
      const voterNow = currentVoterInfo();
      if (!voterNow) return;
      try {
        const r = await fetch(`${POLLS_API}/${el.dataset.voteGeneral}/vote`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...voterNow.headers
          },
          body: JSON.stringify({ optionId: el.dataset.voteOpt })
        });
        const res = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(res.error || "Oy verilemedi.");
        await loadPolls();
      } catch (e) {
        alert(e.message);
      }
    };
    el.onclick = submitVote;
    el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); submitVote(); } };
  });

  // Puanlama anketi oylama
  host.querySelectorAll("[data-vote-poll]").forEach(b => b.onclick = async () => {
    const voterNow = currentVoterInfo();
    if (!voterNow) return;
    b.disabled = true;
    try {
      const r = await fetch(`${POLLS_API}/${b.dataset.votePoll}/vote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...voterNow.headers
        },
        body: JSON.stringify({ choice: b.dataset.voteChoice })
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Oy verilemedi.");
      await loadPolls();
    } catch (e) {
      alert(e.message);
      b.disabled = false;
    }
  });

  host.querySelectorAll("[data-apply-poll]").forEach(b => b.onclick = async () => {
    if (!confirm("Bu anketin puanı tabloya doğrudan işlensin ve anket kapatılsın mı?")) return;
    const mHeaders = pollManageHeaders();
    if (!mHeaders) return;
    b.disabled = true;
    setStatus("pollsStatus", "Puan tabloya işleniyor...");
    try {
      const r = await fetch(`${POLLS_API}/${b.dataset.applyPoll}/apply`, {
        method: "POST",
        headers: mHeaders
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Uygulanamadı.");
      await loadData();
      await loadLogs();
      await loadPolls();
      setStatus("pollsStatus", "Anket sonucu puan tablosuna işlendi ✓", "ok");
    } catch (e) {
      setStatus("pollsStatus", e.message, "err");
      b.disabled = false;
    }
  });

  host.querySelectorAll("[data-close-poll]").forEach(b => b.onclick = async () => {
    if (!confirm("Anket kapatılsın mı?")) return;
    const mHeaders = pollManageHeaders();
    if (!mHeaders) return;
    try {
      const r = await fetch(`${POLLS_API}/${b.dataset.closePoll}/close`, {
        method: "POST",
        headers: mHeaders
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Kapatılamadı.");
      await loadPolls();
    } catch (e) { alert(e.message); }
  });

  host.querySelectorAll("[data-del-poll]").forEach(b => b.onclick = async () => {
    if (!confirm("Bu anket tamamen silinsin mi?")) return;
    const mHeaders = pollManageHeaders();
    if (!mHeaders) return;
    try {
      const r = await fetch(`${POLLS_API}/${b.dataset.delPoll}`, {
        method: "DELETE",
        headers: mHeaders
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Silinemedi.");
      openPollComments.delete(b.dataset.delPoll);
      await loadPolls();
    } catch (e) { alert(e.message); }
  });
}

async function loadPolls() {
  try {
    const headers = pollManageHeaders() || {};
    const r = await fetch(POLLS_API + "?_=" + Date.now(), { headers, cache: "no-store" });
    if (r.status === 401) { pollsData = []; return; }
    if (!r.ok) throw Error("Anketler yüklenemedi.");
    const res = await r.json();
    pollsData = Array.isArray(res.polls) ? res.polls : [];
    renderPolls();
    setStatus("pollsStatus", "");
  } catch (e) {
    setStatus("pollsStatus", e.message, "err");
  }
}
window.loadPolls = loadPolls;

/* === PUAN GEÇMİŞİ (LOGS) === */
function renderLogs() {
  const host = $("logList");
  const clearBtn = $("clearLogsBtn");
  const moreBtn = $("logMoreBtn");
  if (!host) return;
  if (clearBtn) clearBtn.classList.toggle("hidden", !isAdmin || !logsData.length);

  const filterVal = $("logMemberFilter")?.value || "";
  const filtered = !filterVal
    ? logsData
    : (filterVal === "__updates__"
      ? logsData.filter(l => l.source === "update")
      : (filterVal === "__scores__"
        ? logsData.filter(l => l.source !== "update")
        : logsData.filter(l => l.memberId === filterVal)));

  if (!filtered.length) {
    host.innerHTML = '<p class="empty" style="margin:0">Henüz geçmiş kaydı yok.</p>';
    moreBtn?.classList.add("hidden");
    return;
  }

  const slice = filtered.slice(0, logLimit);
  host.innerHTML = slice.map(l => {
    if (l.source === "update") {
      const summary = Array.isArray(l.items) && l.items.length
        ? l.items.slice(0, 2).join(" · ") + (l.items.length > 2 ? ` (+${l.items.length - 2} madde)` : "")
        : (l.reason || "");
      return `<div class="log-row is-update">
        <div class="log-main">
          <div class="log-line">
            <span class="log-source is-update">Güncelleme</span>
            ${l.version ? `<span class="cl-ver">${esc(l.version)}</span>` : ""}
            <strong>${esc(l.title || "Site güncellendi")}</strong>
          </div>
          ${summary ? `<div class="log-reason">${esc(summary)}</div>` : ""}
        </div>
        <div class="log-right">
          <button type="button" class="small mini-link-btn" data-open-cl="1">Detay</button>
          <span class="video-date">${esc(formatPollDate(l.created))}</span>
          ${isAdmin ? `<button type="button" class="chat-del-btn" data-del-log="${esc(l.id)}" title="Kaydı sil">✕</button>` : ""}
        </div>
      </div>`;
    }

    const pts = Number(l.pointEffect || 0);
    const deltaText = `${l.delta > 0 ? "+" : ""}${l.delta} adet (${pts > 0 ? "+" : ""}${fmtNum(pts)} puan)`;
    const srcText = l.source === "poll" ? "Anket" : (l.source === "appeal" ? "İtiraz" : (l.source === "media" ? "Medya" : "Manuel"));
    const srcCls = l.source === "appeal" ? " is-appeal" : (l.source === "media" ? " is-media" : "");
    const mediaBtnHtml = (l.source === "media" && l.mediaId)
      ? `<button type="button" class="small mini-link-btn" data-open-media="${esc(l.mediaId)}" title="İlgili medyaya git">🎬 Medya</button>`
      : "";
    const curAuth = getMemberAuth();
    const existingAppeal = appealsData.find(a => a.logId === l.id);
    let appealStatusHtml = "";
    let appealBtnHtml = "";
    if (existingAppeal) {
      if (existingAppeal.status === "pending") {
        appealStatusHtml = `<span class="appeal-pill pending">⏳ İtiraz beklemede</span>`;
      } else if (existingAppeal.status === "approved") {
        appealStatusHtml = `<span class="appeal-pill approved">✓ İtiraz onaylandı</span>`;
      } else {
        const noteTip = existingAppeal.resolutionNote ? ` title="${esc(existingAppeal.resolutionNote)}"` : "";
        appealStatusHtml = `<span class="appeal-pill rejected"${noteTip}>✕ İtiraz reddedildi</span>`;
      }
    } else if (!isAdmin && curAuth && l.memberId === curAuth.memberId && l.source !== "appeal") {
      appealBtnHtml = `<button type="button" class="small mini-link-btn appeal-trigger-btn" data-appeal-log="${esc(l.id)}">⚖ İtiraz et</button>`;
    }
    const rejectNoteLine = (existingAppeal && existingAppeal.status === "rejected" && existingAppeal.resolutionNote)
      ? `<div class="log-reason" style="color:#ff8d8d">Red notu: ${esc(existingAppeal.resolutionNote)}</div>`
      : "";
    return `<div class="log-row">
      <div class="log-main">
        <div class="log-line">
          <strong>${esc(l.memberName)}</strong>
          <span class="muted">→ ${esc(l.categoryName)}</span>
          <span class="log-delta ${pts >= 0 ? "pos" : "neg"}">${esc(deltaText)}</span>
          <span class="log-source${srcCls}">${srcText}</span>
          ${appealStatusHtml}
        </div>
        ${l.reason ? `<div class="log-reason">${esc(l.reason)}</div>` : ""}
        ${rejectNoteLine}
      </div>
      <div class="log-right">
        ${mediaBtnHtml}
        ${appealBtnHtml}
        <span class="video-date">${esc(formatPollDate(l.created))}</span>
        ${isAdmin ? `<button type="button" class="chat-del-btn" data-del-log="${esc(l.id)}" title="Kaydı sil">✕</button>` : ""}
      </div>
    </div>`;
  }).join("");

  host.querySelectorAll("[data-open-cl]").forEach(b => b.onclick = () => openChangelogModal(false));
  host.querySelectorAll("[data-open-media]").forEach(b => b.onclick = () => {
    location.hash = `#medya?v=${encodeURIComponent(b.dataset.openMedia)}`;
  });
  host.querySelectorAll("[data-appeal-log]").forEach(b => b.onclick = () => openAppealSubmitModal(b.dataset.appealLog));
  updateAppealsHeaderUI();

  if (moreBtn) {
    if (filtered.length > logLimit) {
      moreBtn.classList.remove("hidden");
      moreBtn.textContent = `Daha fazla göster (${filtered.length - logLimit} kayıt daha)`;
    } else {
      moreBtn.classList.add("hidden");
    }
  }

  host.querySelectorAll("[data-del-log]").forEach(b => b.onclick = async () => {
    if (!confirm("Bu geçmiş kaydı silinsin mi?")) return;
    const password = localStorage.getItem(TOKEN_KEY) || "";
    try {
      const r = await fetch(`${LOGS_API}/${b.dataset.delLog}`, {
        method: "DELETE",
        headers: { "X-Admin-Password": password }
      });
      if (!r.ok) throw Error("Silinemedi.");
      await loadLogs();
    } catch (e) { alert(e.message); }
  });
}

$("logMemberFilter")?.addEventListener("change", () => { logLimit = 10; renderLogs(); });
$("logMoreBtn")?.addEventListener("click", () => { logLimit += 25; renderLogs(); });
$("clearLogsBtn")?.addEventListener("click", async () => {
  if (!confirm("Tüm puan geçmişi kayıtları temizlensin mi?")) return;
  const password = localStorage.getItem(TOKEN_KEY) || "";
  try {
    const r = await fetch(LOGS_API, { method: "DELETE", headers: { "X-Admin-Password": password } });
    if (!r.ok) throw Error("Temizlenemedi.");
    await loadLogs();
    setStatus("logsStatus", "Geçmiş temizlendi.", "ok");
  } catch (e) { setStatus("logsStatus", e.message, "err"); }
});

async function loadLogs() {
  try {
    const h = {};
    const t = localStorage.getItem(TOKEN_KEY) || "";
    const m = getMemberAuth();
    if (t) h["X-Admin-Password"] = t;
    else if (m) { h["X-Member-Id"] = m.memberId; h["X-Member-Pin"] = m.pin; }
    const r = await fetch(LOGS_API + "?_=" + Date.now(), { headers: h, cache: "no-store" });
    if (r.status === 401) { logsData = []; return; }
    if (!r.ok) throw Error("Geçmiş yüklenemedi.");
    const res = await r.json();
    logsData = Array.isArray(res.logs) ? res.logs : [];
    await loadAppeals(false);
    renderLogs();
    setStatus("logsStatus", "");
  } catch (e) {
    setStatus("logsStatus", e.message, "err");
  }
}
window.loadLogs = loadLogs;
/* === PUAN İTİRAZ SİSTEMİ (TWITCH BAN AÇMA TARZI) === */
const APPEALS_API = WORKER_BASE + "/api/appeals";
let appealsData = [];
let appealTargetLogId = null;
let appealsFilter = "pending";

function appealRequestHeaders() {
  const h = {};
  const t = localStorage.getItem(TOKEN_KEY) || "";
  const m = getMemberAuth();
  if (isAdmin && t) h["X-Admin-Password"] = t;
  else if (m) { h["X-Member-Id"] = m.memberId; h["X-Member-Pin"] = m.pin; }
  else if (t) h["X-Admin-Password"] = t;
  return h;
}

function updateAppealsHeaderUI() {
  const btn = $("appealsOpenBtn");
  const badge = $("appealsBadge");
  if (!btn) return;
  const auth = getMemberAuth();
  const pendingCount = appealsData.filter(a => a.status === "pending").length;
  const myAppeals = auth ? appealsData.filter(a => a.memberId === auth.memberId) : [];

  if (isAdmin) {
    btn.classList.remove("hidden");
    btn.childNodes[0].textContent = "⚖ İtirazlar ";
    if (badge) {
      if (pendingCount > 0) {
        badge.textContent = String(pendingCount);
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    }
  } else if (auth && myAppeals.length > 0) {
    const myPending = myAppeals.filter(a => a.status === "pending").length;
    btn.classList.remove("hidden");
    btn.childNodes[0].textContent = "⚖ İtirazlarım ";
    if (badge) {
      if (myPending > 0) {
        badge.textContent = String(myPending);
        badge.classList.remove("hidden");
      } else {
        badge.classList.add("hidden");
      }
    }
  } else {
    btn.classList.add("hidden");
    badge?.classList.add("hidden");
  }
}

async function loadAppeals(shouldRender = true) {
  try {
    const h = appealRequestHeaders();
    if (!h["X-Admin-Password"] && !h["X-Member-Id"]) {
      appealsData = [];
      updateAppealsHeaderUI();
      return;
    }
    const r = await fetch(APPEALS_API + "?_=" + Date.now(), { headers: h, cache: "no-store" });
    if (r.status === 401) { appealsData = []; updateAppealsHeaderUI(); return; }
    if (!r.ok) return;
    const res = await r.json().catch(() => ({}));
    appealsData = Array.isArray(res.appeals) ? res.appeals : [];
    updateAppealsHeaderUI();
    if (shouldRender) {
      renderLogs();
      if (!$("appealsQueueModal")?.classList.contains("hidden")) renderAppealsQueue();
    }
  } catch {}
}

function openAppealSubmitModal(logId) {
  const log = logsData.find(x => x.id === logId);
  if (!log) return;
  appealTargetLogId = logId;
  const pts = Number(log.pointEffect || 0);
  const deltaText = `${log.delta > 0 ? "+" : ""}${log.delta} adet (${pts > 0 ? "+" : ""}${fmtNum(pts)} puan)`;
  $("appealLogSummary").innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap">
      <strong>${esc(log.categoryName)}</strong>
      <span class="log-delta ${pts >= 0 ? "pos" : "neg"}">${esc(deltaText)}</span>
    </div>
    ${log.reason ? `<div class="muted" style="font-size:0.78rem;margin-top:0.35rem">Kayıt sebebi: ${esc(log.reason)}</div>` : ""}
    <div class="video-date" style="margin-top:0.3rem">${esc(formatPollDate(log.created))}</div>
  `;
  $("appealReasonInput").value = "";
  setStatus("appealSubmitStatus", "");
  $("appealSubmitModal").classList.remove("hidden");
  setTimeout(() => $("appealReasonInput").focus(), 40);
}

function closeAppealSubmitModal() {
  appealTargetLogId = null;
  $("appealSubmitModal")?.classList.add("hidden");
}

$("appealSubmitClose")?.addEventListener("click", closeAppealSubmitModal);
$("appealSubmitCancel")?.addEventListener("click", closeAppealSubmitModal);
$("appealSubmitModal")?.addEventListener("click", e => { if (e.target === $("appealSubmitModal")) closeAppealSubmitModal(); });

$("appealSubmitBtn")?.addEventListener("click", async () => {
  const auth = getMemberAuth();
  if (!auth || !appealTargetLogId) return;
  const reason = $("appealReasonInput").value.trim();
  if (!reason) {
    setStatus("appealSubmitStatus", "İtiraz sebebini yazmalısın.", "err");
    return;
  }
  const btn = $("appealSubmitBtn");
  btn.disabled = true;
  setStatus("appealSubmitStatus", "Gönderiliyor...");
  try {
    const r = await fetch(APPEALS_API, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Member-Id": auth.memberId,
        "X-Member-Pin": auth.pin
      },
      body: JSON.stringify({ logId: appealTargetLogId, reason })
    });
    const res = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(res.error || "İtiraz gönderilemedi.");
    appealsData = Array.isArray(res.appeals) ? res.appeals : appealsData;
    closeAppealSubmitModal();
    renderLogs();
    setStatus("logsStatus", "İtirazın yönetici onayına gönderildi ✓", "ok");
  } catch (e) {
    setStatus("appealSubmitStatus", e.message, "err");
  } finally {
    btn.disabled = false;
  }
});

function renderAppealsQueue() {
  const host = $("appealsQueueList");
  if (!host) return;
  const auth = getMemberAuth();
  const baseList = isAdmin
    ? appealsData
    : (auth ? appealsData.filter(a => a.memberId === auth.memberId) : []);

  const pendingCnt = baseList.filter(a => a.status === "pending").length;
  const resolvedCnt = baseList.filter(a => a.status !== "pending").length;

  document.querySelectorAll("[data-appeal-filter]").forEach(btn => {
    const f = btn.dataset.appealFilter;
    btn.setAttribute("aria-selected", f === appealsFilter ? "true" : "false");
    if (f === "pending") btn.textContent = `Bekleyenler (${pendingCnt})`;
    else if (f === "resolved") btn.textContent = `Sonuçlananlar (${resolvedCnt})`;
    else btn.textContent = `Tümü (${baseList.length})`;
  });

  const heading = $("appealsModalHeading");
  if (heading) heading.textContent = isAdmin ? "⚖ İTİRAZ ONAY MENÜSÜ" : "⚖ İTİRAZLARIM";

  const list = baseList.filter(a => {
    if (appealsFilter === "pending") return a.status === "pending";
    if (appealsFilter === "resolved") return a.status !== "pending";
    return true;
  });

  if (!list.length) {
    host.innerHTML = `<p class="empty" style="margin:0.5rem 0">${appealsFilter === "pending" ? "Bekleyen itiraz talebi yok." : "Gösterilecek itiraz kaydı yok."}</p>`;
    return;
  }

  host.innerHTML = list.map(a => {
    const pts = Number(a.pointEffect || 0);
    const deltaText = `${a.delta > 0 ? "+" : ""}${a.delta} adet (${pts > 0 ? "+" : ""}${fmtNum(pts)} puan)`;
    const stLabel = a.status === "pending" ? "BEKLİYOR" : (a.status === "approved" ? "ONAYLANDI" : "REDDEDİLDİ");
    const stCls = a.status;

    let footerHtml = "";
    if (a.status === "pending" && isAdmin) {
      footerHtml = `
        <input class="field appeal-note-input" maxlength="300" data-appeal-note="${esc(a.id)}" placeholder="Karar notu (isteğe bağlı, üyeye görünür)...">
        <div class="appeal-actions">
          <button type="button" class="small primary" data-resolve-appeal="${esc(a.id)}" data-decision="approve">✓ Onayla ve Puanı Geri Al</button>
          <button type="button" class="small" style="color:#ff8d8d" data-resolve-appeal="${esc(a.id)}" data-decision="reject">✕ Reddet</button>
        </div>
      `;
    } else if (a.status === "pending" && auth && a.memberId === auth.memberId) {
      footerHtml = `
        <div class="appeal-actions">
          <span class="muted" style="font-size:0.76rem">Yönetici incelemesi bekleniyor...</span>
          <button type="button" class="small" style="color:#ff8d8d" data-del-appeal="${esc(a.id)}">İtirazı geri çek</button>
        </div>
      `;
    } else {
      footerHtml = `
        <div class="appeal-resolution">
          <div>
            <strong>${a.status === "approved" ? "✓ Puan geri alındı" : "✕ İtiraz reddedildi"}</strong>
            ${a.resolvedAt ? ` · <span class="video-date">${esc(formatPollDate(a.resolvedAt))}</span>` : ""}
          </div>
          ${a.resolutionNote ? `<div class="muted" style="margin-top:0.25rem">Not: ${esc(a.resolutionNote)}</div>` : ""}
          ${isAdmin ? `<div style="margin-top:0.45rem"><button type="button" class="small" style="color:#ff8d8d" data-del-appeal="${esc(a.id)}">Kaydı sil</button></div>` : ""}
        </div>
      `;
    }

    return `<article class="appeal-card is-${esc(stCls)}">
      <div class="appeal-head">
        <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap">
          <span class="appeal-pill ${esc(stCls)}">${stLabel}</span>
          <strong>${esc(a.memberName)}</strong>
        </div>
        <span class="video-date">${esc(formatPollDate(a.created))}</span>
      </div>
      <div class="appeal-log-meta">
        <span>${esc(a.categoryName)}</span>
        <span class="log-delta ${pts >= 0 ? "pos" : "neg"}">${esc(deltaText)}</span>
        ${a.logReason ? `<span class="muted">· ${esc(a.logReason)}</span>` : ""}
      </div>
      <div class="appeal-quote">${esc(a.appealReason)}</div>
      ${footerHtml}
    </article>`;
  }).join("");

  host.querySelectorAll("[data-resolve-appeal]").forEach(btn => btn.onclick = async () => {
    const id = btn.dataset.resolveAppeal;
    const decision = btn.dataset.decision;
    const noteEl = host.querySelector(`[data-appeal-note="${id}"]`);
    const note = noteEl ? noteEl.value.trim() : "";
    const confirmMsg = decision === "approve"
      ? "İtiraz onaylansın ve ilgili puan değişikliği otomatik geri alınsın mı?"
      : "Bu itiraz reddedilsin mi?";
    if (!confirm(confirmMsg)) return;
    btn.disabled = true;
    setStatus("appealsQueueStatus", "İşleniyor...");
    try {
      const r = await fetch(`${APPEALS_API}/${id}/resolve`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Admin-Password": localStorage.getItem(TOKEN_KEY) || "" },
        body: JSON.stringify({ decision, note })
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "İşlem başarısız.");
      appealsData = Array.isArray(res.appeals) ? res.appeals : appealsData;
      if (decision === "approve") await loadData();
      await loadLogs();
      renderAppealsQueue();
      setStatus("appealsQueueStatus", decision === "approve" ? "İtiraz onaylandı ve puan geri alındı ✓" : "İtiraz reddedildi.", "ok");
    } catch (e) {
      setStatus("appealsQueueStatus", e.message, "err");
      btn.disabled = false;
    }
  });

  host.querySelectorAll("[data-del-appeal]").forEach(btn => btn.onclick = async () => {
    if (!confirm("Bu itiraz kaydı silinsin mi?")) return;
    btn.disabled = true;
    try {
      const r = await fetch(`${APPEALS_API}/${btn.dataset.delAppeal}`, {
        method: "DELETE",
        headers: appealRequestHeaders()
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Silinemedi.");
      appealsData = Array.isArray(res.appeals) ? res.appeals : appealsData;
      updateAppealsHeaderUI();
      renderLogs();
      renderAppealsQueue();
    } catch (e) {
      alert(e.message);
      btn.disabled = false;
    }
  });
}

let appealsNotifySubscribed = false;

async function refreshAppealsSubUI() {
  const bar = $("appealsSubBar");
  const stateEl = $("appealsSubState");
  const btn = $("appealsSubToggleBtn");
  if (!bar || !stateEl || !btn) return;

  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    stateEl.textContent = "Bu tarayıcı bildirim aboneliğini desteklemiyor.";
    btn.classList.add("hidden");
    return;
  }
  btn.classList.remove("hidden");
  btn.disabled = false;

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
      appealsNotifySubscribed = !!(res.subscribed && res.appealsNotify);
    } else {
      appealsNotifySubscribed = false;
    }
  } catch {
    appealsNotifySubscribed = false;
  }

  if (appealsNotifySubscribed) {
    stateEl.textContent = "İtiraz bildirimleri: Açık ✓ (sadece abone olanlara gider)";
    btn.textContent = "🔕 Abonelikten çık";
    btn.classList.add("push-active-btn");
  } else {
    stateEl.textContent = "Yeni itiraz geldiğinde anlık bildirim al (isteğe bağlı).";
    btn.textContent = "🔔 İtirazlara abone ol";
    btn.classList.remove("push-active-btn");
  }
}

$("appealsSubToggleBtn")?.addEventListener("click", async () => {
  const btn = $("appealsSubToggleBtn");
  btn.disabled = true;
  setStatus("appealsQueueStatus", appealsNotifySubscribed ? "Abonelik kapatılıyor..." : "Abone olunuyor...");
  try {
    const reg = await getPushRegistration();
    if (!reg) throw Error("Service Worker başlatılamadı.");
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();

    if (appealsNotifySubscribed) {
      if (sub) {
        const r = await fetch(PUSH_API + "/prefs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint, appealsNotify: false })
        });
        const res = await r.json().catch(() => ({}));
        if (!r.ok && r.status !== 404) throw Error(res.error || "Abonelik güncellenemedi.");
      }
      appealsNotifySubscribed = false;
      setStatus("appealsQueueStatus", "İtiraz bildirimleri kapatıldı.", "ok");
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
      const auth = getMemberAuth();
      const memberId = isAdmin ? [...ADMIN_MEMBER_IDS][0] : (auth ? auth.memberId : "");
      const r = await fetch(PUSH_API + "/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          memberId,
          appealsNotify: true
        })
      });
      const res = await r.json().catch(() => ({}));
      if (!r.ok) throw Error(res.error || "Abonelik kaydedilemedi.");
      appealsNotifySubscribed = true;
      setStatus("appealsQueueStatus", "İtiraz bildirimlerine abone oldun ✓", "ok");
    }
    await refreshAppealsSubUI();
    if (typeof refreshPushUI === "function") refreshPushUI();
  } catch (e) {
    setStatus("appealsQueueStatus", e.message, "err");
  } finally {
    btn.disabled = false;
  }
});

async function openAppealsQueueModal() {
  setStatus("appealsQueueStatus", "");
  $("appealsQueueModal").classList.remove("hidden");
  refreshAppealsSubUI();
  await loadAppeals(false);
  renderAppealsQueue();
}

function closeAppealsQueueModal() {
  $("appealsQueueModal")?.classList.add("hidden");
}

$("appealsOpenBtn")?.addEventListener("click", openAppealsQueueModal);
$("appealsQueueClose")?.addEventListener("click", closeAppealsQueueModal);
$("appealsQueueModal")?.addEventListener("click", e => { if (e.target === $("appealsQueueModal")) closeAppealsQueueModal(); });
document.querySelectorAll("[data-appeal-filter]").forEach(btn => {
  btn.addEventListener("click", () => {
    appealsFilter = btn.dataset.appealFilter;
    renderAppealsQueue();
  });
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeAppealSubmitModal();
    closeAppealsQueueModal();
  }
});
