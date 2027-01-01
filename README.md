# metzgermusic.com

Static site for Samuel Metzger, concert organist. Plain HTML/CSS/JS — no build step. Hosted on GitHub Pages at www.metzgermusic.com (see CNAME).

## Files

- index.html — Home (animated Fisk organ)
- biography.html — Biography
- recordings.html — Recordings
- sheet-music.html — Sheet Music
- shop.html — Sheet music shop (catalog in shop/catalog.json)
- shop/thanks.html — Thank-you page after PayPal payment
- shop/gate.js — Shows the shop only when it is enabled and every title has a PayPal link
- shop.js — Shop catalog rendering
- SHOP-README.md — PayPal payment-link setup, catalog notes, and delivery (not published on the live site)
- organ-concerts.html — Organ Concerts
- contact.html — Contact form (Formspree) and price lists
- 404.html — Not-found page
- recordings--sheet-music.html — old URL, redirects to recordings.html
- styles.css — the one stylesheet (colors and fonts are variables at the top)
- site.js — scroll reveals, image fallback, contact-form submit
- favicon.svg
- images/ — photographs and covers (existing files are reused; fisk-organ.png is the gold line drawing)

## Adding a recording or a publication

Open recordings.html or sheet-music.html and copy one `<article class="item"> … </article>` block. Edit:

- the `<img src="images/…">` cover (square images look best; add the file to images/)
- the `<h2>` title and the `<p class="meta">` line
- the track list — one `<li>` per piece inside `<ol class="tracks">` (use `<i>…</i>` for titles), or `<p class="tunes">` for hymn-tune lists
- the price in `<span class="price">`

Then add a matching line to the price list on contact.html.

## Contact form

The form posts to Formspree (form ID in contact.html). Messages go to the address registered with that form.

## Shop

PDF sales go through shop.html and PayPal payment links. Setup is in SHOP-README.md. Do not add PDF files or download links to the repository.

Launch checklist:

1. Create one PayPal payment link per title, with a priced Version variant when a title has more than one edition.
2. Verify that every PayPal variant label and USD price matches `shop/catalog.json`.
3. Paste each unique link into that title’s `paymentUrl`, then set `shopEnabled` to `true` only after the checks above.
4. Disabling the site shop (`shopEnabled: false`) does not deactivate the PayPal links. Deactivate or delete those links in PayPal as well.
