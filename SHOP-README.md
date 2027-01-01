# Sheet music shop

Static shop for PDF downloads of Samuel Metzger’s hymn arrangements and transcriptions. GitHub Pages stays static. PayPal hosts the payment links. There is no backend, no site cart, and PDF files are never stored in this repository or offered as download links on the site.

This file is excluded from the GitHub Pages publish (`_config.yml`). It contains setup notes only: no PayPal secrets, Dropbox paths, or PDF files.

## How payment works

Each title has one PayPal-hosted payment link. For a title with more than one edition, add one PayPal variant named Version and give each edition its own USD price. PayPal enforces that price. A title with one edition can use a fixed-price link.

The prices shown on shop.html are for display only. PayPal is authoritative.

Carnival of the Animals is one PDF sold only as the complete 14-movement set. Never add individual Carnival movements.

Payment links must be unique. Use `https://www.paypal.com/ncp/payment/<id>`, or a hosted-button link of the form `https://www.paypal.com/cgi-bin/webscr?cmd=_s-xclick&hosted_button_id=<id>`.

## Launch checklist

1. In PayPal, create one payment link per title. For titles with more than one edition, add one Version variant and price each option separately. Disable customer-entered amounts. Limit quantity to one where appropriate. Turn off shipping address collection and shipping charges for digital delivery. Configure taxes and fees deliberately.
2. Set the PayPal return URL to `https://www.metzgermusic.com/shop/thanks.html` if you want buyers to land on the thank-you page. That page does not verify payment. The PayPal receipt is the payment confirmation.
3. Open `shop/catalog.json`. Paste each link into that title’s `paymentUrl`. Do not reuse a link across titles.
4. Compare every displayed edition label and USD price in `shop/catalog.json` with the matching PayPal variant. They must match.
5. Leave `shopEnabled` as `false` until every title has a valid unique PayPal URL and the prices have been checked.
6. Make one real test purchase, confirm the merchant transaction and delivery email, then set `"shopEnabled": true`.
7. The Shop link stays hidden, and shop.html shows “coming soon,” while `shopEnabled` is false or any title lacks a valid unique PayPal URL.
8. Turning `shopEnabled` off, or removing a link from the website, does **not** deactivate the PayPal payment link. Anyone who already has the URL can still pay. Deactivate or delete the link in PayPal as well.

## Withdrawing a title

Remove the title from the shop catalog and deactivate or delete its payment link in PayPal. Changing only the website leaves the PayPal checkout available.

## Catalog

The catalog lives in `shop/catalog.json`. Each item has:

- `id`, `title`, `credits`, `description`
- `paymentUrl`: `null` until the PayPal link is ready, then a unique PayPal payment URL
- `versions`: each with `id`, `label`, and display `price` in USD
- optional `group` (`Hymns` or `Transcriptions`)
- optional `copyright`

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
