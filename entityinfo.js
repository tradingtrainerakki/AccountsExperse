// ============================================================================
// entityinfo.js  —  F3 (Company / Trust Manager) me har company ki PEHCHAAN
//
//   Ek jaise naam ki do company dikhein to pata chale kaun si asli hai:
//   har naam ke neeche chhoti line: ID | kitne voucher | kitne ledger | aakhri voucher ki taareekh
//   "DEFAULT_ENTITY" wali company par "Moola (Default)" ka nishaan, khaali company par "KHAALI" ka nishaan.
//
//   JAD (root cause) ka ilaaj — aage se same naam ki do company ban hi nahi sakti:
//     1. "Restore as New" ab same naam ki company ko rokta hai (pehle bina jaanche nayi bana deta tha)
//     2. "Alter Current" me naam badal kar kisi doosri company ka naam rakhna ab rokta hai
//     3. Bina data wali phantom "DEFAULT_ENTITY" ab list me nahi dikhti (jab doosri company maujood ho)
//     4. Type ka label ek jaisa ("Trust" / "Company") — pehle "Trust" aur "trust" alag dikhte the
//
// Load order: index.html me sabse LAST.
// ============================================================================
(function () {
  "use strict";
  const h = (s) => escHtml(s);

  function infoOf(id) {
    const d = (typeof getEntityData === "function") ? getEntityData(id) : null;
    if (!d) return { empty: true, v: 0, l: 0, last: "", noData: true };
    const vs = Array.isArray(d.vouchers) ? d.vouchers : [];
    const last = vs.reduce((m, v) => (v.date && v.date > m ? v.date : m), "");
    return { empty: vs.length === 0, v: vs.length, l: Array.isArray(d.ledgers) ? d.ledgers.length : 0, last, noData: false, gstin: (d.company || {}).gstin || "" };
  }

  function decorate() {
    const body = document.getElementById("modalBody");
    if (!body) return;
    body.querySelectorAll("button[onclick]").forEach(btn => {
      const m = /(?:switchEntity|openDeleteEntityModal)\('([^']+)'\)/.exec(btn.getAttribute("onclick") || "");
      if (!m) return;
      const row = btn.parentElement && btn.parentElement.parentElement;       // button -> buttons div -> row
      if (!row || row.querySelector(".ent-info")) return;
      const id = m[1], inf = infoOf(id);
      const left = row.firstElementChild;
      if (!left) return;
      const tags = [];
      if (id === "DEFAULT_ENTITY") tags.push('<span style="background:#dbeafe;color:#1e40af;padding:0 5px;border-radius:3px;font-weight:700;">Moola (Default)</span>');
      if (inf.empty) tags.push('<span style="background:#fee2e2;color:#b91c1c;padding:0 5px;border-radius:3px;font-weight:700;">KHAALI — koi voucher nahi</span>');
      const line = `ID: <b>${h(id)}</b> &nbsp;|&nbsp; <b>${inf.v}</b> voucher &nbsp;|&nbsp; ${inf.l} ledger${inf.last ? ` &nbsp;|&nbsp; aakhri voucher: ${h(typeof fmtDate === "function" ? fmtDate(inf.last) : inf.last)}` : ""}${inf.gstin ? ` &nbsp;|&nbsp; GSTIN ${h(inf.gstin)}` : ""}`;
      const div = document.createElement("div");
      div.className = "ent-info";
      div.style.cssText = "font-size:11px;color:#475569;margin-top:2px;";
      div.innerHTML = line + (tags.length ? " &nbsp;" + tags.join(" ") : "");
      left.appendChild(div);
    });
  }

  const _open = window.openEntitySwitcherModal;
  if (typeof _open === "function") {
    window.openEntitySwitcherModal = function () {
      const r = _open.apply(this, arguments);
      try { decorate(); } catch (e) { /* ignore */ }
      return r;
    };
  }
  // ------------------------------------------------------------------ JAD KA ILAAJ
  const nameTaken = (name, exceptId) => typeof entityNameExists === "function" && !!String(name || "").trim() && entityNameExists(String(name).trim(), exceptId);

  // 1) Restore as New: same naam ki company ban gayi = duplicate ka asli kaaran
  const _restore = window.applyRestore;
  if (typeof _restore === "function") {
    window.applyRestore = function (mode) {
      if (mode === "new" && typeof RESTORE_DATA !== "undefined" && RESTORE_DATA && RESTORE_DATA.company && nameTaken(RESTORE_DATA.company.name, null)) {
        toast("⚠ \"" + RESTORE_DATA.company.name + "\" naam ki company pehle se hai. Wahi company F3 se chun kar 'Replace Current' dabayein, ya backup ka naam badal kar dobara Restore karein.");
        return;
      }
      return _restore.apply(this, arguments);
    };
  }

  // 2) Alter Current: naam badal kar kisi aur company ka naam rakhna roko
  const _alter = window.saveCompanyAlter;
  if (typeof _alter === "function") {
    window.saveCompanyAlter = function () {
      const el = document.getElementById("caName");
      if (el && nameTaken(el.value, CURRENT_ENTITY_ID)) { toast("⚠ Is naam ki doosri company / trust pehle se hai — alag naam likhein"); return; }
      return _alter.apply(this, arguments);
    };
  }

  // 3) Bina data wali DEFAULT_ENTITY (phantom) list me na dikhao
  const _list = window.getSavedEntitiesList;
  if (typeof _list === "function") {
    window.getSavedEntitiesList = function () {
      const list = _list.apply(this, arguments);
      if (list.length > 1 && list.includes("DEFAULT_ENTITY") && CURRENT_ENTITY_ID !== "DEFAULT_ENTITY" &&
          localStorage.getItem("TALLY_PRIME_GST_DB_DEFAULT_ENTITY") === null) return list.filter(x => x !== "DEFAULT_ENTITY");
      return list;
    };
  }

  // 4) "Trust" aur "trust" ek jaisa dikhe (sirf dikhne me; data nahi badalta)
  const _label = window.entityLabel;
  if (typeof _label === "function") {
    window.entityLabel = function () {
      const r = _label.apply(this, arguments);
      if (r && /^trust$/i.test(r.type)) r.type = "Trust";
      else if (r && /^company$/i.test(r.type)) r.type = "Company";
      return r;
    };
  }

  window.__entityinfo = { infoOf, decorate };
})();
