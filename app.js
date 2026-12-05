(() => {
  "use strict";

  // ---------- Storage (browser only) ----------
  const ORDERS_KEY = "ds-tracker:orders";
  const SETTINGS_KEY = "ds-tracker:settings";

  // One WhatsApp message per order status, plus a payment reminder.
  // {bill} = items table with totals, {items_table} = items table without prices (both monospace in WhatsApp).
  // A line whose placeholder is empty (e.g. no delivery date, no UPI ID) is left out.
  const HEAD = (title) => `*D A W N   S O G N I*\n_${title}_\n━━━━━━━━━━━━━━━━`;
  const FOOT = "━━━━━━━━━━━━━━━━\n_Dawn Sogni · We don't blend._";
  const DEFAULT_TEMPLATES = {
    pending:
      `${HEAD("Order confirmed")}\n\nHi {name},\n\nThank you for choosing Dawn Sogni. Your order is confirmed and in our queue.\n\n*Order* · {code}\n*Date* · {date}\n*Delivery by* · {due_date}\n\n{bill}\n\nWe'll keep you posted at every step.\n\n${FOOT}`,
    production:
      `${HEAD("In production")}\n\nHi {name},\n\nYour order *{code}* is now being made. Every piece is printed and checked by hand.\n\n{items_table}\n\n*Delivery by* · {due_date}\n\nWe'll message you the moment it's ready.\n\n${FOOT}`,
    ready:
      `${HEAD("Ready")}\n\nHi {name},\n\nGood news: your order *{code}* is ready.\n\n{bill}\n\nWe'll share delivery details shortly.\n\n${FOOT}`,
    out:
      `${HEAD("Out for delivery")}\n\nHi {name},\n\nYour order *{code}* is on its way and will reach you soon.\n\n{bill}\n\n${FOOT}`,
    delivered:
      `${HEAD("Delivered")}\n\nHi {name},\n\nYour order *{code}* has been delivered. We hope you love it.\n\n{items_table}\n\nTag *@dawn.sogni* on Instagram when you wear it, we'd love to see.\n\n${FOOT}`,
    cancelled:
      `${HEAD("Order cancelled")}\n\nHi {name},\n\nYour order *{code}* has been cancelled.\n\n{items_table}\n\nIf you have any questions, just reply to this message.\n\n${FOOT}`,
    payment:
      `${HEAD("Payment reminder")}\n\nHi {name},\n\nA gentle reminder that *{balance}* is pending on your order *{code}*.\n\n{bill}\n\nUPI · *{upi}*\nPlease share a screenshot once paid. Thank you!\n\n${FOOT}`
  };

  // Defaults shipped up to 1.3.0. A saved template still equal to one of these was never edited,
  // so it is moved to the new default; edited templates are kept as they are.
  const OLD_TEMPLATES = {
    pending:
      "Hi {name}! 🖤\n\nThank you for ordering with Dawn Sogni. Your order *{code}* is confirmed.\n\nItems: {items}\nTotal: {total}\nPaid: {paid}\nBalance due: {balance}\n\nWe'll keep you posted at every step.",
    production:
      "Hi {name}! ✂️\n\nYour Dawn Sogni order *{code}* is now in production. We'll message you as soon as it's ready.",
    ready:
      "Hi {name}! ✨\n\nGood news, your Dawn Sogni order *{code}* is ready.\n\nItems: {items}\nBalance due: {balance}\n\nWe'll share delivery details shortly.",
    out:
      "Hi {name}! ✨\n\nYour Dawn Sogni order *{code}* is out for delivery and will reach you soon.\n\nItems: {items}\nTotal: {total}\nBalance due: {balance}\n\nThank you for shopping with Dawn Sogni 🖤",
    delivered:
      "Hi {name}! 🖤\n\nYour Dawn Sogni order *{code}* has been delivered. We hope you love it!\n\nTag @dawn.sogni on Instagram when you wear it, we'd love to see.",
    cancelled:
      "Hi {name},\n\nYour Dawn Sogni order *{code}* has been cancelled. If you have any questions, just reply to this message."
  };

  // "Win back": customers whose last order was a while ago
  const DEFAULT_REMIND =
    `${HEAD("New drops")}\n\nHi {name},\n\nIt's been {days} days since your last order with us, and we've added new designs since then.\n\nTake a look · {shop}\n\nReply here to order anything you like.\n\n${FOOT}`;
  const OLD_REMIND =
    "Hi {name},\n\nIt's been {days} days since your last Dawn Sogni order. We've added new designs since then.\n\nTake a look: {shop}";
  const SHOP_LINK = "https://jayseth34.github.io/DawnSogniWeb/";

  const DEFAULT_SETTINGS = {
    remindTemplate: DEFAULT_REMIND,
    remindDays: 30,
    remindSkipDays: 14,
    reminded: {},
    senderPhone: "9920279905",
    upiId: "",
    payRemindSkipDays: 3,
    codePrefix: "DS-",
    nextSeq: 1,
    templates: DEFAULT_TEMPLATES
  };

  const STATUSES = [
    { key: "pending", label: "Order placed" },
    { key: "production", label: "In production" },
    { key: "ready", label: "Ready" },
    { key: "out", label: "Out for delivery" },
    { key: "delivered", label: "Delivered" },
    { key: "cancelled", label: "Cancelled" }
  ];
  const statusLabel = (k) => (STATUSES.find((s) => s.key === k) || STATUSES[0]).label;
  // Every editable message: one per status, plus the payment reminder.
  const TEMPLATE_KINDS = [...STATUSES, { key: "payment", label: "Payment reminder" }];
  const isClosed = (o) => o.status === "delivered" || o.status === "cancelled";

  function load(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      toast("Could not save — browser storage is full or blocked");
    }
  }

  // ---------- Versions ----------
  // App version comes from the ?v= on this script's tag in index.html (kept in sync with version.json).
  const APP_VERSION = (document.currentScript && new URL(document.currentScript.src).searchParams.get("v")) || "0.0.0";
  const SEEN_VERSION_KEY = "ds-tracker:seenVersion";

  // Format of the saved orders. When it changes, bump DATA_VERSION and add a step that
  // converts version N-1 into N; old data is upgraded on load, and backups on import.
  const DATA_VERSION = 1;
  const DATA_VERSION_KEY = "ds-tracker:dataVersion";
  const MIGRATIONS = {
    // 2: (orders) => orders.map((o) => ({ ...o, courier: o.courier || "" })),
  };

  function migrate(list, fromVersion) {
    let data = list;
    for (let v = (fromVersion || 1) + 1; v <= DATA_VERSION; v++) {
      if (MIGRATIONS[v]) data = MIGRATIONS[v](data);
    }
    return data;
  }

  function migrateStoredOrders() {
    try {
      const from = parseInt(localStorage.getItem(DATA_VERSION_KEY) || "1", 10);
      if (from < DATA_VERSION) {
        const raw = localStorage.getItem(ORDERS_KEY);
        // Keep an untouched copy so a bad migration can be undone.
        if (raw) localStorage.setItem(`ds-tracker:before-data-v${DATA_VERSION}`, raw);
        localStorage.setItem(ORDERS_KEY, JSON.stringify(migrate(raw ? JSON.parse(raw) : [], from)));
      }
      localStorage.setItem(DATA_VERSION_KEY, String(DATA_VERSION));
    } catch {
      // Storage blocked or unreadable; the app falls back to an empty list.
    }
  }

  const cmpVersion = (a, b) => {
    const pa = String(a).split(".").map(Number);
    const pb = String(b).split(".").map(Number);
    for (let i = 0; i < 3; i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return Math.sign(d);
    }
    return 0;
  };

  migrateStoredOrders();
  let orders = load(ORDERS_KEY, []);
  function normalizeSettings(saved) {
    const s = { ...DEFAULT_SETTINGS, ...saved };
    s.templates = { ...DEFAULT_TEMPLATES, ...(saved && saved.templates) };
    for (const k in OLD_TEMPLATES) if (s.templates[k] === OLD_TEMPLATES[k]) s.templates[k] = DEFAULT_TEMPLATES[k];
    if (s.remindTemplate === OLD_REMIND) s.remindTemplate = DEFAULT_REMIND;
    s.reminded = { ...((saved && saved.reminded) || {}) };
    // Up to 1.1.0 there was a single "out for delivery" template.
    if (s.template) s.templates.out = s.template;
    delete s.template;
    return s;
  }

  let settings = normalizeSettings(load(SETTINGS_KEY, {}));
  save(SETTINGS_KEY, settings);
  const persistOrders = () => save(ORDERS_KEY, orders);
  const persistSettings = () => save(SETTINGS_KEY, settings);

  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const num = (v) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : 0;
  };
  const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const today = () => new Date().toISOString().slice(0, 10);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const esc = (s) =>
    String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const fmtDate = (d) => {
    if (!d) return "";
    const dt = new Date(d + "T00:00:00");
    return dt.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  };

  function subtotal(o) {
    return (o.items || []).reduce((s, i) => s + num(i.qty) * num(i.price), 0);
  }
  function total(o) {
    return Math.max(0, subtotal(o) + num(o.shipping) - num(o.discount));
  }
  function paid(o) {
    return (o.payments || []).reduce((s, p) => s + num(p.amount), 0);
  }
  function balance(o) {
    return total(o) - paid(o);
  }
  function itemsText(o) {
    return (o.items || [])
      .filter((i) => i.name)
      .map((i) => `${i.name}${i.size ? ` (${i.size})` : ""}${num(i.qty) > 1 ? ` ×${num(i.qty)}` : ""}`)
      .join(", ");
  }

  // ---------- WhatsApp bill (monospace table) ----------
  // WhatsApp shows text between ``` in a fixed-width font, so columns line up. 28 characters
  // fits on small phones without wrapping. Plain digits only inside the table: ₹ is not in
  // every phone's monospace font and would push the columns out of line.
  const TW = 28;
  const amt = (n) => Math.round(n).toLocaleString("en-IN");
  const padR = (t, w) => (t.length >= w ? t.slice(0, w) : t + " ".repeat(w - t.length));
  const padL = (t, w) => (t.length >= w ? t : " ".repeat(w - t.length) + t);
  const lr = (left, right) => padR(left, TW - right.length - 1) + " " + right;
  function wrap(text, w) {
    const out = [];
    let line = "";
    for (let word of String(text).split(/\s+/).filter(Boolean)) {
      while (word.length > w) {
        if (line) { out.push(line); line = ""; }
        out.push(word.slice(0, w));
        word = word.slice(w);
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= w) line += " " + word;
      else { out.push(line); line = word; }
    }
    if (line) out.push(line);
    return out.length ? out : [""];
  }
  const itemLabel = (i) => `${i.name || "Item"}${i.size ? ` (${i.size})` : ""}`;
  const billItems = (o) => (o.items || []).filter((i) => i.name || num(i.price));
  const mono = (lines) => "```\n" + lines.join("\n") + "\n```";

  // Items with qty and amount, then subtotal, shipping, discount, total, paid and balance.
  function billTable(o) {
    const NW = TW - 4 - 8; // item | qty (4) | amount (8)
    const rule = "-".repeat(TW);
    const lines = [padR("ITEM", NW) + padL("QTY", 4) + padL("INR", 8), rule];
    const items = billItems(o);
    if (!items.length) lines.push("No items added");
    items.forEach((i) => {
      const name = wrap(itemLabel(i), NW - 1);
      const q = Math.max(1, num(i.qty));
      lines.push(padR(name[0], NW) + padL(String(q), 4) + padL(amt(q * num(i.price)), 8));
      name.slice(1).forEach((l) => lines.push(l));
      if (q > 1) lines.push(`  @ ${amt(num(i.price))} each`);
    });
    lines.push(rule);
    const sub = subtotal(o);
    if (num(o.shipping) || num(o.discount)) {
      lines.push(lr("Subtotal", amt(sub)));
      if (num(o.shipping)) lines.push(lr("Shipping", amt(num(o.shipping))));
      if (num(o.discount)) lines.push(lr("Discount", "-" + amt(num(o.discount))));
      lines.push(rule);
    }
    lines.push(lr("TOTAL", amt(total(o))));
    const p = paid(o);
    const bal = balance(o);
    if (p > 0) lines.push(lr("Paid", amt(p)));
    if (o.status !== "cancelled") {
      lines.push("=".repeat(TW));
      lines.push(bal > 0 ? lr("BALANCE DUE", amt(bal)) : lr("BALANCE", "PAID IN FULL"));
    }
    return mono(lines);
  }

  // Items and qty only, for messages that don't talk about money.
  function itemsTable(o) {
    const NW = TW - 5;
    const lines = [padR("ITEM", NW) + padL("QTY", 5), "-".repeat(TW)];
    const items = billItems(o);
    if (!items.length) lines.push("No items added");
    items.forEach((i) => {
      const name = wrap(itemLabel(i), NW - 1);
      lines.push(padR(name[0], NW) + padL(String(Math.max(1, num(i.qty))), 5));
      name.slice(1).forEach((l) => lines.push(l));
    });
    return mono(lines);
  }

  // Fill placeholders; drop any line whose placeholder came out empty.
  function fill(template, values) {
    return template
      .split("\n")
      .filter((line) => !Object.keys(values).some((k) => values[k] === "" && line.includes(`{${k}}`)))
      .join("\n")
      .replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m))
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // Indian numbers: accept 10 digits, 0-prefixed, or +91. Returns digits for wa.me or "".
  function waNumber(phone) {
    let d = String(phone || "").replace(/\D/g, "");
    if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
    if (d.length === 10) d = "91" + d;
    return d.length >= 11 && d.length <= 15 ? d : "";
  }

  function nextCode() {
    const used = new Set(orders.map((o) => o.code.toUpperCase()));
    let seq = settings.nextSeq || 1;
    let code;
    do {
      code = `${settings.codePrefix}${String(seq).padStart(4, "0")}`;
      seq++;
    } while (used.has(code.toUpperCase()));
    return code;
  }

  let toastTimer;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
  }

  // ---------- Rendering ----------
  let currentTab = "active";
  let query = "";

  function matchesTab(o) {
    if (currentTab === "active") return !isClosed(o);
    if (currentTab === "delivered") return o.status === "delivered";
    if (currentTab === "dues") return o.status !== "cancelled" && balance(o) > 0;
    return true;
  }
  function matchesQuery(o) {
    if (!query) return true;
    const hay = [o.code, o.customer, o.phone, o.address, o.notes, itemsText(o), statusLabel(o.status)].join(" ").toLowerCase();
    return hay.includes(query);
  }

  function renderStats() {
    const live = orders.filter((o) => o.status !== "cancelled");
    const active = orders.filter((o) => !isClosed(o)).length;
    const delivered = orders.filter((o) => o.status === "delivered").length;
    const revenue = live.reduce((s, o) => s + total(o), 0);
    const collected = live.reduce((s, o) => s + paid(o), 0);
    const due = live.reduce((s, o) => s + Math.max(0, balance(o)), 0);
    const cards = [
      ["Active orders", active],
      ["Delivered", delivered],
      ["Order value", inr(revenue)],
      ["Collected", inr(collected)],
      ["Pending payments", inr(due)]
    ];
    $("#stats").innerHTML = cards
      .map(([l, v]) => `<div class="stat"><div class="statLabel">${l}</div><div class="statValue">${v}</div></div>`)
      .join("");
  }

  function renderTabs() {
    const counts = {
      active: orders.filter((o) => !isClosed(o)).length,
      delivered: orders.filter((o) => o.status === "delivered").length,
      dues: orders.filter((o) => o.status !== "cancelled" && balance(o) > 0).length,
      all: orders.length,
      remind: dueCustomers().length
    };
    $$("#tabs .tab").forEach((t) => {
      const k = t.dataset.tab;
      t.classList.toggle("active", k === currentTab);
      const base = t.textContent.replace(/\s*\d+$/, "");
      t.innerHTML = `${base}<span class="count">${counts[k]}</span>`;
    });
  }

  function orderCard(o) {
    const tot = total(o);
    const bal = balance(o);
    const pay =
      o.status === "cancelled"
        ? ""
        : bal <= 0
          ? `<span class="badge paid">Paid</span>`
          : paid(o) > 0
            ? `<span class="badge due">Part paid</span>`
            : `<span class="badge due">Unpaid</span>`;
    const late = !isClosed(o) && o.dueDate && o.dueDate < today() ? `<span class="badge late">Overdue</span>` : "";
    const canWa = !!waNumber(o.phone);
    const sent = o.notified && o.notified[o.status] ? `<span class="badge sent">✓ WhatsApp sent</span>` : "";
    const owes = o.status !== "cancelled" && bal > 0;
    const reminded = owes && o.payReminded ? `<span class="badge sent">✓ Reminded ${ago(o.payReminded)}</span>` : "";
    const meta = [
      itemsText(o) || "No items added",
      o.phone ? esc(o.phone) : "No WhatsApp number",
      `Ordered ${fmtDate(o.orderDate)}`,
      o.dueDate ? `Due ${fmtDate(o.dueDate)}` : "",
      o.deliveredAt ? `Delivered ${fmtDate(o.deliveredAt)}` : ""
    ]
      .filter(Boolean)
      .map((s, i) => (i === 0 ? esc(s) : s))
      .join(" · ");

    return `
      <article class="orderCard" data-id="${o.id}">
        <div>
          <div class="orderTop">
            <span class="code">${esc(o.code)}</span>
            <span class="customer">${esc(o.customer)}</span>
            <span class="badge s-${o.status}">${statusLabel(o.status)}</span>
            ${pay}${late}${sent}${reminded}
          </div>
          <div class="orderMeta">${meta}</div>
          ${o.notes ? `<div class="orderNotes">📝 ${esc(o.notes)}</div>` : ""}
        </div>
        <div class="money">
          <b>${inr(tot)}</b><br />
          <span class="muted">Paid ${inr(paid(o))}</span>${
            bal > 0 && o.status !== "cancelled" ? ` · <span style="color:var(--warn)">Due ${inr(bal)}</span>` : ""
          }
        </div>
        <div class="orderActions">
          <select class="input small statusSelect" data-act="status" aria-label="Change status">
            ${STATUSES.map((s) => `<option value="${s.key}" ${s.key === o.status ? "selected" : ""}>${s.label}</option>`).join("")}
          </select>
          <button class="btn small wa" data-act="wa" ${canWa ? "" : "disabled"} title="${
            canWa ? `Send the '${statusLabel(o.status)}' message on WhatsApp` : "Add a WhatsApp number to enable"
          }">WhatsApp</button>
          ${owes ? `<button class="btn small pay" data-act="pay" ${canWa ? "" : "disabled"} title="${canWa ? `Send a payment reminder for ${inr(bal)}` : "Add a WhatsApp number to enable"}">Remind ₹</button>` : ""}
          <button class="btn small" data-act="edit">Edit</button>
        </div>
      </article>`;
  }

  function renderList() {
    const list = orders
      .filter((o) => matchesTab(o) && matchesQuery(o))
      .sort((a, b) => (b.orderDate || "").localeCompare(a.orderDate || "") || b.createdAt - a.createdAt);
    const el = $("#orderList");
    if (!list.length) {
      const msg = orders.length
        ? "No orders match this view."
        : "No orders yet. Tap <b>+ New order</b> to add your first one.";
      el.innerHTML = `<div class="empty">${msg}</div>`;
      return;
    }
    el.innerHTML = list.map(orderCard).join("");
  }

  function render() {
    renderStats();
    renderTabs();
    const remind = currentTab === "remind";
    $("#remindPanel").hidden = !remind;
    $("#orderList").hidden = remind;
    $("#search").hidden = remind;
    if (remind) renderRemind(); else renderList();
    renderDuesBar();
  }

  // ---------- Payment reminders ----------
  const owing = () => orders.filter((o) => o.status !== "cancelled" && balance(o) > 0);
  // Who "Remind all" will message: has a number, and wasn't reminded in the last few days.
  function payQueue() {
    const skip = Math.max(0, num(settings.payRemindSkipDays)) * DAY;
    return owing()
      .filter((o) => waNumber(o.phone) && !(skip && o.payReminded && Date.now() - o.payReminded < skip))
      .sort((a, b) => balance(b) - balance(a));
  }
  function renderDuesBar() {
    const show = currentTab === "dues" && owing().length > 0;
    $("#duesBar").hidden = !show;
    if (!show) return;
    const list = owing();
    const q = payQueue();
    $("#duesSummary").innerHTML = `<b>${inr(list.reduce((s, o) => s + balance(o), 0))}</b> pending across ${list.length} order${list.length === 1 ? "" : "s"}`;
    $("#duesSkip").value = settings.payRemindSkipDays;
    $("#duesStart").disabled = !q.length;
    $("#duesStart").textContent = q.length ? `Send reminders (${q.length})` : "All reminded recently";
  }
  $("#duesStart").addEventListener("click", () => {
    startQueue(payQueue().map((o) => ({
      name: `${o.customer} · ${inr(balance(o))}`,
      send: () => { openWa(o, buildMessage(o, "payment")); markSent(o, "payment"); }
    })));
  });
  $("#duesSkip").addEventListener("change", (e) => { settings.payRemindSkipDays = Math.max(0, Math.round(num(e.target.value))); persistSettings(); renderDuesBar(); });

  // ---------- Win back: customers whose last order was N+ days ago ----------
  const DAY = 86400000;
  const custKey = (o) => waNumber(o.phone) || (o.customer || "").trim().toLowerCase();
  const orderTime = (o) => (o.orderDate ? new Date(o.orderDate + "T00:00:00").getTime() : o.createdAt || 0);
  function customers() {
    const map = new Map();
    orders.filter((o) => o.status !== "cancelled" && (o.customer || o.phone)).forEach((o) => {
      const k = custKey(o); if (!k) return;
      const c = map.get(k) || { key: k, name: o.customer, phone: o.phone, wa: waNumber(o.phone), count: 0, spent: 0, last: null, open: false };
      c.count++; c.spent += total(o); if (!isClosed(o)) c.open = true;
      if (!c.last || orderTime(o) > orderTime(c.last)) { c.last = o; c.name = o.customer || c.name; c.phone = o.phone || c.phone; c.wa = waNumber(c.phone) || c.wa; }
      map.set(k, c);
    });
    const now = Date.now();
    return [...map.values()].map((c) => ({ ...c, days: Math.floor((now - orderTime(c.last)) / DAY), sentAt: settings.reminded[c.key] || 0 }));
  }
  function dueCustomers() {
    const minDays = Math.max(1, num(settings.remindDays) || 30), skip = settings.remindSkipDays > 0 ? settings.remindSkipDays * DAY : 0;
    return customers()
      .filter((c) => c.days >= minDays && !c.open && !(skip && c.sentAt && Date.now() - c.sentAt < skip))
      .sort((a, b) => b.days - a.days);
  }
  function remindMessage(c) {
    return (settings.remindTemplate || DEFAULT_REMIND)
      .replaceAll("{name}", (c.name || "").split(" ")[0] || c.name || "there")
      .replaceAll("{days}", String(c.days))
      .replaceAll("{last_items}", itemsText(c.last) || "your last order")
      .replaceAll("{last_date}", fmtDate(c.last.orderDate) || "")
      .replaceAll("{orders}", String(c.count))
      .replaceAll("{shop}", SHOP_LINK);
  }
  const ago = (t) => { const d = Math.floor((Date.now() - t) / DAY); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
  let picked = null; // keys ticked for sending; null = everyone who is due
  function renderRemind() {
    const due = dueCustomers();
    if (!picked) picked = new Set(due.filter((c) => c.wa).map((c) => c.key));
    $("#remDays").value = settings.remindDays; $("#remSkipDays").value = settings.remindSkipDays;
    $$("#remChips button").forEach((b) => b.classList.toggle("active", +b.dataset.d === +settings.remindDays));
    if (document.activeElement !== $("#remText")) $("#remText").value = settings.remindTemplate;
    const sel = due.filter((c) => c.wa && picked.has(c.key));
    $("#remCount").textContent = due.length ? `${due.length} customer${due.length === 1 ? "" : "s"} · ${sel.length} selected` : "";
    $("#remStart").disabled = !sel.length;
    $("#remStart").textContent = sel.length ? `Send to ${sel.length} customer${sel.length === 1 ? "" : "s"}` : "Send";
    $("#remList").innerHTML = due.length
      ? due.map((c) => `
        <div class="remRow${c.wa ? "" : " noNumber"}" data-key="${esc(c.key)}">
          <label class="remPick"><input type="checkbox" ${c.wa && picked.has(c.key) ? "checked" : ""} ${c.wa ? "" : "disabled"} aria-label="Include ${esc(c.name)}"></label>
          <div class="remInfo">
            <div class="remName">${esc(c.name || c.phone)} <span class="remDays">${c.days} days</span></div>
            <div class="remMeta">Last order ${esc(fmtDate(c.last.orderDate))}${itemsText(c.last) ? ` · ${esc(itemsText(c.last))}` : ""}</div>
            <div class="remMeta">${c.count} order${c.count === 1 ? "" : "s"} · ${inr(c.spent)}${c.sentAt ? ` · <span class="sentBadge">✓ Messaged ${ago(c.sentAt)}</span>` : ""}${c.wa ? "" : " · no WhatsApp number"}</div>
          </div>
          <button type="button" class="btn small wa" data-act="send" ${c.wa ? "" : "disabled"}>Send</button>
        </div>`).join("")
      : `<div class="empty">${orders.length ? `No one to message: every customer ordered within the last ${settings.remindDays} days${settings.remindSkipDays ? `, or was messaged in the last ${settings.remindSkipDays} days` : ""}.` : "No orders yet."}</div>`;
  }
  // one tap per customer: WhatsApp opens with their message, then the bar offers the next one
  // Shared by Win back and payment reminders. Each entry: { name, send }.
  let queue = [], qi = 0;
  function sendTo(c) {
    window.open(`https://wa.me/${c.wa}?text=${encodeURIComponent(remindMessage(c))}`, "_blank", "noopener");
    settings.reminded[c.key] = Date.now(); persistSettings();
  }
  function showBar() {
    const bar = $("#sendBar");
    if (qi >= queue.length) { bar.hidden = true; if (qi) toast(`Done: ${qi} message${qi === 1 ? "" : "s"} sent`); queue = []; picked = null; render(); return; }
    bar.hidden = false;
    $("#sendProgress").textContent = `Sent ${qi} of ${queue.length}`;
    $("#sendNextName").textContent = queue[qi].name;
  }
  function startQueue(list) {
    queue = list; qi = 0;
    if (!queue.length) return;
    queue[qi++].send(); showBar();
  }
  $("#remStart").addEventListener("click", () => {
    startQueue(dueCustomers().filter((c) => c.wa && picked.has(c.key)).map((c) => ({ name: c.name || c.phone, send: () => sendTo(c) })));
  });
  $("#sendNext").addEventListener("click", () => { if (qi < queue.length) { queue[qi++].send(); showBar(); } });
  $("#sendStop").addEventListener("click", () => { queue = queue.slice(0, qi); showBar(); });
  $("#remList").addEventListener("change", (e) => {
    const row = e.target.closest(".remRow"); if (!row || e.target.type !== "checkbox") return;
    if (e.target.checked) picked.add(row.dataset.key); else picked.delete(row.dataset.key); renderRemind();
  });
  $("#remList").addEventListener("click", (e) => {
    const b = e.target.closest('[data-act="send"]'); if (!b) return;
    const c = dueCustomers().find((x) => x.key === b.closest(".remRow").dataset.key); if (!c) return;
    sendTo(c); toast(`WhatsApp opened for ${c.name || c.phone}`); picked && picked.delete(c.key); render();
  });
  $("#remAll").addEventListener("click", () => {
    const due = dueCustomers().filter((c) => c.wa);
    picked = due.every((c) => picked.has(c.key)) ? new Set() : new Set(due.map((c) => c.key)); renderRemind();
  });
  const setDays = (v) => { settings.remindDays = Math.max(1, Math.round(num(v)) || 30); persistSettings(); picked = null; renderRemind(); renderTabs(); };
  $("#remDays").addEventListener("change", (e) => setDays(e.target.value));
  $("#remChips").addEventListener("click", (e) => { const b = e.target.closest("[data-d]"); if (b) setDays(b.dataset.d); });
  $("#remSkipDays").addEventListener("change", (e) => { settings.remindSkipDays = Math.max(0, Math.round(num(e.target.value))); persistSettings(); picked = null; renderRemind(); renderTabs(); });
  $("#remText").addEventListener("input", (e) => { settings.remindTemplate = e.target.value; persistSettings(); });
  $("#remReset").addEventListener("click", () => { settings.remindTemplate = DEFAULT_REMIND; persistSettings(); $("#remText").value = DEFAULT_REMIND; });

  // ---------- Order dialog ----------
  const dialog = $("#orderDialog");
  const form = $("#orderForm");
  let editingId = null;

  form.status.innerHTML = STATUSES.map((s) => `<option value="${s.key}">${s.label}</option>`).join("");

  function addRow(wrap, tplId, data = {}) {
    const node = $(tplId).content.firstElementChild.cloneNode(true);
    $$("[data-k]", node).forEach((inp) => {
      if (data[inp.dataset.k] !== undefined) inp.value = data[inp.dataset.k];
    });
    wrap.appendChild(node);
    return node;
  }
  function readRows(wrap) {
    return $$(".lineRow", wrap).map((row) => {
      const obj = {};
      $$("[data-k]", row).forEach((inp) => (obj[inp.dataset.k] = inp.value.trim()));
      return obj;
    });
  }

  function readForm() {
    const items = readRows($("#itemsWrap"))
      .filter((i) => i.name || num(i.price))
      .map((i) => ({ name: i.name, size: i.size, qty: Math.max(1, num(i.qty) || 1), price: num(i.price) }));
    const payments = readRows($("#paymentsWrap"))
      .filter((p) => num(p.amount))
      .map((p) => ({ date: p.date || today(), amount: num(p.amount), mode: p.mode, ref: p.ref }));
    return {
      code: form.code.value.trim(),
      orderDate: form.orderDate.value,
      customer: form.customer.value.trim(),
      phone: form.phone.value.trim(),
      address: form.address.value.trim(),
      items,
      shipping: num(form.shipping.value),
      discount: num(form.discount.value),
      payments,
      status: form.status.value,
      dueDate: form.dueDate.value,
      notes: form.notes.value.trim()
    };
  }

  function updateTotals() {
    const o = readForm();
    $("#formTotal").textContent = inr(total(o));
    const bal = balance(o);
    $("#formBalance").innerHTML =
      `Paid <b>${inr(paid(o))}</b> · ` +
      (bal > 0 ? `<span style="color:var(--warn)">Balance due <b>${inr(bal)}</b></span>` : `<span style="color:var(--ok)">Fully paid</span>`);
  }

  function openOrder(o) {
    editingId = o ? o.id : null;
    form.reset();
    $("#itemsWrap").innerHTML = "";
    $("#paymentsWrap").innerHTML = "";
    $("#dialogEyebrow").textContent = o ? o.code : "New order";
    $("#dialogTitle").textContent = o ? "Edit order" : "Create order";
    $("#deleteOrderBtn").style.visibility = o ? "visible" : "hidden";

    const d = o || { code: nextCode(), orderDate: today(), status: "pending", shipping: 0, discount: 0, items: [{}], payments: [] };
    form.code.value = d.code;
    form.orderDate.value = d.orderDate || today();
    form.customer.value = d.customer || "";
    form.phone.value = d.phone || "";
    form.address.value = d.address || "";
    form.shipping.value = d.shipping || 0;
    form.discount.value = d.discount || 0;
    form.status.value = d.status || "pending";
    form.dueDate.value = d.dueDate || "";
    form.notes.value = d.notes || "";
    (d.items && d.items.length ? d.items : [{}]).forEach((i) => addRow($("#itemsWrap"), "#itemRowTpl", i));
    (d.payments || []).forEach((p) => addRow($("#paymentsWrap"), "#paymentRowTpl", p));
    updateTotals();
    dialog.showModal();
    if (!o) form.customer.focus();
  }

  form.addEventListener("input", updateTotals);
  $("#addItemBtn").addEventListener("click", () => addRow($("#itemsWrap"), "#itemRowTpl").querySelector("input").focus());
  $("#addPaymentBtn").addEventListener("click", () => {
    const o = readForm();
    const row = addRow($("#paymentsWrap"), "#paymentRowTpl", { date: today(), amount: Math.max(0, balance(o)) || "" });
    row.querySelector('[data-k="amount"]').focus();
    updateTotals();
  });
  dialog.addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove]");
    if (rm) {
      rm.closest(".lineRow").remove();
      updateTotals();
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const data = readForm();
    if (!data.code || !data.customer) return;
    const clash = orders.find((o) => o.code.toUpperCase() === data.code.toUpperCase() && o.id !== editingId);
    if (clash) {
      toast(`Code ${data.code} is already used by ${clash.customer}`);
      form.code.focus();
      return;
    }
    let saved;
    let statusChanged;
    if (editingId) {
      saved = orders.find((x) => x.id === editingId);
      statusChanged = data.status !== saved.status;
      if (data.status === "delivered" && saved.status !== "delivered") data.deliveredAt = today();
      if (data.status !== "delivered") data.deliveredAt = "";
      Object.assign(saved, data, { updatedAt: Date.now() });
      toast("Order updated");
    } else {
      saved = { id: uid(), createdAt: Date.now(), updatedAt: Date.now(), ...data };
      statusChanged = true;
      if (saved.status === "delivered") saved.deliveredAt = today();
      orders.push(saved);
      // Advance the counter past auto-generated codes.
      const m = data.code.match(/(\d+)$/);
      if (data.code.startsWith(settings.codePrefix) && m) settings.nextSeq = Math.max(settings.nextSeq, parseInt(m[1], 10) + 1);
      persistSettings();
      toast(`Order ${saved.code} created`);
    }
    persistOrders();
    dialog.close();
    render();
    if (statusChanged && waNumber(saved.phone)) openNotify(saved);
  });

  $("#deleteOrderBtn").addEventListener("click", () => {
    const o = orders.find((x) => x.id === editingId);
    if (!o || !confirm(`Delete order ${o.code} for ${o.customer}? This cannot be undone.`)) return;
    orders = orders.filter((x) => x.id !== editingId);
    persistOrders();
    dialog.close();
    render();
    toast("Order deleted");
  });

  $$("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));

  // ---------- WhatsApp ----------
  function buildMessage(o, kind = o.status) {
    const bal = balance(o);
    return fill(settings.templates[kind] || DEFAULT_TEMPLATES[kind] || "", {
      name: o.customer.split(" ")[0] || o.customer,
      code: o.code,
      date: fmtDate(o.orderDate),
      due_date: o.dueDate ? fmtDate(o.dueDate) : "",
      items: itemsText(o) || "-",
      items_table: itemsTable(o),
      bill: billTable(o),
      total: inr(total(o)),
      paid: inr(paid(o)),
      balance: bal > 0 ? inr(bal) : "₹0 (fully paid)",
      status: statusLabel(o.status),
      upi: (settings.upiId || "").trim()
    });
  }

  // Shows the message roughly as WhatsApp will: *bold*, _italic_, ```monospace```.
  function waPreview(text) {
    return text
      .split(/```/)
      .map((part, i) => {
        if (i % 2) return `<pre class="waMono">${esc(part.replace(/^\n|\n$/g, ""))}</pre>`;
        return esc(part)
          .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,!?)]|$)/gm, "$1<b>$2</b>")
          .replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?)]|$)/gm, "$1<i>$2</i>")
          .replace(/^\n+|\n+$/g, "");
      })
      .join("");
  }

  // Preview the message for the order's current status; it can be tweaked before sending.
  const notifyDialog = $("#notifyDialog");
  let notifyOrder = null;
  let notifyKind = null;

  function openNotify(o, kind = o.status) {
    notifyOrder = o;
    notifyKind = kind;
    $("#notifyEyebrow").textContent = kind === "payment" ? "Payment reminder" : "WhatsApp update";
    $("#notifyTitle").textContent = kind === "payment" ? `Remind about ${inr(balance(o))} due?` : `Send "${statusLabel(o.status)}" message?`;
    $("#notifyTo").textContent = `To ${o.customer} · ${o.phone}`;
    $("#notifyText").value = buildMessage(o, kind);
    $("#notifyPreview").innerHTML = waPreview($("#notifyText").value);
    notifyDialog.showModal();
  }
  $("#notifyText").addEventListener("input", (e) => ($("#notifyPreview").innerHTML = waPreview(e.target.value)));

  const openWa = (o, text) => window.open(`https://wa.me/${waNumber(o.phone)}?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  function markSent(o, kind) {
    if (kind === "payment") o.payReminded = Date.now();
    else o.notified = { ...o.notified, [kind]: Date.now() };
    persistOrders();
  }

  $("#notifySendBtn").addEventListener("click", () => {
    const o = notifyOrder;
    if (!o || !waNumber(o.phone)) return notifyDialog.close();
    openWa(o, $("#notifyText").value);
    markSent(o, notifyKind);
    notifyDialog.close();
    render();
  });

  function setStatus(o, status) {
    if (o.status === status) return;
    o.status = status;
    o.deliveredAt = status === "delivered" ? today() : "";
    o.updatedAt = Date.now();
    persistOrders();
    render();
    toast(`${o.code}: ${statusLabel(status)}${status === "delivered" && balance(o) > 0 ? ` · ${inr(balance(o))} still due` : ""}`);
    if (waNumber(o.phone)) openNotify(o);
  }

  // ---------- List interactions ----------
  $("#orderList").addEventListener("click", (e) => {
    const card = e.target.closest(".orderCard");
    if (!card) return;
    const o = orders.find((x) => x.id === card.dataset.id);
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (act === "wa") return openNotify(o);
    if (act === "pay") return openNotify(o, "payment");
    if (act === "status") return;
    if (e.target.closest("button")?.disabled) return;
    openOrder(o);
  });
  $("#orderList").addEventListener("change", (e) => {
    if (e.target.dataset.act !== "status") return;
    const o = orders.find((x) => x.id === e.target.closest(".orderCard").dataset.id);
    setStatus(o, e.target.value);
  });

  $("#tabs").addEventListener("click", (e) => {
    const t = e.target.closest(".tab");
    if (!t) return;
    currentTab = t.dataset.tab;
    render();
  });
  $("#search").addEventListener("input", (e) => {
    query = e.target.value.trim().toLowerCase();
    renderList();
  });
  $("#newOrderBtn").addEventListener("click", () => openOrder(null));

  // ---------- Settings & backup ----------
  const settingsDialog = $("#settingsDialog");
  const sForm = $("#settingsForm");
  $("#settingsBtn").addEventListener("click", () => {
    sForm.senderPhone.value = settings.senderPhone;
    sForm.codePrefix.value = settings.codePrefix;
    sForm.upiId.value = settings.upiId || "";
    draftTemplates = { ...settings.templates };
    sForm.templateStatus.value = "out";
    sForm.template.value = draftTemplates.out;
    $("#appVersion").textContent = `Version ${APP_VERSION}`;
    settingsDialog.showModal();
  });

  // One textarea edits whichever status is picked; edits are kept until Save.
  let draftTemplates = {};
  sForm.templateStatus.innerHTML = TEMPLATE_KINDS.map((s) => `<option value="${s.key}">${s.label}</option>`).join("");
  sForm.templateStatus.addEventListener("change", () => {
    sForm.template.value = draftTemplates[sForm.templateStatus.value];
  });
  sForm.template.addEventListener("input", () => {
    draftTemplates[sForm.templateStatus.value] = sForm.template.value;
  });
  $("#resetTemplateBtn").addEventListener("click", () => {
    const k = sForm.templateStatus.value;
    draftTemplates[k] = sForm.template.value = DEFAULT_TEMPLATES[k];
  });

  sForm.addEventListener("submit", (e) => {
    e.preventDefault();
    settings.senderPhone = sForm.senderPhone.value.trim();
    settings.codePrefix = sForm.codePrefix.value.trim() || DEFAULT_SETTINGS.codePrefix;
    settings.upiId = sForm.upiId.value.trim();
    for (const s of TEMPLATE_KINDS) settings.templates[s.key] = (draftTemplates[s.key] || "").trim() || DEFAULT_TEMPLATES[s.key];
    persistSettings();
    settingsDialog.close();
    toast("Settings saved");
  });

  function download(name, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function exportBackup() {
    const payload = {
      app: "dawnsogni-order-tracker",
      version: 1,
      appVersion: APP_VERSION,
      dataVersion: DATA_VERSION,
      exportedAt: new Date().toISOString(),
      settings,
      orders
    };
    download(`dawnsogni-orders-${today()}.json`, JSON.stringify(payload, null, 2), "application/json");
  }
  $("#exportJsonBtn").addEventListener("click", exportBackup);

  $("#exportCsvBtn").addEventListener("click", () => {
    const cols = ["Code", "Order date", "Customer", "Phone", "Address", "Items", "Status", "Due date", "Delivered on", "Total", "Paid", "Balance", "Notes"];
    const cell = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = orders.map((o) =>
      [o.code, o.orderDate, o.customer, o.phone, o.address, itemsText(o), statusLabel(o.status), o.dueDate, o.deliveredAt, total(o), paid(o), balance(o), o.notes]
        .map(cell)
        .join(",")
    );
    download(`dawnsogni-orders-${today()}.csv`, "﻿" + [cols.map(cell).join(","), ...rows].join("\r\n"), "text/csv");
  });

  $("#importInput").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data) && !Array.isArray(data.orders)) throw new Error("bad file");
      if (data.dataVersion > DATA_VERSION) return toast("This backup is from a newer version — reload the page first");
      const incoming = migrate(Array.isArray(data) ? data : data.orders, data.dataVersion || 1);
      const replace = confirm(
        `Import ${incoming.length} orders.\n\nOK = replace all current orders (${orders.length})\nCancel = merge (orders with the same code are updated)`
      );
      if (replace) {
        orders = incoming;
      } else {
        const byCode = new Map(orders.map((o) => [o.code.toUpperCase(), o]));
        incoming.forEach((o) => byCode.set(String(o.code).toUpperCase(), o));
        orders = [...byCode.values()];
      }
      orders.forEach((o) => (o.id ||= uid()));
      if (data.settings) settings = normalizeSettings({ ...settings, ...data.settings });
      persistOrders();
      persistSettings();
      settingsDialog.close();
      render();
      toast(`Imported ${incoming.length} orders`);
    } catch {
      toast("That file isn't a valid Dawn Sogni backup");
    }
  });

  // ---------- New version notice ----------
  const updateDialog = $("#updateDialog");
  let pendingVersion = null;
  let dismissedVersion = null;

  async function fetchLatest() {
    try {
      const res = await fetch(`version.json?t=${Date.now()}`, { cache: "no-store" });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  function showUpdate(mode, version, notes) {
    const n = orders.length;
    const ordersText = `${n} order${n === 1 ? "" : "s"}`;
    pendingVersion = mode === "available" ? version : null;
    $("#updateEyebrow").textContent = mode === "available" ? "Update available" : "Updated";
    $("#updateTitle").textContent = mode === "available" ? `Version ${version} is ready` : `Now on version ${version}`;
    $("#updateText").textContent =
      mode === "available"
        ? `Download a backup of your ${ordersText} first, then update. Your orders stay saved in this browser either way.`
        : `The tracker was just updated. Download a fresh backup of your ${ordersText} to keep a safe copy.`;
    $("#updateNotes").innerHTML = (notes || []).map((t) => `<li>${esc(t)}</li>`).join("");
    const backupBtn = $("#updateBackupBtn");
    backupBtn.textContent = `Download backup (${ordersText})`;
    backupBtn.classList.remove("done");
    $("#updateNowBtn").hidden = mode !== "available";
    $("#updateLaterBtn").textContent = mode === "available" ? "Later" : "Continue";
    if (!updateDialog.open) updateDialog.showModal();
  }

  $("#updateBackupBtn").addEventListener("click", (e) => {
    exportBackup();
    e.currentTarget.textContent = "✓ Backup downloaded";
    e.currentTarget.classList.add("done");
  });
  $("#updateLaterBtn").addEventListener("click", () => {
    if (pendingVersion) dismissedVersion = pendingVersion;
    updateDialog.close();
  });
  $("#updateNowBtn").addEventListener("click", () => {
    // Already backed up here, so skip the "updated" notice after the reload.
    try {
      localStorage.setItem(SEEN_VERSION_KEY, pendingVersion);
    } catch {}
    location.replace(`${location.pathname}?v=${encodeURIComponent(pendingVersion)}`);
  });
  // Escape would close it without recording "Later"; treat it the same.
  updateDialog.addEventListener("cancel", () => {
    if (pendingVersion) dismissedVersion = pendingVersion;
  });

  // A newer version was published while this page is open (or cached).
  async function checkForUpdate() {
    if (document.querySelector("dialog[open]")) return; // never interrupt an edit
    const latest = await fetchLatest();
    if (!latest || cmpVersion(latest.version, APP_VERSION) <= 0 || latest.version === dismissedVersion) return;
    if (!orders.length) {
      // Nothing to back up: reload straight away, but only once per version in case the old page is still cached.
      try {
        if (sessionStorage.getItem("ds-tracker:reloadedFor") === latest.version) return;
        sessionStorage.setItem("ds-tracker:reloadedFor", latest.version);
      } catch {
        return;
      }
      return location.replace(`${location.pathname}?v=${encodeURIComponent(latest.version)}`);
    }
    showUpdate("available", latest.version, latest.notes);
  }

  // This page load is the first since an update.
  async function checkJustUpdated() {
    let seen = null;
    try {
      seen = localStorage.getItem(SEEN_VERSION_KEY);
      if (!seen || cmpVersion(APP_VERSION, seen) > 0) localStorage.setItem(SEEN_VERSION_KEY, APP_VERSION);
    } catch {
      return;
    }
    // Before 1.1.0 nothing recorded the version, so existing orders with no record mean an update.
    const updated = seen ? cmpVersion(APP_VERSION, seen) > 0 : orders.length > 0;
    if (!updated || !orders.length) return;
    const latest = await fetchLatest();
    showUpdate("updated", APP_VERSION, latest && latest.version === APP_VERSION ? latest.notes : []);
  }

  if (location.search) history.replaceState(null, "", location.pathname);
  render();
  checkJustUpdated().then(checkForUpdate);
  setInterval(checkForUpdate, 5 * 60 * 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") checkForUpdate();
  });
})();
