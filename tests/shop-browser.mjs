import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const puppeteer = require("puppeteer-core");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8765;
const BASE = "http://127.0.0.1:" + PORT;
const catalog = JSON.parse(fs.readFileSync(path.join(root, "shop/catalog.json"), "utf8"));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png"
};

let catalogOverride = null;
let catalogStatus = 200;
let catalogDelayMs = 0;

function send(res, status, body, type) {
  res.writeHead(status, { "Content-Type": type || "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, BASE);
  if (url.pathname === "/shop/catalog.json" && (catalogOverride || catalogStatus !== 200 || catalogDelayMs)) {
    const body = catalogOverride || fs.readFileSync(path.join(root, "shop/catalog.json"));
    setTimeout(() => send(res, catalogStatus, catalogStatus === 200 ? body : "missing", MIME[".json"]), catalogDelayMs);
    return;
  }
  let filePath = path.join(root, decodeURIComponent(url.pathname));
  if (url.pathname.endsWith("/")) filePath = path.join(filePath, "index.html");
  if (!filePath.startsWith(root)) return send(res, 403, "forbidden");
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(root, "404.html"), (e2, notFound) => {
        send(res, 404, notFound || "not found", MIME[".html"]);
      });
      return;
    }
    send(res, 200, data, MIME[path.extname(filePath)] || "application/octet-stream");
  });
});

function disabledCatalog() {
  const copy = JSON.parse(JSON.stringify(catalog));
  copy.shopEnabled = false;
  copy.items.forEach((item) => { item.paymentUrl = null; });
  return JSON.stringify(copy);
}

function enabledCatalog() {
  const copy = JSON.parse(JSON.stringify(catalog));
  copy.shopEnabled = true;
  copy.items.forEach((item, i) => {
    item.paymentUrl = "https://www.paypal.com/ncp/payment/PLB-TEST" + i;
  });
  return JSON.stringify(copy);
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail: detail || "" });
  console.log((ok ? "PASS" : "FAIL") + " " + name + (detail ? " — " + detail : ""));
}

await new Promise((resolve) => server.listen(PORT, "127.0.0.1", resolve));
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu"]
});

async function withPage(fn) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  try {
    await fn(page, errors);
  } finally {
    await context.close();
  }
}

