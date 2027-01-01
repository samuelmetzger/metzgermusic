# Sheet music shop

Static shop for PDF sheet music by Samuel Metzger. GitHub Pages stays static. PayPal hosts the payment links. There is no backend, no site cart, and PDF files are never stored in this repository or offered as download links on the site.

This file is excluded from the GitHub Pages publish (`_config.yml`). It contains setup notes only: no PayPal secrets, Dropbox paths, or PDF files.

## How payment works

Each title has one PayPal-hosted payment link. For a title with more than one edition, add one PayPal variant named Version and give each edition its own USD price. PayPal enforces that price. A title with one edition can use a fixed-price link.

The prices shown on shop.html are for display only. PayPal is authoritative.

Carnival of the Animals is one PDF sold only as the complete 14-movement set. It is Transcriptions for the Symphonic Organ, Vol. 2. Never add individual Carnival movements.

Payment links must be unique. Use `https://www.paypal.com/ncp/payment/<id>`, or a hosted-button link of the form `https://www.paypal.com/cgi-bin/webscr?cmd=_s-xclick&hosted_button_id=<id>`. Do not use an older `cmd=_xclick` link: that format can carry the price in the URL.

Creating payment links requires a PayPal business account. The merchant cannot complete a test purchase as the buyer, even with a card saved on that account.

## Launch checklist

Do not set `shopEnabled` to `true` until every step below is done.

1. Decide what each ensemble edition includes, correct any labels that disagree with the scores, and decide the printing limit and refund policy. Those decisions are still open; see the TODOs below.
2. In PayPal, create one payment link per title. For titles with more than one edition, add one Version variant and price each option separately. Disable customer-entered amounts. Limit quantity to one where appropriate. Turn off shipping address collection and shipping charges for digital delivery. Configure taxes and fees deliberately.
3. Set the PayPal return URL to `https://www.metzgermusic.com/shop/thanks.html` if you want buyers to land on the thank-you page. That page does not verify payment. The PayPal receipt is the payment confirmation.
4. Open `shop/catalog.json`. Paste each link into that title’s `paymentUrl`. Do not reuse a link across titles.
5. Compare every displayed edition label and USD price in `shop/catalog.json` with the matching PayPal variant. They must match.
6. Run `node tests/catalog-check.mjs` and `node tests/shop-gate.mjs`. Both must pass.
7. Leave `shopEnabled` as `false` until every title has a valid unique PayPal URL and the prices have been checked. The launch gate keeps the Shop link hidden, and shop.html shows “coming soon,” until that is true.
8. Have someone else, not Samuel, buy the higher-priced version of a title that has two versions. Confirm that the PayPal transaction shows the version name, the amount, and Samuel as the payee. Then refund that test payment.
9. After the links are on the live page, open every payment link from shop.html. Confirm the title, every variant and price, and that Samuel Metzger is the payee. The website can tell that a link is on PayPal; it cannot tell that the link belongs to Samuel.
10. Confirm the merchant transaction and the delivery email, then set `"shopEnabled": true`.
11. Turning `shopEnabled` off, or removing a link from the website, does **not** deactivate the PayPal payment link. Anyone who already has the URL can still pay. Deactivate or delete the link in PayPal as well.
12. After the shop is open for good, the Shop menu link can stay in the page without `data-shop-nav` if you want it always visible. Until then, the hidden link keeps its space so the rest of the menu does not shift.
13. After merging, check that `https://www.metzgermusic.com/SHOP-README.md` and `https://www.metzgermusic.com/README.md` return 404. The `_config.yml` exclusions work only if GitHub Pages builds the site with Jekyll.

If the shop is already enabled and one payment link later becomes invalid or duplicated, the shop stays up. That title shows “This title is not available yet,” its Buy link is hidden, and the browser console names the title. Fix the catalog, then run the catalog check again.

## Withdrawing a title

Remove the title from the shop catalog and deactivate or delete its payment link in PayPal. Changing only the website leaves the PayPal checkout available. After withdrawing a title, run `node tests/catalog-check.mjs`.

## Catalog

The catalog lives in `shop/catalog.json`. Each item has:

- `id`, `title`, `credits`, `description`
- `paymentUrl`: `null` until the PayPal link is ready, then a unique PayPal payment URL
- `versions`: each with `id`, `label`, display `price` in USD, and `kind`
- optional `group` (`Hymns` or `Transcriptions`)
- optional `copyright`

`kind` is `organ`, `ensemble`, or `complete-set`. Carnival of the Animals must use `complete-set`.

Each edition has its own price in `shop/catalog.json`. Do not assume a flat organ or ensemble price.

TODO: Samuel still needs to say whether each ensemble edition includes parts, the full score only, or both. Praise to the Lord’s ensemble label is “Strings, organ and choir (2024)” and does not say “full score.” A Mighty Fortress and Jauchzet mention percussion or timpani that the “Organ and brass” label leaves out. Gloria Patri and Doxology are described as for organ and choir but sold as “Organ.” Do not change those labels or descriptions until he decides. The launch checklist also needs his printing-limit and refund policy.

TODO: Transcriptions Vol. 1 is still offered for $15 outside the shop and includes five titles that the shop also sells singly. Samuel still needs to decide whether to retire or reprice Vol. 1, and whether its *Quia respexit* and *In Paradisum* arrangements are the MorningStar editions.

TODO: GitHub Pages commercial-use terms are still a question for Samuel before the shop is enabled. Ask GitHub Support before turning sales on.

Only clearly public-domain tunes and texts arranged by Samuel belong in the catalog. Do not add MorningStar-published works, In Christ Alone, How Great Thou Art, copyrighted works, or anything that is not Samuel’s own arrangement. If a title’s copyright is uncertain in any country, leave it out.

Do not add PDF files, file paths, or download URLs to the catalog or the site.

## Manual delivery

After payment, check the PayPal account itself — not only a notification email — and confirm:

- the payment is in Samuel’s account
- the payment is completed
- the currency is USD
- the title, version, and amount match the PayPal payment link
- the buyer email to use for delivery

Then email the PDF, usually within 24–48 hours. Record the PayPal transaction ID so the same sale is not sent twice. Treat notification emails as alerts only. Keep the buyer email and order details only as needed to deliver the order and for sales, tax, and support records.
