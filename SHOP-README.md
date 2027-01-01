# Sheet music shop

Static shop for PDF downloads of Samuel Metzger’s hymn arrangements and transcriptions. GitHub Pages stays static. PayPal hosts the payment links. There is no backend, no site cart, and PDF files are never stored in this repository or offered as download links on the site.

This file is excluded from the GitHub Pages publish (`_config.yml`). It contains setup notes only: no PayPal secrets, Dropbox paths, or PDF files.

## How payment works

Each title has one PayPal-hosted payment link. On PayPal’s page the buyer chooses the version, such as “Organ (organ score)” or “Strings and organ (full score).” PayPal enforces the price for that variant.

The prices shown on shop.html are for display only. PayPal is authoritative.

Carnival of the Animals is one PDF sold only as the complete 14-movement set. Never add individual Carnival movements.

## Launch checklist

1. In PayPal, create one payment link per title. Add each version as a priced variant on that link.
2. Set the PayPal return URL to `https://www.metzgermusic.com/shop/thanks.html` if you want buyers to land on the thank-you page. That page only thanks the buyer and explains email delivery. It does not verify payment.
3. Open `shop/catalog.json`. Paste each link into that title’s `paymentUrl`. Every URL must start with `https://www.paypal.com/`.
4. Leave `shopEnabled` as `false` until every title has a valid PayPal URL.
5. When all 16 links are in place, set `"shopEnabled": true`.
6. The Shop link stays hidden, and shop.html shows “coming soon,” while `shopEnabled` is false or any title lacks a valid PayPal URL.

## Catalog

The catalog lives in `shop/catalog.json`. Each item has:

- `id`, `title`, `credits`, `description`
- `paymentUrl`: `null` until the PayPal link is ready, then the `https://www.paypal.com/...` URL
- `versions`: each with `id`, `label`, and display `price` in USD
- optional `group` (`Hymns` or `Transcriptions`)
- optional `youtube`, `copyright`

Each edition has its own price in `shop/catalog.json`. Do not assume a flat organ or ensemble price.

TODO: Samuel still needs to say whether each ensemble edition includes parts, the full score only, or both. Praise to the Lord’s ensemble label is “Strings, organ and choir (2024)” and does not say “full score.” Do not change those descriptions until he decides.

Only clearly public-domain tunes and texts arranged by Samuel belong in the catalog. Do not add MorningStar-published works, In Christ Alone, How Great Thou Art, copyrighted works, or anything that is not Samuel’s own arrangement. If a title’s copyright is uncertain in any country, leave it out.

Do not add PDF files, file paths, or download URLs to the catalog or the site.

## Manual delivery

After payment, check the PayPal account itself — not only a notification email — and confirm:

- the payment is in Samuel’s account
- the payment is completed
- the currency is USD
- the title, version, and amount match the PayPal payment link
- the buyer email to use for delivery

Then email the PDF, usually within 24–48 hours. Record the PayPal transaction ID so the same sale is not sent twice. Treat notification emails as alerts only.