try {
  catalogOverride = disabledCatalog();
  await withPage(async (page, errors) => {
    catalogDelayMs = 300;
    await page.goto(BASE + "/index.html", { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    const concertsBefore = await page.$eval('a[href="organ-concerts.html"]', (el) => el.getBoundingClientRect().left);
    const shopWidth = await page.$eval("[data-shop-nav]", (el) => el.getBoundingClientRect().width);
    await page.waitForNetworkIdle();
    catalogDelayMs = 0;
    const hidden = await page.$eval("[data-shop-nav]", (el) => getComputedStyle(el).visibility === "hidden");
    const concertsAfterLoad = await page.$eval('a[href="organ-concerts.html"]', (el) => el.getBoundingClientRect().left);
    check("disabled shop hides the Shop nav link", hidden);
    check("disabled Shop link keeps its menu space", shopWidth > 20, String(shopWidth));
    check("disabled Shop link does not shift the menu while the catalog loads", Math.abs(concertsBefore - concertsAfterLoad) < 1, concertsBefore + " vs " + concertsAfterLoad);
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    const coming = await page.$eval("#shop-coming-soon", (el) => !el.hidden && el.textContent.includes("coming soon"));
    const ledeHidden = await page.$eval("#shop-lede", (el) => el.hidden);
    const loadingHidden = await page.$eval("#shop-loading", (el) => el.hidden);
    check("disabled shop page shows coming soon", coming);
    check("disabled shop hides the purchasing introduction", ledeHidden);
    check("disabled shop hides the loading message", loadingHidden);
    check("disabled pages have no console errors", errors.length === 0, errors.join(" | "));
  });

  catalogDelayMs = 400;
  await withPage(async (page) => {
    const pending = page.goto(BASE + "/shop.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#shop-loading");
    const loading = await page.$eval("#shop-loading", (el) => !el.hidden && el.textContent.includes("Loading the shop"));
    const comingHidden = await page.$eval("#shop-coming-soon", (el) => el.hidden);
    check("shop shows a loading state before the catalog arrives", loading && comingHidden);
    await pending;
    await page.waitForSelector("#shop-coming-soon:not([hidden])");
  });
  catalogDelayMs = 0;

  catalogStatus = 500;
  await withPage(async (page, errors) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#shop-error:not([hidden])");
    const errorVisible = await page.$eval("#shop-error", (el) => !el.hidden && el.textContent.includes("could not be loaded") && el.textContent.includes("contact"));
    const comingHidden = await page.$eval("#shop-coming-soon", (el) => el.hidden);
    check("catalog failure shows an error with a contact link", errorVisible && comingHidden);
    check("catalog failure has no page errors", errors.filter((text) => !/500|Failed to load resource/.test(text)).length === 0, errors.join(" | "));
  });
  catalogStatus = 200;

  await withPage(async (page) => {
    const response = await page.goto(BASE + "/shop/", { waitUntil: "networkidle0" });
    check("/shop/ redirects to the shop page", page.url().includes("/shop.html") && response && response.ok());
  });

  catalogOverride = enabledCatalog();
  for (const width of [320, 390, 1440]) {
    await withPage(async (page, errors) => {
      await page.setViewport({ width, height: 900 });
      await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
      const titles = await page.$$eval(".shop-item h3", (nodes) => nodes.map((n) => n.textContent));
      const links = await page.$$eval('a.btn[href^="https://www.paypal.com/"]', (nodes) => nodes.map((n) => ({
        href: n.getAttribute("href"),
        target: n.getAttribute("target"),
        rel: n.getAttribute("rel"),
        text: n.textContent,
        label: n.getAttribute("aria-label")
      })));
      const notes = await page.$$eval(".shop-item", (nodes) => nodes.map((node) => ({
        versions: node.querySelectorAll(".shop-version").length,
        text: node.textContent
      })));
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      const images = await page.$$eval("#shop-catalog img", (nodes) => nodes.length);
      const carnivalNote = await page.$eval("#carnival-of-the-animals", (el) => el.textContent.includes("Vol. 2"));
      const buttonBox = await page.$eval(".shop-item .actions .btn", (el) => el.getBoundingClientRect().width);
      check("shop lists every catalog title at " + width, titles.length === catalog.items.length, String(titles.length));
      check("each title has a PayPal link at " + width, links.length === catalog.items.length && links.every((link) => link.target === "_blank" && /noopener/.test(link.rel || "") && link.text.includes("Buy on PayPal") && /opens in a new tab/.test(link.label || "")));
      check("Carnival card says it is Vol. 2 at " + width, carnivalNote);
      if (width === 1440) check("desktop Buy button stays within the card actions", buttonBox < 560, String(buttonBox));
      check("single-edition cards do not ask buyers to choose a version at " + width, notes.every((note) => note.versions > 1 || !note.text.includes("Choose the version")));
      check("shop has no horizontal overflow at " + width, !overflow);
      check("shop has no broken preview images at " + width, images === 0);
      check("shop has no console errors at " + width, errors.length === 0, errors.join(" | "));
    });
  }

  const broken = JSON.parse(enabledCatalog());
  broken.items[0].paymentUrl = "https://www.paypal.com/ncp/payment/";
  catalogOverride = JSON.stringify(broken);
  await withPage(async (page) => {
    const warnings = [];
    page.on("console", (msg) => {
      if (msg.type() === "warning" || msg.type() === "warn") warnings.push(msg.text());
    });
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    const cards = await page.$$eval(".shop-item", (nodes) => nodes.length);
    const unavailable = await page.$$eval(".shop-unavailable", (nodes) => nodes.map((n) => n.textContent));
    const links = await page.$$eval('a.btn[href^="https://www.paypal.com/"]', (nodes) => nodes.length);
    const comingHidden = await page.$eval("#shop-coming-soon", (el) => el.hidden);
    check("one bad link leaves the other titles for sale", cards === catalog.items.length && links === catalog.items.length - 1 && unavailable.length === 1 && comingHidden);
    check("one bad link logs the failing title", warnings.some((text) => text.includes(catalog.items[0].title)), warnings.join(" | "));
  });

  await withPage(async (page, errors) => {
    await page.goto(BASE + "/shop/thanks.html", { waitUntil: "networkidle0" });
    const text = await page.$eval("main", (el) => el.textContent);
    check("thank-you page explains email delivery", text.includes("Thank you") && text.includes("PayPal receipt") && text.includes("spam") && text.includes("different address") && !/verified/i.test(text), text);
    check("thank-you page has no console errors", errors.length === 0, errors.join(" | "));
  });
} catch (err) {
  check("browser suite ran", false, String(err && err.stack || err));
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
if (failed.length) process.exit(1);
