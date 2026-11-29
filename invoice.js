// ============================================================================
// invoice.js  —  PROFESSIONAL GST TAX INVOICE  (Sales / Credit Note / Debit Note / Purchase)
//
//   * Voucher screen par Alt+P / "Print Invoice" button, GSTR-1 ya Day Book ke "Print" se
//     seedha saaf-suthra A4 invoice khulta hai (purana bhadda format hat gaya)
//   * Header: Company ka naam, pata, GSTIN, PAN | "TAX INVOICE" | Original / Duplicate / Triplicate
//   * Bill To (party ka pata, GSTIN, rajya) + Invoice No., Date, Place of Supply, Reverse Charge
//   * Item table: HSN, Qty, Unit, Rate, Disc%, Taxable, CGST/SGST ya IGST (rate + rakam), Total
//   * HSN-wise tax summary, Amount in Words, Round Off, Grand Total
//   * Bank details, UPI QR (invoice ki rakam ke saath), Terms & Conditions, Signature
//   * 1 copy ya 3 copy (Original / Duplicate / Triplicate) — setting yaad rehti hai
//
// Load order: index.html me sabse LAST (demodata.js ke baad).
// ============================================================================
(function () {
  "use strict";

  const h = (s) => escHtml(s);
  const r2 = (x) => +(+x || 0).toFixed(2);
  const money = (x) => fmtINR(x);
  const ITEM_TYPES = ["Sales", "Credit Note", "Debit Note", "Purchase"];

  // --------------------------------------------------------------- rakam shabdon me
  function inWords(n) {
    const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen",
      "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
    const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
    const two = x => x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? " " + a[x % 10] : "");
    const three = x => (x >= 100 ? a[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " : "") : "") + (x % 100 ? two(x % 100) : "");
    n = Math.floor(n);
    if (n === 0) return "Zero";
    const p = [];
    const cr = Math.floor(n / 1e7); n %= 1e7;
    const lk = Math.floor(n / 1e5); n %= 1e5;
    const th = Math.floor(n / 1e3); n %= 1e3;
    if (cr) p.push(three(cr) + " Crore");
    if (lk) p.push(two(lk) + " Lakh");
    if (th) p.push(two(th) + " Thousand");
    if (n) p.push(three(n));
    return p.join(" ");
  }
  function amountWords(x) {
    const r = Math.floor(x + 1e-9), ps = Math.round((x - r) * 100);
    return "Rupees " + inWords(r) + (ps ? " and " + inWords(ps) + " Paise" : "") + " Only";
  }

  // --------------------------------------------------------------- setting
  const DEFAULT_TERMS = (city) => [
    "Goods once sold will not be taken back or exchanged.",
    "Interest @ 18% p.a. will be charged on overdue payments.",
    `Subject to ${city || "local"} jurisdiction only.`,
    "E. & O.E."
  ].join("\n");

  function cfgOf() {
    const c = DB.company || {};
    const s = c.invCfg || {};
    return {
      copies: s.copies === true,                       // 3 copy
      bank: s.bank !== false,
      qr: s.qr !== false,
      qrAmt: s.qrAmt !== false,                        // QR me invoice ki rakam
      terms: (typeof s.terms === "string" && s.terms.trim()) ? s.terms : DEFAULT_TERMS(c.city)
    };
  }
  function saveCfg(patch) {
    DB.company.invCfg = Object.assign({}, DB.company.invCfg || {}, patch);
    try { if (typeof canWriteData !== "function" || canWriteData()) saveDB(); } catch (e) { /* ignore */ }
  }

  // --------------------------------------------------------------- invoice ka data
  function stateName(code) { return (typeof GST_STATES !== "undefined" && GST_STATES[code]) || ""; }

  function dataFromVoucher(v) {
    const g = v.gst || {};
    const led = (typeof getLedger === "function" ? getLedger(v.partyLedgerId) : null) || {};
    return {
      type: v.type, no: v.vchNo, date: v.date, ref: v.refNo || "", narr: v.narration || "", rcm: !!v.rcm,
      party: led, lines: v.itemLines || [], pos: g.posState || led.stateCode || DB.company.stateCode,
      inter: g.supplyType === "INTER", taxable: r2(g.taxable), cgst: r2(g.cgst), sgst: r2(g.sgst), igst: r2(g.igst),
      roundOff: r2(g.roundOff), total: r2(g.netInvoice || v.amount), hsn: g.hsnSummary || []
    };
  }

  function dataFromState() {
    try { if (typeof syncVoucherHeaderFromDOM === "function") syncVoucherHeaderFromDOM(); } catch (e) { /* ignore */ }
    const s = VCH_STATE;
    const calc = calculateInvoiceGST(s.itemLines, s.partyLedgerId, s.applyRoundOff, s.posState);
    const led = (typeof getLedger === "function" ? getLedger(s.partyLedgerId) : null) || {};
    return {
      type: s.vchType, no: s.vchNo, date: s.date, ref: s.refNo || "", narr: s.narration || "", rcm: !!s.rcm,
      party: led, lines: calc.lines, pos: calc.supply.posState, inter: calc.supply.isInter, taxable: calc.totalTaxable,
      cgst: calc.totalCGST, sgst: calc.totalSGST, igst: calc.totalIGST, roundOff: calc.roundOff, total: calc.netInvoice, hsn: calc.hsnSummary
    };
  }

  // --------------------------------------------------------------- CSS
  const S = (sel) => `.inv-sheet ${sel}, #printArea .inv-sheet ${sel}`;
  const CSS = `
${S("")}{font-family:'Segoe UI',Arial,sans-serif;font-size:11px;color:#111;line-height:1.35;width:100%;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
${S("table")}{border-collapse:collapse;width:100%;}
${S("td")}, ${S("th")}{border:0 !important;padding:3px 6px !important;vertical-align:top;background:transparent !important;color:#111 !important;}
${S("table.inv-outer")}{border:1.5px solid #222 !important;}
${S("td.inv-title")}{text-align:center;font-size:16px;font-weight:800;letter-spacing:3px;padding:7px 6px !important;border-bottom:1px solid #222 !important;position:relative;}
${S(".inv-copy")}{position:absolute;right:8px;top:9px;font-size:9px;font-weight:700;letter-spacing:.3px;color:#444;border:1px solid #888;padding:1px 6px;border-radius:3px;}
${S("td.inv-company")}{text-align:center;padding:8px 6px 7px !important;border-bottom:1px solid #222 !important;}
${S(".inv-cname")}{font-size:20px;font-weight:800;letter-spacing:.3px;color:#064e3b !important;}
${S(".inv-caddr")}{font-size:11px;margin-top:2px;}
${S(".inv-cids")}{font-size:11px;margin-top:3px;font-weight:600;}
${S("td.inv-billto")}{width:55%;border-right:1px solid #222 !important;border-bottom:1px solid #222 !important;padding:6px 8px !important;}
${S("td.inv-meta")}{width:45%;border-bottom:1px solid #222 !important;padding:0 !important;}
${S(".inv-lbl")}{font-size:9.5px;font-weight:700;color:#555 !important;text-transform:uppercase;letter-spacing:.4px;}
${S(".inv-pname")}{font-size:13px;font-weight:800;margin:1px 0;}
${S("table.inv-metat td")}{padding:3px 8px !important;border-bottom:1px solid #ddd !important;}
${S("table.inv-metat tr:last-child td")}{border-bottom:0 !important;}
${S("table.inv-metat td.k")}{width:40%;color:#555 !important;font-size:10px;font-weight:700;text-transform:uppercase;}
${S("table.inv-metat td.v")}{font-weight:700;}
${S("td.inv-items")}{padding:0 !important;border-bottom:1px solid #222 !important;}
${S("table.inv-it th")}{background:#eef2f1 !important;font-size:9.5px;font-weight:800;text-align:center;text-transform:uppercase;padding:5px 3px !important;border-bottom:1px solid #222 !important;border-left:1px solid #999 !important;}
${S("table.inv-it th:first-child")}{border-left:0 !important;}
${S("table.inv-it td")}{border-left:1px solid #bbb !important;padding:4px 4px !important;font-size:10.5px;}
${S("table.inv-it td:first-child")}{border-left:0 !important;text-align:center;}
${S("table.inv-it td.n")}{text-align:right;white-space:nowrap;}
${S("table.inv-it td.c")}{text-align:center;}
${S("table.inv-it tr.fill td")}{height:17px;padding-top:0 !important;padding-bottom:0 !important;}
${S("table.inv-it tr.tot td")}{border-top:1px solid #222 !important;border-bottom:1px solid #222 !important;font-weight:800;background:#f6f8f7 !important;}
${S("td.inv-left")}{width:56%;border-right:1px solid #222 !important;border-bottom:1px solid #222 !important;padding:6px 8px !important;}
${S("td.inv-right")}{width:44%;border-bottom:1px solid #222 !important;padding:0 !important;}
${S("table.inv-tt td")}{padding:3px 8px !important;font-size:11px;}
${S("table.inv-tt td.n")}{text-align:right;white-space:nowrap;}
${S("table.inv-tt tr.grand td")}{border-top:1.5px solid #222 !important;border-bottom:1.5px solid #222 !important;font-size:14px;font-weight:800;background:#e7f1ec !important;padding:6px 8px !important;}
${S(".inv-words")}{font-size:11px;font-weight:700;margin:2px 0 7px;}
${S("table.inv-hsn")}{margin:4px 0 7px;border:1px solid #999 !important;}
${S("table.inv-hsn th")}{font-size:9px;font-weight:800;text-align:center;border:1px solid #999 !important;padding:2px 3px !important;background:#f1f5f9 !important;}
${S("table.inv-hsn td")}{font-size:9.5px;border:1px solid #bbb !important;padding:2px 4px !important;text-align:right;}
${S("table.inv-hsn td:first-child")}{text-align:left;}
${S(".inv-bank")}{font-size:10.5px;line-height:1.5;margin-top:3px;}
${S(".inv-terms")}{font-size:9.5px;color:#333 !important;line-height:1.4;margin-top:3px;white-space:pre-line;}
${S("table.inv-sign td")}{padding:4px 8px !important;}
${S(".inv-qr")}{text-align:center;font-size:9.5px;}
${S(".inv-qr img")}{width:92px;height:92px;display:block;margin:0 auto 2px;}
${S(".inv-signbox")}{text-align:right;font-size:11px;font-weight:700;}
${S(".inv-signsp")}{height:42px;}
${S("td.inv-foot")}{text-align:center;font-size:9.5px;color:#444 !important;padding:5px 6px !important;border-top:0;}
.inv-pg{page-break-after:always;break-after:page;}
.inv-pg:last-child{page-break-after:auto;break-after:auto;}
`;

  function ensureStyle() {
    let st = document.getElementById("invStyle");
    if (!st) { st = document.createElement("style"); st.id = "invStyle"; document.head.appendChild(st); }
    if (st.textContent !== CSS) st.textContent = CSS;
  }

  // --------------------------------------------------------------- UPI QR (rakam ke saath)
  function qrFor(d, cfg) {
    const c = DB.company;
    if (!cfg.qr || !(d.type === "Sales")) return { img: "", cap: "" };
    if (cfg.qrAmt && c.upiId && typeof qrcode === "function") {
      try {
        const vpa = String(c.upiId).trim();
        const url = "upi://pay?pa=" + encodeURIComponent(vpa).replace(/%40/g, "@") + "&pn=" + encodeURIComponent(c.name || "") +
          "&am=" + d.total.toFixed(2) + "&cu=INR&tn=" + encodeURIComponent("Invoice " + d.no);
        const q = qrcode(0, "M"); q.addData(url); q.make();
        return { img: q.createDataURL(6, 2), cap: `Scan to Pay ₹${money(d.total)}` };
      } catch (e) { /* neeche photo wala */ }
    }
    if (c.upiQr) return { img: c.upiQr, cap: "Scan to Pay via UPI" };
    return { img: "", cap: "" };
  }

  // --------------------------------------------------------------- ek copy ka HTML
  const TITLES = { "Sales": "TAX INVOICE", "Credit Note": "CREDIT NOTE", "Debit Note": "DEBIT NOTE", "Purchase": "PURCHASE VOUCHER" };

  function sheetHtml(d, cfg, copyLabel) {
    const c = DB.company || {};
    const inter = d.inter;
    const title = TITLES[d.type] || "TAX INVOICE";
    const party = d.party || {};
    const isPurch = d.type === "Purchase";
    const addr = [c.address, c.address2, c.city, c.pincode ? "- " + c.pincode : ""].filter(Boolean).join(", ");
    const contact = [c.phone ? "Ph: " + c.phone : "", c.email ? "Email: " + c.email : "", c.website ? c.website : ""].filter(Boolean).join("  |  ");
    const ids = [c.gstin ? "GSTIN: " + c.gstin : "", c.pan ? "PAN: " + c.pan : "", c.stateCode ? "State: " + stateName(c.stateCode) + " (" + c.stateCode + ")" : ""].filter(Boolean).join("  |  ");

    // ---- item rows ----
    const cols = inter ? 11 : 13;
    const rows = (d.lines || []).map((l, i) => `<tr>
      <td>${i + 1}</td><td><b>${h(l.itemName)}</b></td><td class="c">${h(l.hsn || "")}</td>
      <td class="n">${h(String(l.qty))}</td><td class="c">${h(l.uom || "")}</td><td class="n">${money(l.rate)}</td>
      <td class="n">${Number(l.discPct) ? h(String(l.discPct)) + "%" : ""}</td><td class="n">${money(l.taxable)}</td>
      ${inter ? `<td class="c">${l.igstRate}%</td><td class="n">${money(l.igstAmt)}</td>`
        : `<td class="c">${l.cgstRate}%</td><td class="n">${money(l.cgstAmt)}</td><td class="c">${l.sgstRate}%</td><td class="n">${money(l.sgstAmt)}</td>`}
      <td class="n"><b>${money(l.lineTotal)}</b></td></tr>`);
    while (rows.length < 10) rows.push(`<tr class="fill">${"<td>&nbsp;</td>".repeat(cols)}</tr>`);
    const qtyTot = r2((d.lines || []).reduce((a, l) => a + (Number(l.qty) || 0), 0));
    const thead = `<tr><th style="width:4%">#</th><th>Description of Goods</th><th style="width:8%">HSN</th><th style="width:7%">Qty</th><th style="width:6%">Unit</th>
      <th style="width:9%">Rate (₹)</th><th style="width:5%">Disc</th><th style="width:11%">Taxable (₹)</th>
      ${inter ? `<th style="width:6%">IGST %</th><th style="width:9%">IGST (₹)</th>` : `<th style="width:5%">CGST %</th><th style="width:8%">CGST (₹)</th><th style="width:5%">SGST %</th><th style="width:8%">SGST (₹)</th>`}
      <th style="width:11%">Total (₹)</th></tr>`;
    const totRow = `<tr class="tot"><td></td><td style="text-align:right">Total</td><td></td><td class="n">${h(String(qtyTot))}</td><td></td><td></td><td></td><td class="n">${money(d.taxable)}</td>
      ${inter ? `<td></td><td class="n">${money(d.igst)}</td>` : `<td></td><td class="n">${money(d.cgst)}</td><td></td><td class="n">${money(d.sgst)}</td>`}
      <td class="n">${money(r2(d.taxable + d.cgst + d.sgst + d.igst))}</td></tr>`;

    // ---- HSN summary ----
    const hs = (d.hsn || []);
    const hsnRows = hs.map(x => {
      const tax = r2((x.cgst || 0) + (x.sgst || 0) + (x.igst || 0));
      return `<tr><td>${h(x.hsn)}</td><td>${money(x.taxable)}</td>${inter
        ? `<td>${x.gstRate}%</td><td>${money(x.igst)}</td>`
        : `<td>${r2(x.gstRate / 2)}%</td><td>${money(x.cgst)}</td><td>${r2(x.gstRate / 2)}%</td><td>${money(x.sgst)}</td>`}<td>${money(tax)}</td></tr>`;
    }).join("");
    const hsnHead = `<tr><th>HSN/SAC</th><th>Taxable</th>${inter ? "<th>IGST %</th><th>IGST</th>" : "<th>CGST %</th><th>CGST</th><th>SGST %</th><th>SGST</th>"}<th>Total Tax</th></tr>`;

    // ---- bank ----
    let bankHtml = "";
    if (cfg.bank && Array.isArray(c.banks) && c.banks.length) {
      const b = c.banks.find(x => x.isDefault) || c.banks[0];
      bankHtml = `<div class="inv-lbl" style="margin-top:6px;">Bank Details</div><div class="inv-bank">
        <b>${h(b.bankName || "")}</b><br>A/c No: <b>${h(b.accNo || "")}</b> &nbsp; IFSC: <b>${h(b.ifsc || "")}</b>${b.address ? "<br>" + h(b.address) : ""}</div>`;
    }

    const qr = qrFor(d, cfg);
    const totalsRows = [
      ["Taxable Value", d.taxable],
      ...(inter ? [["IGST", d.igst]] : [["CGST", d.cgst], ["SGST", d.sgst]]),
      ...(d.roundOff ? [["Round Off", d.roundOff]] : [])
    ].map(([k, v]) => `<tr><td>${k}</td><td class="n">${k === "Round Off" && v > 0 ? "+" : ""}${money(v)}</td></tr>`).join("");

    const sname = h(party.name || "—");
    const posName = stateName(d.pos);

    return `<div class="inv-sheet inv-pg">
      <table class="inv-outer">
        <tr><td colspan="2" class="inv-title">${title}${copyLabel ? `<span class="inv-copy">${copyLabel}</span>` : ""}</td></tr>
        <tr><td colspan="2" class="inv-company">
          <div class="inv-cname">${h(c.name || "")}</div>
          <div class="inv-caddr">${h(addr)}</div>
          ${contact ? `<div class="inv-caddr">${h(contact)}</div>` : ""}
          <div class="inv-cids">${h(ids)}</div></td></tr>
        <tr>
          <td class="inv-billto">
            <div class="inv-lbl">${isPurch ? "Supplier" : "Bill To"}</div>
            <div class="inv-pname">${sname}</div>
            ${party.address ? `<div>${h(party.address)}</div>` : ""}
            <div>${party.gstin ? "GSTIN: <b>" + h(party.gstin) + "</b>" : "<i>Unregistered</i>"}</div>
            <div>State: ${h(stateName(party.stateCode || d.pos))} (${h(party.stateCode || d.pos)})</div>
            ${party.phone ? `<div>Ph: ${h(party.phone)}</div>` : ""}
          </td>
          <td class="inv-meta"><table class="inv-metat">
            <tr><td class="k">${isPurch ? "Voucher No." : (d.type === "Sales" ? "Invoice No." : "Note No.")}</td><td class="v">${h(d.no)}</td></tr>
            <tr><td class="k">Date</td><td class="v">${h(fmtDate(d.date))}</td></tr>
            <tr><td class="k">Place of Supply</td><td class="v">${h(posName)} (${h(d.pos)})</td></tr>
            <tr><td class="k">Reverse Charge</td><td class="v">${d.rcm ? "Yes" : "No"}</td></tr>
            ${d.ref ? `<tr><td class="k">${d.type === "Credit Note" || d.type === "Debit Note" ? "Against Invoice" : "Ref / PO No."}</td><td class="v">${h(d.ref)}</td></tr>` : ""}
          </table></td>
        </tr>
        <tr><td colspan="2" class="inv-items"><table class="inv-it"><thead>${thead}</thead><tbody>${rows.join("")}${totRow}</tbody></table></td></tr>
        <tr>
          <td class="inv-left">
            <div class="inv-lbl">Amount in Words</div><div class="inv-words">${h(amountWords(d.total))}</div>
            ${hs.length ? `<div class="inv-lbl">Tax Summary (HSN-wise)</div><table class="inv-hsn"><thead>${hsnHead}</thead><tbody>${hsnRows}</tbody></table>` : ""}
            ${bankHtml}
            <div class="inv-lbl" style="margin-top:6px;">Terms &amp; Conditions</div><div class="inv-terms">${h(cfg.terms)}</div>
          </td>
          <td class="inv-right">
            <table class="inv-tt">${totalsRows}<tr class="grand"><td>Grand Total</td><td class="n">₹ ${money(d.total)}</td></tr></table>
            <table class="inv-sign"><tr>
              <td style="width:46%;">${qr.img ? `<div class="inv-qr"><img src="${h(qr.img)}" alt="UPI QR">${h(qr.cap)}</div>` : ""}</td>
              <td class="inv-signbox">For ${h(c.name || "")}<div class="inv-signsp"></div>${h(c.signatoryName || "")}<div style="font-weight:600;font-size:10px;">${h(c.signatoryDesig || "Authorised Signatory")}</div></td>
            </tr></table>
          </td>
        </tr>
        <tr><td colspan="2" class="inv-foot">Subject to ${h(c.city || "local")} jurisdiction &nbsp;|&nbsp; This is a computer generated invoice</td></tr>
      </table>
    </div>`;
  }

  function invoiceHtml(d, cfg) {
    if (cfg.copies && d.type === "Sales") {
      return ["ORIGINAL FOR RECIPIENT", "DUPLICATE FOR TRANSPORTER", "TRIPLICATE FOR SUPPLIER"].map(l => sheetHtml(d, cfg, l)).join("");
    }
    return sheetHtml(d, cfg, d.type === "Sales" ? "ORIGINAL FOR RECIPIENT" : "");
  }

  // --------------------------------------------------------------- print
  function printHtml(html) {
    ensureStyle();
    const area = document.getElementById("printArea");
    area.innerHTML = html;
    document.body.classList.add("printing");
    const st = document.createElement("style");
    st.textContent = "@page { size: A4; margin: 8mm; }";
    document.head.appendChild(st);
    const done = () => {
      document.body.classList.remove("printing"); area.innerHTML = ""; st.remove();
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    setTimeout(() => window.print(), 60);
  }

  // --------------------------------------------------------------- preview (modal)
  let _cur = null;   // abhi dikha raha invoice ka data
  function renderPreview() {
    ensureStyle();
    const cfg = cfgOf();
    const box = document.getElementById("invPreviewBox");
    if (!box || !_cur) return;
    const ck = (id, v, lab) => `<label style="display:flex;gap:5px;align-items:center;cursor:pointer;font-size:12px;"><input type="checkbox" id="${id}" ${v ? "checked" : ""}> ${lab}</label>`;
    box.innerHTML = `
      <div class="no-print" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;margin-bottom:8px;padding:6px 8px;background:#f1f5f9;border-radius:4px;">
        ${ck("invCopies", cfg.copies, "3 Copy (Original / Duplicate / Triplicate)")}
        ${ck("invBank", cfg.bank, "Bank Details")}
        ${ck("invQr", cfg.qr, "UPI QR")}
        ${ck("invQrAmt", cfg.qrAmt, "QR me rakam")}
        <button class="btn btn-sec" style="padding:2px 9px;font-size:11.5px;" onclick="window.invEditTerms()">✎ Terms</button>
      </div>
      <div style="max-height:62vh;overflow:auto;background:#e5e7eb;padding:8px;"><div style="background:#fff;width:720px;margin:0 auto;box-shadow:0 1px 6px rgba(0,0,0,.25);padding:6px;">${invoiceHtml(_cur, cfg)}</div></div>`;
    const bind = (id, key) => { const el = document.getElementById(id); if (el) el.onchange = () => { saveCfg({ [key]: el.checked }); renderPreview(); }; };
    bind("invCopies", "copies"); bind("invBank", "bank"); bind("invQr", "qr"); bind("invQrAmt", "qrAmt");
  }

  window.invEditTerms = function () {
    const cfg = cfgOf();
    showModal("✎ Terms & Conditions", `<div class="field"><label>Har invoice ke neeche chhapne wali shartein (har line alag)</label>
      <textarea id="invTermsTa" rows="7" style="width:100%;">${h(cfg.terms)}</textarea></div>`,
      `<button class="btn btn-sec" onclick="window.invOpenCurrent()">Cancel</button><button class="btn" onclick="window.invSaveTerms()">Save</button>`);
  };
  window.invSaveTerms = function () {
    saveCfg({ terms: (document.getElementById("invTermsTa").value || "").trim() });
    window.invOpenCurrent();
  };

  window.invOpenCurrent = function () {
    if (!_cur) return;
    showModal(`🧾 ${TITLES[_cur.type] || "Invoice"} — ${_cur.no}`, `<div id="invPreviewBox"></div>`,
      `<button class="btn btn-sec" onclick="closeModal()">Close (Esc)</button><button class="btn" onclick="window.invPrintCurrent()">🖨️ Print (Ctrl+A)</button>`);
    renderPreview();
  };
  window.invPrintCurrent = function () {
    if (!_cur) return;
    closeModal();
    printHtml(invoiceHtml(_cur, cfgOf()));
  };

  // purana printTaxInvoice(vid) ab naya saaf invoice kholta hai
  window.printTaxInvoice = function (vid) {
    const v = (DB.vouchers || []).find(x => x.id === vid);
    if (!v) return;
    if (!ITEM_TYPES.includes(v.type) || !Array.isArray(v.itemLines) || !v.itemLines.length) { toast("ℹ Ye voucher item-invoice nahi hai"); return; }
    _cur = dataFromVoucher(v);
    window.invOpenCurrent();
  };

  // Alt+P: voucher screen par seedha invoice (jo screen par bhara hai wahi)
  const _smart = window.smartPrint;
  window.smartPrint = function () {
    try {
      const open = typeof kbOverlayOpen === "function" && kbOverlayOpen();
      if (open && document.getElementById("invPreviewBox")) { window.invPrintCurrent(); return; }
      if (!open && typeof CURRENT_SCREEN !== "undefined" && CURRENT_SCREEN === "voucher_entry" &&
          VCH_STATE && VCH_STATE.mode === "item" && ITEM_TYPES.includes(VCH_STATE.vchType)) {
        const d = dataFromState();
        if (!d.lines.length || !(d.total > 0)) { toast("⚠ Pehle item aur party bharein"); return; }
        _cur = d;
        window.invOpenCurrent();   // pehle preview dikhao (3 copy / bank / QR chunne ke liye), phir Print
        return;
      }
    } catch (e) { /* purana print */ }
    return _smart.apply(this, arguments);
  };

  // --------------------------------------------------------------- Day Book me "Print" button
  const _dayBook = window.renderDayBookScreen;
  if (typeof _dayBook === "function") {
    window.renderDayBookScreen = function () {
      const r = _dayBook.apply(this, arguments);
      try {
        const body = document.getElementById("screenBody");
        body.querySelectorAll("tbody tr[data-vid]").forEach(tr => {
          const v = (DB.vouchers || []).find(x => x.id === tr.dataset.vid);
          if (!v || !ITEM_TYPES.includes(v.type) || !Array.isArray(v.itemLines) || !v.itemLines.length) return;
          const act = tr.lastElementChild;
          if (!act || act.querySelector(".inv-print-btn")) return;
          const b = document.createElement("button");
          b.className = "btn btn-sec inv-print-btn";
          b.style.cssText = "padding:2px 7px;font-size:11px;margin-left:4px;";
          b.textContent = "🖨 Print";
          b.onclick = (ev) => { ev.stopPropagation(); window.printTaxInvoice(v.id); };
          act.appendChild(b);
        });
      } catch (e) { /* ignore */ }
      return r;
    };
  }

  window.__invoice = { sheetHtml, invoiceHtml, dataFromVoucher, amountWords, CSS };
})();
