# Sheet music shop

Static shop for PDF downloads of Samuel Metzger’s hymn arrangements and transcriptions. GitHub Pages stays static. PayPal is the only payment provider. There is no backend, and PDF files are never stored in this repository or offered as download links on the site.

## Why PayPal Smart Buttons

The shop uses the PayPal JavaScript SDK Smart Buttons, with the order built in the browser from the cart.

That is the most reliable option that still meets the site’s constraints:

- GitHub Pages cannot run server code, so PayPal’s current recommended server-side order creation is not available.
- PayPal’s hosted cart / standard cart buttons keep the cart on PayPal, need a dashboard button for each product, and do not keep a localStorage cart on this site.
- Smart Buttons can take one local cart, list every item’s name, version, and price on the PayPal order, capture the payment, and return the buyer’s PayPal email.

PayPal now prefers server-created orders. Client-side `actions.order.create` / `actions.order.capture` still works for a static site, but it is a documented limitation of having no backend.

## Configure PayPal

1. Open `shop/config.js`.
2. Leave `currency` as `USD`.
3. Replace `YOUR_SANDBOX_CLIENT_ID` with the **sandbox** client ID from [PayPal Developer Apps & Credentials](https://developer.paypal.com/dashboard/applications). Use the sandbox client ID while testing. PayPal’s public sandbox shortcut `sb` can also load the sandbox SDK for a first look; it does not deposit money into Samuel’s account.
4. After a sandbox payment succeeds, replace the sandbox client ID with the **live** client ID from the same dashboard (Live toggle). The client ID is public and is the only PayPal value that belongs on the site.
5. Never commit a PayPal secret, client secret, or password.

Sandbox and live are selected by which client ID is in `shop/config.js`. A sandbox client ID talks to PayPal sandbox; a live client ID talks to live PayPal.

Until a real client ID is added, the cart still works and checkout shows that PayPal is not configured.

## Catalog

The catalog lives in `shop/catalog.json`. Each item has:

- `id`, `title`, `credits` (shown as the credits line), `description`
- `versions`: each with `id`, `label`, and `price` in USD
- optional `group` (`Hymns` or `Transcriptions`)
- optional `youtube`, `previewImage`
- optional `copyright` — shown on the product when present

Keep every price exactly as approved. Carnival of the Animals is sold only as the complete 14-movement set at $25.

Public-domain works only belong in the catalog. If a licensed song is ever added, give it a `copyright` field; the shop shows that notice on the product.

Do not add PDF files, file paths, or download URLs to the catalog or the site. Delivery is manual: after payment, Samuel emails the PDFs to the buyer’s PayPal email address, usually within a day.

## Cart and PayPal order

- The cart is stored in `localStorage` as item id, version id, and quantity only. Prices are never stored in the cart.
- Displayed prices, the cart total, and the PayPal order are all read from `shop/catalog.json`.
- The PayPal order lists each item as `Title — Version`, with the catalog unit price and quantity, so the sale notification email shows exactly what was bought.
- Checkout uses `shipping_preference: NO_SHIPPING` because these are digital goods. The capture response supplies the buyer’s PayPal email.

## Pricing integrity and its limit

The PayPal order total is the sum of catalog prices for the items in the cart. The page does not accept a typed-in price.

This is still a client-only shop. A determined buyer can edit JavaScript or `localStorage` in their own browser and try to send a different amount to PayPal. Without a server, the site cannot independently prove that PayPal charged the catalog total. Samuel should check each PayPal sale notification against the catalog before emailing files.

## Manual delivery

After a successful capture, the thank-you page tells the buyer that Samuel will email the PDFs to their PayPal email address, usually within a day. Check the PayPal sale for the item names, versions, prices, and buyer email before sending files.
