(() => {
  const base = "https://squad-admin.ayazinlikocer.workers.dev/api/edits";
  const MAX_VIDEO_BYTES = 50 * 1024 * 1024;
  const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
  const ALLOWED_VIDEO_TYPES = ["video/mp4", "video/webm"];
  const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  const $ = id => document.getElementById(id);
  const token = () => localStorage.getItem("squad_score_admin_password") || "";
  const memberAuth = () => {
    try {
      const raw = localStorage.getItem("squad_member_auth");
      if (!raw) return null;
      const p = JSON.parse(raw);
      return (p && p.memberId && p.pin) ? p : null;
    } catch { return null; }
  };
  const memberName = id => {
    if (!id) return "";
    if (id === "admin") return "Hazım";
    return typeof window.getMemberNameById === "function" ? window.getMemberNameById(id) : "";
  };

  let admin = false;
  let editing = null;
  let publicItems = [];
  let folders = [];
  let currentFolderId = "";
  let targetMediaId = null;
  let movingItem = null;

  const headers = () => {
    const h = {};
    const t = token();
    if (t) h["X-Admin-Password"] = t;
    const m = memberAuth();
    if (m) {
      h["X-Member-Id"] = m.memberId;
      h["X-Member-Pin"] = m.pin;
    }
    return h;
  };
  const status = (id, msg, type = "") => {
    const el = $(id);
    if (!el) return;
    el.textContent = msg;
    el.className = "status " + type;
  };

  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Intl.DateTimeFormat("tr-TR", {
        day: "numeric",
        month: "short",
        year: "numeric"
      }).format(new Date(iso));
    } catch {
      return "";
    }
  }

  function renderStorage(storage) {
    let el = $("storageInfo");
    if (!storage) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      const editor = $("editor");
      if (!editor) return;
      el = document.createElement("p");
      el.id = "storageInfo";
      el.className = "muted mono";
      el.style.cssText = "font-size:0.72rem;margin:0.85rem 0 0;opacity:0.7;";
      editor.append(el);
    }
    const mb = storage.used / (1024 * 1024);
    const usedText = mb >= 1024 ? (mb / 1024).toFixed(2) + " GB" : mb.toFixed(1) + " MB";
    const pct = ((storage.used / storage.limit) * 100).toFixed(1);
    el.textContent = `Depolama: ${usedText} / 9 GB (%${pct})`;
  }

  function updatePendingBadge(count) {
    const badge = $("pendingBadge");
    if (!badge) return;
    if (admin && count > 0) {
      badge.textContent = String(count);
      badge.classList.remove("hidden");
    } else {
      badge.classList.add("hidden");
    }
  }

  function pauseAllVideos(except = null) {
    document.querySelectorAll("#editGrid video, #pendingGrid video").forEach(v => {
      if (v !== except && !v.paused) v.pause();
    });
  }

  function mediaUrlHash() {
    return currentFolderId ? `#medya?f=${encodeURIComponent(currentFolderId)}` : "#medya";
  }

  function switchTab(tab, pushHash = true) {
    const isHome = tab === "home";
    const isPolls = tab === "polls";
    const isEdits = tab === "edits";
    $("homeView").hidden = !isHome;
    if ($("pollsView")) $("pollsView").hidden = !isPolls;
    $("editsView").hidden = !isEdits;
    $("navHome").setAttribute("aria-selected", String(isHome));
    if ($("navPolls")) $("navPolls").setAttribute("aria-selected", String(isPolls));
    $("navEdits").setAttribute("aria-selected", String(isEdits));
    if (!isEdits) pauseAllVideos();
    if (pushHash) {
      const nextHash = isEdits ? mediaUrlHash() : (isPolls ? "#anketler" : "");
      if (location.hash !== nextHash) {
        history.pushState(null, "", nextHash || (location.pathname + location.search));
      }
    }
    if (!targetMediaId) window.scrollTo({ top: 0, behavior: "smooth" });
    if (isEdits) load();
    if (isPolls && typeof window.loadPolls === "function") window.loadPolls();
  }

  function syncFromHash() {
    const h = location.hash || "";
    if (h.startsWith("#medya") || h.startsWith("#videolar")) {
      const vm = h.match(/[?&]v=([0-9a-f-]{36})/i);
      const fm = h.match(/[?&]f=([0-9a-f-]{36})/i);
      targetMediaId = vm ? vm[1] : null;
      currentFolderId = fm ? fm[1] : "";
      switchTab("edits", false);
    } else if (h.startsWith("#anketler")) {
      targetMediaId = null;
      switchTab("polls", false);
    } else {
      targetMediaId = null;
      switchTab("home", false);
    }
  }

  $("navHome").onclick = () => { targetMediaId = null; switchTab("home", true); };
  if ($("navPolls")) $("navPolls").onclick = () => { targetMediaId = null; switchTab("polls", true); };
  $("navEdits").onclick = () => { targetMediaId = null; switchTab("edits", true); };
  window.addEventListener("hashchange", syncFromHash);
  window.addEventListener("popstate", syncFromHash);

  async function api(path = "", opts = {}) {
    const r = await fetch(base + path, { ...opts, headers: { ...headers(), ...opts.headers } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || "İşlem başarısız.");
    return d;
  }

  function uploadMediaWithProgress(file, title, description, folderId, labelPrefix = "", scorePayload = null) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", base);
      const t = token();
      if (t) xhr.setRequestHeader("X-Admin-Password", t);
      const m = memberAuth();
      if (m && !t) {
        xhr.setRequestHeader("X-Member-Id", m.memberId);
        xhr.setRequestHeader("X-Member-Pin", m.pin);
        const author = memberName(m.memberId) || "Üye";
        xhr.setRequestHeader("X-Edit-Author", encodeURIComponent(author));
      }
      xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
      xhr.setRequestHeader("X-Edit-Title", encodeURIComponent(title));
      xhr.setRequestHeader("X-Edit-Description", encodeURIComponent(description));
      xhr.setRequestHeader("X-Edit-Folder", encodeURIComponent(folderId || ""));
      if (scorePayload) {
        xhr.setRequestHeader("X-Edit-Score", encodeURIComponent(JSON.stringify(scorePayload)));
      }

      xhr.upload.onprogress = e => {
        if (e.lengthComputable) {
          const pct = Math.min(100, Math.round((e.loaded / e.total) * 100));
          status("editStatus", `${labelPrefix}${pct < 100 ? `Yükleniyor... %${pct}` : "Kaydediliyor, neredeyse bitti..."}`);
        }
      };

      xhr.onload = () => {
        let d = {};
        try { d = JSON.parse(xhr.responseText); } catch {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(d);
        else reject(new Error(d.error || `Yükleme başarısız (HTTP ${xhr.status}).`));
      };

      xhr.onerror = () => reject(new Error("Bağlantı hatası. Tekrar dene."));
      xhr.send(file);
    });
  }

  function button(label, fn, cls = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = fn;
    return b;
  }

  /* === KLASÖR YARDIMCILARI === */
  function getFolderById(id) {
    return folders.find(f => f.id === id) || null;
  }

  function getFolderPath(folderId) {
    const chain = [];
    const seen = new Set();
    let cur = folderId;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const f = getFolderById(cur);
      if (!f) break;
      chain.unshift(f);
      cur = f.parentId || "";
    }
    return chain;
  }

  function getFolderLabel(folderId) {
    if (!folderId) return "Ana klasör";
    const path = getFolderPath(folderId);
    return path.length ? path.map(f => f.name).join(" / ") : "Ana klasör";
  }

  function getDescendantSet(rootId) {
    const set = new Set([rootId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of folders) {
        if (f.parentId && set.has(f.parentId) && !set.has(f.id)) {
          set.add(f.id);
          changed = true;
        }
      }
    }
    return set;
  }

  function buildFolderOptionsList(parentId = "", depth = 0, out = [], seen = new Set()) {
    const kids = folders
      .filter(f => (f.parentId || "") === parentId && !seen.has(f.id))
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "tr"));
    for (const k of kids) {
      seen.add(k.id);
      const prefix = depth === 0 ? "📁 " : ("　".repeat(depth) + "↳ ");
      out.push({ id: k.id, label: prefix + k.name });
      buildFolderOptionsList(k.id, depth + 1, out, seen);
    }
    return out;
  }

  function populateFolderSelect(selectEl, selectedId = "") {
    if (!selectEl) return;
    selectEl.replaceChildren();
    const rootOpt = document.createElement("option");
    rootOpt.value = "";
    rootOpt.textContent = "🏠 Ana klasör";
    selectEl.append(rootOpt);
    for (const opt of buildFolderOptionsList()) {
      const o = document.createElement("option");
      o.value = opt.id;
      o.textContent = opt.label;
      selectEl.append(o);
    }
    selectEl.value = (selectedId && getFolderById(selectedId)) ? selectedId : "";
  }

  function openFolder(folderId, pushHash = true) {
    currentFolderId = (folderId && getFolderById(folderId)) ? folderId : "";
    if ($("videoSearch")) $("videoSearch").value = "";
    if (pushHash) {
      const nextHash = mediaUrlHash();
      if (location.hash !== nextHash) {
        history.pushState(null, "", nextHash);
      }
    }
    renderMediaView();
  }

  function renderBreadcrumbs() {
    const host = $("mediaBreadcrumbs");
    if (!host) return;
    host.replaceChildren();

    const path = getFolderPath(currentFolderId);
    const rootBtn = button("🏠 Ana klasör", () => openFolder(""), "crumb-btn" + (path.length === 0 ? " active" : ""));
    host.append(rootBtn);

    path.forEach((f, idx) => {
      const sep = document.createElement("span");
      sep.className = "crumb-sep";
      sep.textContent = "›";
      const isLast = idx === path.length - 1;
      const btn = button(f.name, () => openFolder(f.id), "crumb-btn" + (isLast ? " active" : ""));
      host.append(sep, btn);
    });
  }

  function renderFolderGrid(hideFolders) {
    const host = $("folderGrid");
    if (!host) return;
    host.replaceChildren();
    if (hideFolders) {
      host.hidden = true;
      return;
    }

    const children = folders
      .filter(f => (f.parentId || "") === currentFolderId)
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "tr"));

    if (!children.length) {
      host.hidden = true;
      return;
    }
    host.hidden = false;

    for (const f of children) {
      const desc = getDescendantSet(f.id);
      const itemCount = publicItems.filter(it => desc.has(it.folderId || "")).length;
      const subCount = folders.filter(sub => (sub.parentId || "") === f.id).length;

      const card = document.createElement("div");
      card.className = "folder-card";

      const mainBtn = document.createElement("button");
      mainBtn.type = "button";
      mainBtn.className = "folder-card-main";
      mainBtn.onclick = () => openFolder(f.id);

      const icon = document.createElement("span");
      icon.className = "folder-icon";
      icon.textContent = "📁";

      const metaDiv = document.createElement("span");
      metaDiv.className = "folder-meta";

      const nameEl = document.createElement("span");
      nameEl.className = "folder-name";
      nameEl.textContent = f.name;

      const countEl = document.createElement("span");
      countEl.className = "folder-count";
      countEl.textContent = subCount > 0 ? `${itemCount} öğe · ${subCount} alt klasör` : `${itemCount} öğe`;

      metaDiv.append(nameEl, countEl);
      mainBtn.append(icon, metaDiv);
      card.append(mainBtn);

      if (admin) {
        const actions = document.createElement("div");
        actions.className = "folder-card-actions";
        const renameBtn = button("✎", async e => {
          e.stopPropagation();
          const next = prompt("Yeni klasör adı:", f.name);
          if (!next || !next.trim() || next.trim() === f.name) return;
          try {
            const res = await api(`/folders/${f.id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ name: next.trim() })
            });
            folders = res.folders || folders;
            renderMediaView();
            status("galleryStatus", "Klasör adı güncellendi ✓", "ok");
          } catch (err) {
            alert(err.message);
          }
        });
        renameBtn.title = "Klasörü yeniden adlandır";

        const delBtn = button("🗑", async e => {
          e.stopPropagation();
          const msg = `"${f.name}" klasörü (ve varsa alt klasörleri) silinsin mi?\n\nİçindeki fotoğraf ve videolar silinmez, üst klasöre taşınır.`;
          if (!confirm(msg)) return;
          try {
            const res = await api(`/folders/${f.id}`, { method: "DELETE" });
            folders = res.folders || [];
            if (currentFolderId && !getFolderById(currentFolderId)) {
              currentFolderId = res.movedTo || "";
            }
            await load();
            status("galleryStatus", "Klasör silindi; içindeki dosyalar üst klasöre taşındı ✓", "ok");
          } catch (err) {
            alert(err.message);
          }
        }, "danger");
        delBtn.title = "Klasörü sil";

        actions.append(renameBtn, delBtn);
        card.append(actions);
      }
      host.append(card);
    }
  }

  /* === FOTOĞRAF BÜYÜTME (LIGHTBOX) === */
  function openMediaLightbox(item, srcUrl) {
    const modal = $("mediaLightbox");
    if (!modal) return;
    $("mediaLightboxTitle").textContent = item.title || "Fotoğraf";
    const body = $("mediaLightboxBody");
    body.replaceChildren();
    const img = document.createElement("img");
    img.src = srcUrl;
    img.alt = item.title || "";
    body.append(img);
    const descEl = $("mediaLightboxDesc");
    if (descEl) {
      descEl.textContent = item.description || "";
      descEl.hidden = !item.description;
    }
    const dl = $("mediaLightboxDownload");
    if (dl) dl.href = srcUrl + "?download=1";
    modal.classList.remove("hidden");
  }

  function closeMediaLightbox() {
    const modal = $("mediaLightbox");
    if (!modal) return;
    modal.classList.add("hidden");
    $("mediaLightboxBody")?.replaceChildren();
  }

  $("mediaLightboxClose")?.addEventListener("click", closeMediaLightbox);
  $("mediaLightbox")?.addEventListener("click", e => {
    if (e.target === $("mediaLightbox")) closeMediaLightbox();
  });

  /* === TAŞIMA MODALI === */
  function openMoveModal(item) {
    movingItem = item;
    $("moveMediaName").textContent = item.title || "Öğe";
    populateFolderSelect($("moveMediaSelect"), item.folderId || "");
    status("moveMediaStatus", "");
    $("moveMediaModal").classList.remove("hidden");
  }

  function closeMoveModal() {
    movingItem = null;
    $("moveMediaModal")?.classList.add("hidden");
  }

  $("moveMediaClose")?.addEventListener("click", closeMoveModal);
  $("moveMediaCancel")?.addEventListener("click", closeMoveModal);
  $("moveMediaModal")?.addEventListener("click", e => {
    if (e.target === $("moveMediaModal")) closeMoveModal();
  });
  $("moveMediaConfirm")?.addEventListener("click", async () => {
    if (!movingItem) return;
    const targetFolder = $("moveMediaSelect").value || "";
    status("moveMediaStatus", "Taşınıyor...");
    try {
      await api("/move", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: movingItem.id, folderId: targetFolder })
      });
      closeMoveModal();
      await load();
      status("galleryStatus", "Öğe taşındı ✓", "ok");
    } catch (err) {
      status("moveMediaStatus", err.message, "err");
    }
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      closeMediaLightbox();
      closeMoveModal();
    }
  });

  function focusTargetMedia() {
    if (!targetMediaId) return;
    const found = publicItems.find(x => x.id === targetMediaId);
    if (found && (found.folderId || "") !== currentFolderId) {
      currentFolderId = found.folderId || "";
      renderMediaView();
      return;
    }
    const card = document.querySelector(`.edit-card[data-video-id="${targetMediaId}"]`);
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.add("highlight");
      setTimeout(() => card.classList.remove("highlight"), 2600);
      targetMediaId = null;
    }
  }

  function renderItems(items, host, state, showFolderChip = false) {
    host.replaceChildren();
    if (!items.length) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = state === "pending"
        ? "Onay bekleyen içerik yok."
        : (currentFolderId ? "Bu klasörde henüz fotoğraf veya video yok." : "Gösterilecek fotoğraf veya video yok.");
      host.append(p);
      return;
    }

    for (const v of items) {
      const isImage = v.mediaType === "image" || String(v.contentType || "").startsWith("image/");
      const srcUrl = base + "/" + state + "/" + v.id;

      const card = document.createElement("article");
      card.className = "edit-card";
      card.dataset.videoId = v.id;

      if (isImage) {
        const wrap = document.createElement("div");
        wrap.className = "media-thumb-wrap";
        const img = document.createElement("img");
        img.className = "media-thumb";
        img.loading = "lazy";
        img.src = srcUrl;
        img.alt = v.title || "";
        img.onclick = () => openMediaLightbox(v, srcUrl);

        const badge = document.createElement("span");
        badge.className = "media-type-badge";
        badge.textContent = "FOTO";
        wrap.append(img, badge);
        card.append(wrap);
      } else {
        const video = document.createElement("video");
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        video.src = srcUrl;
        video.addEventListener("play", () => pauseAllVideos(video));
        card.append(video);
      }

      const info = document.createElement("div");
      info.className = "edit-info";

      const title = document.createElement("h3");
      title.textContent = v.title;
      info.append(title);

      const metaRow = document.createElement("div");
      metaRow.className = "media-meta-row";
      const dateText = formatDate(v.created);
      if (dateText) {
        const dateEl = document.createElement("span");
        dateEl.className = "video-date";
        dateEl.textContent = dateText;
        metaRow.append(dateEl);
      }
      const authorLabel = v.uploaderId ? (memberName(v.uploaderId) || v.uploaderName || "") : (v.uploaderName || "");
      if (authorLabel) {
        const authorEl = document.createElement("span");
        authorEl.className = "uploader-chip" + (v.uploaderId === "admin" ? " is-admin" : "");
        authorEl.textContent = (v.uploaderId === "admin" ? "⚙ " : "👤 ") + authorLabel;
        metaRow.append(authorEl);
        if (v.uploaderId === "admin") authorEl.insertAdjacentHTML("afterend", memberTagHtml([...ADMIN_MEMBER_IDS][0]));
      }
      if (v.scoreMemberName && v.scorePointEffect !== undefined && v.scorePointEffect !== "") {
        const pts = Number(v.scorePointEffect);
        const scChip = document.createElement("span");
        scChip.className = "media-score-chip " + (pts >= 0 ? "pos" : "neg");
        const signStr = pts >= 0 ? "+" : "";
        scChip.textContent = `${pts >= 0 ? "▲" : "▼"} ${v.scoreMemberName} (${signStr}${pts} puan)`;
        if (v.scoreCategoryName) scChip.title = `${v.scoreCategoryName} (${Number(v.scoreDelta) > 0 ? "+" : ""}${v.scoreDelta} adet)`;
        metaRow.append(scChip);
      }
      if ((showFolderChip || state === "pending") && v.folderId && getFolderById(v.folderId)) {
        const chip = document.createElement("span");
        chip.className = "folder-chip";
        chip.textContent = "📁 " + getFolderLabel(v.folderId);
        chip.title = "Klasöre git";
        chip.onclick = () => openFolder(v.folderId);
        metaRow.append(chip);
      }
      if (metaRow.childNodes.length) info.append(metaRow);

      if (v.description) {
        const desc = document.createElement("p");
        desc.textContent = v.description;
        info.append(desc);
      }

      const actions = document.createElement("div");
      actions.className = "edit-actions";

      if (state === "public") {
        const likeBtn = document.createElement("button");
        likeBtn.type = "button";
        likeBtn.className = "like-btn" + (v.liked ? " liked" : "");
        likeBtn.textContent = `${v.liked ? "♥" : "♡"} ${v.likes || 0}`;
        likeBtn.onclick = async () => {
          likeBtn.disabled = true;
          try {
            const res = await api(`/public/${v.id}/like`, { method: "POST" });
            v.likes = res.likes;
            v.liked = res.liked;
            likeBtn.className = "like-btn" + (v.liked ? " liked" : "");
            likeBtn.textContent = `${v.liked ? "♥" : "♡"} ${v.likes}`;
          } catch (e) {
            alert(e.message);
          } finally {
            likeBtn.disabled = false;
          }
        };
        actions.append(likeBtn);

        const shareBtn = button("🔗", async () => {
          const shareUrl = `${location.origin}${location.pathname}#medya?v=${v.id}`;
          try {
            await navigator.clipboard.writeText(shareUrl);
            shareBtn.textContent = "✓";
            setTimeout(() => { shareBtn.textContent = "🔗"; }, 1400);
          } catch {
            prompt("Bağlantı:", shareUrl);
          }
        });
        shareBtn.title = "Linki kopyala";
        actions.append(shareBtn);

        const commentBtn = button(`💬 ${v.commentCount || 0}`, () => {
          if (typeof window.openCommentsModal === "function") {
            window.openCommentsModal("media", v.id, v.title || "Medya");
          }
        }, "comment-trigger-btn");
        commentBtn.dataset.mediaCommentBtn = v.id;
        commentBtn.title = "Yorumlar";
        actions.append(commentBtn);
      }

      const link = document.createElement("a");
      link.href = srcUrl + "?download=1";
      link.textContent = "↓ İndir";
      link.className = "btn";
      actions.append(link);

      const curMember = memberAuth();
      const isOwner = !admin && state === "public" && !!curMember && v.uploaderId === curMember.memberId;

      if (admin) {
        actions.append(button("Taşı", () => openMoveModal(v)));
      }
      if (admin || isOwner) {
        actions.append(button("Düzenle", () => {
          editing = { v, state };
          $("editTitle").value = v.title;
          $("editDesc").value = v.description || "";
          populateFolderSelect($("editFolder"), v.folderId || "");
          $("editFile").required = false;
          $("editFile").multiple = false;
          $("editFileLabel").hidden = true;
          if ($("editScoreSection")) $("editScoreSection").classList.add("hidden");
          $("editForm").hidden = false;
          $("editForm").scrollIntoView({ behavior: "smooth", block: "center" });
        }));
      }
      if (admin && state === "pending") {
        actions.append(button("✓ Onayla", () => act(state, v.id, "POST", "/approve"), "primary"));
      }
      if (admin || isOwner) {
        actions.append(button(state === "pending" ? "✕ Reddet" : "Sil", () => {
          if (confirm("Bu dosya kalıcı olarak silinsin mi?")) act(state, v.id, "DELETE");
        }, "danger"));
      }

      info.append(actions);
      card.append(info);
      host.append(card);
    }

    if (state === "public") focusTargetMedia();
  }

  function renderMediaView() {
    if (currentFolderId && !getFolderById(currentFolderId)) {
      currentFolderId = "";
    }

    const q = ($("videoSearch")?.value || "").trim().toLocaleLowerCase("tr");
    const typeFilter = $("mediaTypeFilter")?.value || "all";
    const sortMode = $("videoSort")?.value || "newest";
    const isSearching = q.length > 0 || typeFilter !== "all";

    renderBreadcrumbs();
    renderFolderGrid(isSearching);

    const hint = $("mediaSearchHint");
    if (hint) {
      if (isSearching) {
        hint.hidden = false;
        hint.textContent = q ? `"${q}" için tüm klasörlerde arama sonuçları:` : "Tüm klasörlerde filtrelenen içerikler:";
      } else {
        hint.hidden = true;
      }
    }

    const lbl = $("mediaItemsLabel");
    if (lbl) {
      const hasSubfolders = !isSearching && folders.some(f => (f.parentId || "") === currentFolderId);
      lbl.hidden = !hasSubfolders;
    }

    let list = isSearching ? [...publicItems] : publicItems.filter(v => (v.folderId || "") === currentFolderId);
    if (typeFilter === "image") list = list.filter(v => v.mediaType === "image");
    else if (typeFilter === "video") list = list.filter(v => v.mediaType !== "image");
    if (q) {
      list = list.filter(v =>
        String(v.title || "").toLocaleLowerCase("tr").includes(q) ||
        String(v.description || "").toLocaleLowerCase("tr").includes(q)
      );
    }

    if (sortMode === "likes") {
      list.sort((a, b) => (b.likes || 0) - (a.likes || 0) || String(b.created || "").localeCompare(String(a.created || "")));
    } else {
      list.sort((a, b) => String(b.created || "").localeCompare(String(a.created || "")));
    }

    renderItems(list, $("editGrid"), "public", isSearching);
    populateFolderSelect($("editFolder"), editing ? (editing.v.folderId || "") : currentFolderId);

    const folderToggle = $("folderAddToggle");
    if (folderToggle) folderToggle.classList.toggle("hidden", !admin);
    const editFileEl = $("editFile");
    if (editFileEl && !editing) editFileEl.multiple = admin || !!memberAuth();
  }

  $("videoSearch")?.addEventListener("input", renderMediaView);
  $("videoSort")?.addEventListener("change", renderMediaView);
  $("mediaTypeFilter")?.addEventListener("change", renderMediaView);

  async function act(state, id, method, suffix = "") {
    try {
      const res = await api("/" + state + "/" + id + suffix, { method });
      await load();
      if (res && res.scoreApplied) {
        if (typeof window.loadData === "function") await window.loadData();
        if (typeof window.loadLogs === "function") await window.loadLogs();
      }
    } catch (e) {
      alert(e.message);
    }
  }

  async function load() {
    try {
      if (!token() && !memberAuth()) {
        publicItems = [];
        folders = [];
        renderMediaView();
        updatePendingBadge(0);
        return;
      }
      const d = await api();
      admin = !!d.admin;
      publicItems = d.videos || [];
      folders = Array.isArray(d.folders) ? d.folders : [];
      renderStorage(admin ? d.storage : null);
      renderMediaView();
      $("pendingArea").hidden = !admin;
      if (admin) {
        const p = await api("/pending");
        const pendingList = p.videos || [];
        updatePendingBadge(pendingList.length);
        renderItems(pendingList, $("pendingGrid"), "pending", true);
      } else {
        updatePendingBadge(0);
      }
      status("galleryStatus", "");
    } catch (e) {
      status("galleryStatus", e.message, "err");
    }
  }

  /* === KLASÖR OLUŞTURMA FORMU === */
  $("folderAddToggle")?.addEventListener("click", () => {
    const f = $("folderForm");
    if (!f) return;
    f.hidden = !f.hidden;
    if (!f.hidden) {
      $("folderParentHint").textContent = `Konum: ${getFolderLabel(currentFolderId)}`;
      status("folderStatus", "");
      setTimeout(() => $("newFolderName").focus(), 30);
    }
  });
  $("folderCancel")?.addEventListener("click", () => {
    $("folderForm").hidden = true;
    $("newFolderName").value = "";
    status("folderStatus", "");
  });
  $("folderForm")?.addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("newFolderName").value.trim();
    if (!name) return;
    status("folderStatus", "Oluşturuluyor...");
    try {
      const res = await api("/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, parentId: currentFolderId })
      });
      folders = res.folders || folders;
      $("newFolderName").value = "";
      $("folderForm").hidden = true;
      status("folderStatus", "");
      renderMediaView();
      status("galleryStatus", `"${name}" klasörü oluşturuldu ✓`, "ok");
    } catch (err) {
      status("folderStatus", err.message, "err");
    }
  });

  function canAttachScore() {
    return typeof window.canEditScores === "function" ? !!window.canEditScores() : admin;
  }

  function updateEditScorePreview() {
    const prevEl = $("editScorePreview");
    if (!prevEl || !$("editScoreEnable")?.checked) {
      if (prevEl) prevEl.textContent = "";
      return;
    }
    const sb = typeof window.getScoreboardData === "function" ? window.getScoreboardData() : null;
    if (!sb) { prevEl.textContent = ""; return; }
    const m = (sb.data.members || []).find(x => x.id === $("editScoreMember")?.value);
    const c = (sb.data.categories || []).find(x => x.id === $("editScoreCategory")?.value);
    if (!m || !c) { prevEl.textContent = ""; return; }
    const sign = Number($("editScoreSign")?.value) < 0 ? -1 : 1;
    const amount = Math.max(1, Math.min(100, Math.abs(parseInt($("editScoreAmount")?.value, 10) || 1)));
    const delta = sign * amount;
    const pts = Math.round(sb.catSign(c) * sb.catWeight(c) * delta * 100) / 100;
    const ptsSign = pts >= 0 ? "+" : "";
    const verb = pts >= 0 ? "kazanacak" : "kaybedecek";
    prevEl.textContent = `Etki: ${m.name} → ${c.name} (${delta > 0 ? "+" : ""}${delta} adet = ${ptsSign}${sb.fmtNum(pts)} puan ${verb})`;
    prevEl.style.color = pts >= 0 ? "var(--green)" : "#ff8d8d";
  }

  function syncEditScoreForm() {
    const sec = $("editScoreSection");
    if (!sec) return;
    const allowed = !editing && canAttachScore();
    sec.classList.toggle("hidden", !allowed);
    if (!allowed) return;
    const sb = typeof window.getScoreboardData === "function" ? window.getScoreboardData() : null;
    if (!sb) return;
    const mSel = $("editScoreMember");
    const cSel = $("editScoreCategory");
    if (mSel) {
      const prevM = mSel.value;
      const ms = [...(sb.data.members || [])].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "tr"));
      mSel.innerHTML = ms.map(m => `<option value="${m.id.replace(/"/g, "&quot;")}">${String(m.name || "").replace(/[<>&]/g, ch => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[ch]))}</option>`).join("") || '<option value="">Üye yok</option>';
      if (prevM && ms.some(x => x.id === prevM)) mSel.value = prevM;
    }
    if (cSel) {
      const prevC = cSel.value;
      const cs = sb.data.categories || [];
      cSel.innerHTML = cs.map(c => {
        const s = sb.catSign(c) < 0 ? "−" : "+";
        const w = sb.fmtNum(sb.catWeight(c));
        const nameSafe = String(c.name || "").replace(/[<>&]/g, ch => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[ch]));
        return `<option value="${c.id.replace(/"/g, "&quot;")}">${nameSafe} (${s}${w} puan)</option>`;
      }).join("") || '<option value="">Kategori yok</option>';
      if (prevC && cs.some(x => x.id === prevC)) cSel.value = prevC;
    }
    updateEditScorePreview();
  }
  window.syncEditScoreForm = syncEditScoreForm;

  $("editScoreEnable")?.addEventListener("change", () => {
    const on = !!$("editScoreEnable").checked;
    if ($("editScoreFields")) $("editScoreFields").hidden = !on;
    updateEditScorePreview();
  });
  ["editScoreMember", "editScoreCategory", "editScoreSign", "editScoreAmount"].forEach(id => {
    $(id)?.addEventListener("change", updateEditScorePreview);
    $(id)?.addEventListener("input", updateEditScorePreview);
  });

  function reset() {
    editing = null;
    $("editForm").reset();
    $("editFile").required = true;
    $("editFile").multiple = admin || !!memberAuth();
    $("editFileLabel").hidden = false;
    if ($("editScoreEnable")) $("editScoreEnable").checked = false;
    if ($("editScoreFields")) $("editScoreFields").hidden = true;
    if ($("editScorePreview")) $("editScorePreview").textContent = "";
    syncEditScoreForm();
    $("editForm").hidden = true;
    populateFolderSelect($("editFolder"), currentFolderId);
    status("editStatus", "");
  }

  $("editAddToggle").onclick = () => {
    reset();
    $("editForm").hidden = false;
  };
  $("editCancel").onclick = reset;

  function filenameToTitle(name) {
    return String(name || "Medya").replace(/\.[^.]+$/, "").trim().slice(0, 100) || "Medya";
  }

  $("editForm").onsubmit = async e => {
    e.preventDefault();
    const submit = $("editForm").querySelector('[type=submit]');
    submit.disabled = true;
    status("editStatus", "Başlatılıyor...");
    try {
      const chosenFolder = $("editFolder").value || "";
      if (editing) {
        const title = $("editTitle").value.trim();
        if (!title) throw Error("Başlık gerekli.");
        await api("/" + editing.state + "/" + editing.v.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, description: $("editDesc").value, folderId: chosenFolder })
        });
        reset();
        await load();
        status("galleryStatus", "İçerik güncellendi ✓", "ok");
      } else {
        const files = [...$("editFile").files];
        if (!files.length) throw Error("En az bir fotoğraf veya video seç.");
        if (!admin && !memberAuth() && files.length > 1) throw Error("Giriş yapmadan aynı anda yalnızca 1 dosya gönderebilirsin.");

        for (const f of files) {
          const isImg = ALLOWED_IMAGE_TYPES.includes(f.type);
          const isVid = ALLOWED_VIDEO_TYPES.includes(f.type);
          if (!isImg && !isVid) throw Error(`Desteklenmeyen dosya: ${f.name} (MP4, WebM, JPG, PNG, WebP veya GIF seç).`);
          if (isImg && f.size > MAX_IMAGE_BYTES) throw Error(`${f.name} 15 MB fotoğraf sınırını aşıyor.`);
          if (isVid && f.size > MAX_VIDEO_BYTES) throw Error(`${f.name} 50 MB video sınırını aşıyor.`);
        }

        let scorePayload = null;
        if (canAttachScore() && $("editScoreEnable")?.checked) {
          const sMemberId = $("editScoreMember")?.value || "";
          const sCategoryId = $("editScoreCategory")?.value || "";
          const sSign = Number($("editScoreSign")?.value) < 0 ? -1 : 1;
          const sAmount = Math.max(1, Math.min(100, Math.abs(parseInt($("editScoreAmount")?.value, 10) || 1)));
          const sReason = ($("editScoreReason")?.value || "").trim().slice(0, 200);
          if (!sMemberId || !sCategoryId) throw Error("Puan etkisi için üye ve kategori seçmelisin.");
          scorePayload = { memberId: sMemberId, categoryId: sCategoryId, delta: sSign * sAmount, reason: sReason };
        }

        const baseTitle = $("editTitle").value.trim();
        const desc = $("editDesc").value.trim();
        let lastPending = false;
        let appliedScore = null;
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const itemTitle = files.length === 1
            ? (baseTitle || filenameToTitle(f.name))
            : (baseTitle ? `${baseTitle} (${i + 1})` : filenameToTitle(f.name));
          const prefix = files.length > 1 ? `[${i + 1}/${files.length}] ` : "";
          const d = await uploadMediaWithProgress(f, itemTitle, desc, chosenFolder, prefix, i === 0 ? scorePayload : null);
          lastPending = !!d.pending;
          if (d.scoreApplied) appliedScore = d.scoreApplied;
        }
        reset();
        currentFolderId = chosenFolder;
        await load();
        if (appliedScore) {
          if (typeof window.loadData === "function") await window.loadData();
          if (typeof window.loadLogs === "function") await window.loadLogs();
        }
        const scoreSuffix = appliedScore
          ? ` · ${appliedScore.memberName} (${appliedScore.pointEffect >= 0 ? "+" : ""}${appliedScore.pointEffect} puan)`
          : "";
        if (files.length > 1) {
          status("galleryStatus", `${files.length} dosya yüklendi ✓${scoreSuffix}`, "ok");
        } else {
          status("galleryStatus", (lastPending ? "Gönderildi; yönetici onayı bekleniyor." : "Yayınlandı ✓") + scoreSuffix, "ok");
        }
      }
    } catch (err) {
      status("editStatus", err.message, "err");
    } finally {
      submit.disabled = false;
    }
  };

  window.reloadMedia = () => load();
  window.updateMediaCommentBadge = (mediaId, count) => {
    const it = publicItems.find(x => x.id === mediaId);
    if (it) it.commentCount = count;
    const btn = document.querySelector(`[data-media-comment-btn="${mediaId}"]`);
    if (btn) btn.textContent = `💬 ${count}`;
  };

  document.getElementById("connect").addEventListener("click", () => setTimeout(load, 50));
  document.getElementById("disconnect").addEventListener("click", () => setTimeout(load, 50));
  syncFromHash();
  if (!location.hash.startsWith("#medya") && !location.hash.startsWith("#videolar")) load();
})();
