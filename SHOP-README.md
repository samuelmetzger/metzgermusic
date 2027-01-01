# Sheet music shop

Static shop for PDF downloads of Samuel Metzger’s hymn arrangements and transcriptions. GitHub Pages stays static. PayPal is the only payment provider. There is no backend, and PDF files are never stored in this repository or offered as download links on the site.

This file is excluded from the GitHub Pages publish (`_config.yml`). It contains setup notes only: no PayPal secrets, Dropbox paths, or PDF files.

## Why PayPal Smart Buttons

The shop uses the PayPal JavaScript SDK Smart Buttons, with the order built in the browser from the cart.

That is the most reliable option that still meets the site’s constraints:

- GitHub Pages cannot run server code, so PayPal’s current recommended server-side order creation is not available.
- PayPal’s hosted cart / standard cart buttons keep the cart on PayPal, need a dashboard button for each product, and do not keep a localStorage cart on this site.
- Smart Buttons can take one local cart, list every item’s name, version, and price on the PayPal order, capture the payment, and return the buyer’s checkout email.

PayPal now prefers server-created orders. Client-side `actions.order.create` / `actions.order.capture` still works for a static site, but it is a documented limitation of having no backend.

## Configure PayPal

The Shop and Cart links stay hidden, and the shop page shows a coming-soon note, until `shop/config.js` has a real client ID **and** `environment` is set correctly.

1. Open `shop/config.js`.
2. Leave `currency` as `USD`.
3. **Local testing only:** set `environment` to `"sandbox"` and replace `YOUR_SANDBOX_CLIENT_ID` with the **sandbox** client ID from [PayPal Developer Apps & Credentials](https://developer.paypal.com/dashboard/applications). Do this on your own computer. Do not commit a sandbox ID, and do not put a sandbox ID on the live site. A sandbox payment does not deposit money into Samuel’s account.
4. **Before launch:** set `environment` to `"live"` and put the **live** client ID from the same dashboard (Live toggle) in `shop/config.js`. The live client ID is public and is the only PayPal value that belongs on the published site. PayPal’s sandbox shortcut `sb` is rejected on the production hostname even if `environment` is set to `"live"`.
5. Never commit a PayPal secret, client secret, or password.

Until a live client ID is configured, merging this branch will not link the shop from the rest of the site.

## Catalog

The catalog lives in `shop/catalog.json`. Each item has:

- `id`, `title`, `credits` (shown as the credits line), `description`
- `versions`: each with `id`, `label`, and `price` in USD
- optional `group` (`Hymns` or `Transcriptions`)
- optional `youtube` (HTTPS YouTube links only), `previewImage`
- optional `copyright` — shown on the product when present

Each edition has its own price in `shop/catalog.json`. Displayed prices, cart totals, and PayPal charges must match that catalog exactly. Do not assume a flat organ or ensemble price.

Carnival of the Animals is one PDF sold only as the complete 14-movement set. Never add individual Carnival movements.

TODO: Samuel still needs to say whether each $30 ensemble edition includes parts, the full score only, or both. Praise to the Lord’s $30 label is “Strings, organ and choir (2024)” and does not say “full score.” Do not change those descriptions until he decides.

Only clearly public-domain tunes and texts arranged by Samuel belong in the catalog. Do not add MorningStar-published works, In Christ Alone, How Great Thou Art, copyrighted works, or anything that is not Samuel’s own arrangement. If a title’s copyright is uncertain in any country, leave it out.

Do not add PDF files, file paths, or download URLs to the catalog or the site. Delivery is manual: after payment, Samuel emails the PDFs to the email address the buyer entered at checkout, usually within a day.

## Cart and PayPal order

- The cart is stored in `localStorage` as item id and version id only. Each PDF edition can be in the cart once. Prices are never stored in the cart.
- Displayed prices, the cart total, and the PayPal order are all read from `shop/catalog.json`.
- The cart is re-read from storage immediately before the PayPal order is created, and the cart page redraws when another tab changes the cart.
- The PayPal order lists each item as `Title — Version`, with the catalog unit price, so the sale record shows what was bought.
- Checkout uses `shipping_preference: NO_SHIPPING` because these are digital goods.
- Only a capture with status `COMPLETED` and a matching USD amount is treated as a successful payment. Pending payments keep the order details and tell the buyer the PDFs will follow once the payment clears. Declined or failed payments leave the cart in place. If the capture result is unknown, the buyer is told not to pay again and to contact Samuel with the PayPal order ID.

## Pricing integrity and its limit

The PayPal order total is the sum of catalog prices for the items in the cart. The page does not accept a typed-in price.

This is still a client-only shop. A determined buyer can edit JavaScript or `localStorage` in their own browser and try to send a different amount to PayPal. Without a server, the site cannot independently prove that PayPal charged the catalog total.

## Manual delivery

Before emailing files, check the PayPal account itself — not only a notification email — and confirm:

- the payment is in Samuel’s account
- the capture status is completed
- the currency is USD
- the amount, item names, versions, and quantities match this catalog
- the buyer email to use for delivery

Record the PayPal transaction ID when fulfilling an order so the same sale is not sent twice. Treat notification emails as alerts only.

After a successful capture, the thank-you page shows the PayPal transaction ID. If PayPal does not return an email, use that transaction ID to find the buyer in the PayPal account.
