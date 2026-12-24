(() => {
  const base = "https://squad-admin.ayazinlikocer.workers.dev/api/edits";
  const MAX_BYTES = 50 * 1024 * 1024;
  const $ = id => document.getElementById(id);
  const token = () => localStorage.getItem("squad_score_admin_password") || "";
  let admin = false, editing = null, publicVideos = [];

  const headers = () => ({ "X-Admin-Password": token() });
  const status = (id, msg, type = "") => {
    const el = $(id);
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

  function switchTab(tab) {
    const isEdits = tab === "edits";
    $("homeView").hidden = isEdits;
    $("editsView").hidden = !isEdits;
    $("navHome").setAttribute("aria-selected", String(!isEdits));
    $("navEdits").setAttribute("aria-selected", String(isEdits));
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (isEdits) load();
  }
  $("navHome").onclick = () => switchTab("home");
  $("navEdits").onclick = () => switchTab("edits");

  async function api(path = "", opts = {}) {
    const r = await fetch(base + path, { ...opts, headers: { ...headers(), ...opts.headers } });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Error(d.error || "İşlem başarısız.");
    return d;
  }

  function button(label, fn, cls = "") {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (cls) b.className = cls;
    b.onclick = fn;
    return b;
  }

  function render(videos, host, state) {
    host.replaceChildren();
    if (!videos.length) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = state === "pending" ? "Onay bekleyen video yok." : "Eşleşen video yok.";
      host.append(p);
      return;
    }
    for (const v of videos) {
      const card = document.createElement("article");
      card.className = "edit-card";

      const video = document.createElement("video");
      video.controls = true;
      video.preload = "metadata";
      video.playsInline = true;
      video.src = base + "/" + state + "/" + v.id;

      const info = document.createElement("div");
      info.className = "edit-info";

      const title = document.createElement("h3");
      title.textContent = v.title;

      const dateText = formatDate(v.created);
      if (dateText) {
        const dateEl = document.createElement("span");
        dateEl.className = "video-date";
        dateEl.textContent = dateText;
        info.append(title, dateEl);
      } else {
        info.append(title);
      }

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
      }

      const link = document.createElement("a");
      link.href = video.src + "?download=1";
      link.textContent = "↓ İndir";
      link.className = "btn";
      actions.append(link);

      if (admin) {
        actions.append(button("Düzenle", () => {
          editing = { v, state };
          $("editTitle").value = v.title;
          $("editDesc").value = v.description || "";
          $("editFile").required = false;
          $("editFileLabel").hidden = true;
          $("editForm").hidden = false;
          $("editForm").scrollIntoView({ behavior: "smooth", block: "center" });
        }));
        if (state === "pending") {
          actions.append(button("✓ Onayla", () => act(state, v.id, "POST", "/approve"), "primary"));
        }
        actions.append(button(state === "pending" ? "✕ Reddet" : "Sil", () => {
          if (confirm("Bu video silinsin mi?")) act(state, v.id, "DELETE");
        }, "danger"));
      }

      info.append(actions);
      card.append(video, info);
      host.append(card);
    }
  }

  function filterPublicVideos() {
    const q = ($("videoSearch")?.value || "").trim().toLocaleLowerCase("tr");
    const list = q
      ? publicVideos.filter(v =>
          String(v.title || "").toLocaleLowerCase("tr").includes(q) ||
          String(v.description || "").toLocaleLowerCase("tr").includes(q)
        )
      : publicVideos;
    render(list, $("editGrid"), "public");
  }

  $("videoSearch")?.addEventListener("input", filterPublicVideos);

  async function act(state, id, method, suffix = "") {
    try {
      await api("/" + state + "/" + id + suffix, { method });
      await load();
    } catch (e) {
      alert(e.message);
    }
  }

  async function load() {
    try {
      const d = await api();
      admin = d.admin;
      publicVideos = d.videos || [];
      renderStorage(admin ? d.storage : null);
      filterPublicVideos();
      $("pendingArea").hidden = !admin;
      if (admin) {
        const p = await api("/pending");
        render(p.videos || [], $("pendingGrid"), "pending");
      }
      status("galleryStatus", "");
    } catch (e) {
      status("galleryStatus", e.message, "err");
    }
  }

  function reset() {
    editing = null;
    $("editForm").reset();
    $("editFile").required = true;
    $("editFileLabel").hidden = false;
    $("editForm").hidden = true;
    status("editStatus", "");
  }

  $("editAddToggle").onclick = () => { reset(); $("editForm").hidden = false; };
  $("editCancel").onclick = reset;

  $("editForm").onsubmit = async e => {
    e.preventDefault();
    const submit = $("editForm").querySelector('[type=submit]');
    submit.disabled = true;
    status("editStatus", "Yükleniyor, lütfen bekle...");
    try {
      if (editing) {
        await api("/" + editing.state + "/" + editing.v.id, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: $("editTitle").value, description: $("editDesc").value })
        });
        reset();
        status("galleryStatus", "Video güncellendi ✓", "ok");
      } else {
        const file = $("editFile").files[0];
        if (!file) throw Error("Bir video dosyası seç.");
        if (file.size > MAX_BYTES) throw Error("Video 50 MB sınırını aşıyor.");
        const d = await api("", {
          method: "POST",
          headers: {
            "Content-Type": file.type || "video/mp4",
            "X-Edit-Title": encodeURIComponent($("editTitle").value.trim()),
            "X-Edit-Description": encodeURIComponent($("editDesc").value.trim())
          },
          body: file
        });
        reset();
        status("galleryStatus", d.pending ? "Gönderildi; yönetici onayı bekleniyor." : "Video yayınlandı ✓", "ok");
      }
      const msg = $("galleryStatus").textContent;
      await load();
      status("galleryStatus", msg, "ok");
    } catch (err) {
      status("editStatus", err.message, "err");
    } finally {
      submit.disabled = false;
    }
  };

  document.getElementById("connect").addEventListener("click", () => setTimeout(load, 50));
  document.getElementById("disconnect").addEventListener("click", () => setTimeout(load, 50));
  load();
})();
