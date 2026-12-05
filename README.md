# Dawn Sogni — Order Tracker

A small order tracker in the Dawn Sogni black-and-white style. It runs entirely in the browser: no backend, no login. Orders are saved in this browser's `localStorage`.

**Live:** https://jayseth34.github.io/Dawnsogni-Order-Tracker/

## Features

- Active / Delivered / Payment due / All views, plus search
- Auto-generated order codes (`DS-0001`, `DS-0002`, …), editable
- Line items with size, qty and price; shipping and discount; auto total
- Multiple payments per order (UPI, cash, bank, card) with paid / balance tracking
- Status flow: Order placed → In production → Ready → Out for delivery → Delivered (or Cancelled)
- Notes on every order
- **WhatsApp updates that match the status**: a separate message for Order placed, In production, Ready, Out for delivery, Delivered and Cancelled. Creating an order or changing its status asks whether to WhatsApp the customer, with the message ready to check or edit. The WhatsApp button on each card resends the current status message, and a "✓ WhatsApp sent" badge shows when it went out. The button is disabled when the order has no number.
- **Premium WhatsApp messages**: branded header and footer, with the items in a fixed-width table (item, qty, amount) followed by subtotal, shipping, discount, total, paid and balance due. Placeholders `{bill}` (items + totals) and `{items_table}` (items + qty) can be used in any template; a line whose placeholder is empty (no delivery date, no UPI ID) is dropped. The send dialog shows a WhatsApp-style preview, with **Edit message** to change it first.
- **Payment reminders**: a **Remind ₹** button on every order with a balance due, and on the Payment due tab a **Send reminders** bar that goes through everyone who owes, one tap each, skipping anyone reminded in the last 3 days (adjustable). A "✓ Reminded" badge shows when the last one went out. Add your UPI ID in Settings to include it in the reminder; the reminder text is editable in Settings like the status messages.
- **Win back**: lists customers whose last order was more than 30 / 60 / 90 / 180 (or any) days ago, and WhatsApps them one after another with a personal message ({name}, {days}, {last_items}, {last_date}, {orders}, {shop}). Customers with an order in progress are left out; anyone messaged in the last 14 days (adjustable) is skipped. WhatsApp only allows sending from a normal number one chat at a time, so it's one tap per customer, using the "Next" bar.
- Change status straight from the order card
- Dashboard totals: active, delivered, order value, collected, pending payments
- Backup: export / import JSON, export CSV for Excel

## WhatsApp sending

The button uses a `wa.me` link, so WhatsApp sends from **whichever account is logged in on the device** you click it from. Open the tracker on the phone (or WhatsApp Web) signed in as the business number 9920279905. The message for each status can be edited in Settings.

Fully automatic sending (no tap needed) would require the WhatsApp Business Cloud API and a server, which this browser-only app deliberately avoids.

## Data

Everything lives in the browser you use. Clearing site data, or switching browser/device, means starting empty, so use **Settings → Export backup** regularly and **Import backup** on a new device.

## Updates and safety

When a new version is published, the app shows a popup with a one-tap **Download backup** button:

- If the page is open when you push, it notices within 5 minutes (or as soon as you come back to the tab) and offers **Download backup → Update now**.
- The first time the updated version opens, it shows what's new and offers a backup again.

Saved orders carry a data-format version (`DATA_VERSION` in `app.js`). If the order format ever changes, add a step to `MIGRATIONS`; old data is upgraded on load (an untouched copy is kept in the browser first) and old backups are upgraded on import.

### Releasing an update

1. Make your changes.
2. Bump the version in **three** places to the same number (e.g. `1.2.0`):
   - `version.json` → `"version"` (and update `"notes"`, shown in the popup)
   - `index.html` → `styles.css?v=…`
   - `index.html` → `app.js?v=…`
3. Commit and push to `main`. GitHub Pages redeploys in about a minute.

## Run locally

Open `index.html`, or serve the folder:

```bash
python -m http.server 5174
```
