/* === Kart arka planı: kapalı / açık kırpma ayarı === */
(() => {
  const DEF = { x: 50, y: 50, z: 1 };
  const host = $("members");
  const idOf = card => ((card.getAttribute("style") || "").match(/api\/banner\/([^?'")]+)/) || [])[1];
  const apply = (card, pos) => ["c", "o"].forEach(k => {
    const p = { ...DEF, ...(pos && pos[k]) };
    card.style.setProperty(`--${k}pos`, `${p.x}% ${p.y}%`);
    card.style.setProperty(`--${k}zoom`, p.z);
  });

  let pending = null;
  $("bannerPicker").addEventListener("change", () => {
    const m = data.members.find(x => x.id === bannerTargetId);
    pending = m ? { id: m.id, v: m.banner?.v } : null;
  });

  function decorate() {
    host.querySelectorAll(".member.has-banner").forEach(card => {
      const m = data.members.find(x => x.id === decodeURIComponent(idOf(card) || ""));
      if (!m) return;
      apply(card, m.banner.pos);
      if (pending && pending.id === m.id && pending.v !== m.banner.v) {
        pending = null;
        setTimeout(() => openAdjust(m, card), 0);
      }
      const bar = card.querySelector(".member-admin-bar");
      if (bar && !bar.querySelector(".adjust-btn")) {
        const b = document.createElement("button");
        b.type = "button"; b.className = "small adjust-btn"; b.textContent = "✂ Kırpmayı ayarla";
        b.onclick = () => openAdjust(m, card);
        bar.append(b);
      }
    });
  }
  new MutationObserver(decorate).observe(host, { childList: true });
  decorate();

  function openAdjust(m, card) {
    const pos = { c: { ...DEF, ...m.banner.pos?.c }, o: { ...DEF, ...m.banner.pos?.o } };
    let mode = "c";
    const width = card.offsetWidth;
    const wrap = document.createElement("div");
    wrap.className = "pp-modal";
    const slider = (key, label, min, max, step) => `<label class="adjust-row">${label}<input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}"></label>`;
    wrap.innerHTML = `<div class="pp-modal-box" style="width:min(720px,100%)"><div class="pp-modal-head"><span class="tag" style="margin:0">ARKA PLAN KIRPMA</span><button type="button" class="small" data-close>✕ Kapat</button></div>
      <div class="admin-modal-body">
        <div class="adjust-tabs"><button type="button" class="small" data-mode="c">Kart kapalıyken</button><button type="button" class="small" data-mode="o">Kart açıkken</button></div>
        <p class="muted" style="margin:0.5rem 0 0;font-size:0.78rem">Resmi parmağınla sürükle, iki parmakla yakınlaştır.</p>
        <div class="adjust-preview"></div>
        ${slider("z", "Yakınlaştır", 1, 3, 0.05)}
        <button type="button" class="primary small" data-save>Kaydet</button><p class="status"></p>
      </div></div>`;
    document.body.append(wrap);
    const preview = wrap.querySelector(".adjust-preview");
    const copy = card.cloneNode(true);
    copy.querySelector(".member-admin-bar")?.remove();
    copy.style.width = width + "px";
    preview.append(copy);
    copy.style.zoom = Math.min(1, preview.clientWidth / width);
    preview.onclick = e => { e.preventDefault(); e.stopPropagation(); };

    // Sürükle / iki parmakla yakınlaştır
    const img = new Image();
    img.src = `${BANNER_API}/${encodeURIComponent(m.id)}?v=${encodeURIComponent(m.banner.v)}`;
    const points = new Map();
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const spread = () => { const [a, b] = [...points.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    preview.onpointerdown = e => { preview.setPointerCapture(e.pointerId); points.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
    preview.onpointerup = preview.onpointercancel = e => points.delete(e.pointerId);
    preview.onpointermove = e => {
      const prev = points.get(e.pointerId);
      if (!prev || !img.naturalWidth) return;
      const before = points.size === 2 ? spread() : 0;
      points.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const p = pos[mode];
      if (points.size === 2) {
        if (before) p.z = clamp(p.z * spread() / before, 1, 3);
      } else {
        const box = copy.getBoundingClientRect();
        const s = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
        const slackX = img.naturalWidth * s * p.z - box.width;
        const slackY = img.naturalHeight * s * p.z - box.height;
        if (slackX > 1) p.x = clamp(p.x - (e.clientX - prev.x) / slackX * 100, 0, 100);
        if (slackY > 1) p.y = clamp(p.y - (e.clientY - prev.y) / slackY * 100, 0, 100);
      }
      wrap.querySelector("[data-k=z]").value = p.z;
      apply(copy, pos);
    };

    const show = () => {
      copy.open = mode === "o";
      apply(copy, pos);
      wrap.querySelectorAll("[data-k]").forEach(i => i.value = pos[mode][i.dataset.k]);
      wrap.querySelectorAll("[data-mode]").forEach(b => b.classList.toggle("primary", b.dataset.mode === mode));
    };
    wrap.querySelectorAll("[data-mode]").forEach(b => b.onclick = () => { mode = b.dataset.mode; show(); });
    wrap.querySelectorAll("[data-k]").forEach(i => i.oninput = () => { pos[mode][i.dataset.k] = Number(i.value); apply(copy, pos); });
    wrap.querySelector("[data-close]").onclick = () => wrap.remove();
    wrap.querySelector("[data-save]").onclick = async () => {
      const status = wrap.querySelector(".status");
      status.textContent = "Kaydediliyor...";
      try {
        const r = await fetch(`${BANNER_API}/${encodeURIComponent(m.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({ pos })
        });
        const res = await r.json().catch(() => ({}));
        if (!r.ok) throw Error(res.error || "Kaydedilemedi (HTTP " + r.status + ").");
        (data.members.find(x => x.id === m.id) || m).banner.pos = res.pos;
        wrap.remove();
        render();
      } catch (e) { status.textContent = e.message; status.className = "status err"; }
    };
    show();
  }
})();
