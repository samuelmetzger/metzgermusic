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

function send(res, status, body, type) {
  res.writeHead(status, { "Content-Type": type || "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, BASE);
  if (url.pathname === "/shop/catalog.json" && catalogOverride) {
    return send(res, 200, catalogOverride, MIME[".json"]);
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
    await page.goto(BASE + "/index.html", { waitUntil: "networkidle0" });
    const hidden = await page.$eval("[data-shop-nav]", (el) => getComputedStyle(el).display === "none");
    check("disabled shop hides the Shop nav link", hidden);
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    const coming = await page.$eval("#shop-coming-soon", (el) => !el.hidden && el.textContent.includes("coming soon"));
    const ledeHidden = await page.$eval("#shop-lede", (el) => el.hidden);
    check("disabled shop page shows coming soon", coming);
    check("disabled shop hides the purchasing introduction", ledeHidden);
    check("disabled pages have no console errors", errors.length === 0, errors.join(" | "));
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
      check("shop lists 16 titles at " + width, titles.length === 16, String(titles.length));
      check("each title has a PayPal link at " + width, links.length === 16 && links.every((link) => link.target === "_blank" && /noopener/.test(link.rel || "") && link.text.includes("Buy on PayPal") && /opens in a new tab/.test(link.label || "")));
      check("single-edition cards do not ask buyers to choose a version at " + width, notes.every((note) => note.versions > 1 || !note.text.includes("Choose the version")));
      check("shop has no horizontal overflow at " + width, !overflow);
      check("shop has no broken preview images at " + width, images === 0);
      check("shop has no console errors at " + width, errors.length === 0, errors.join(" | "));
    });
  }

  await withPage(async (page, errors) => {
    await page.goto(BASE + "/shop/thanks.html", { waitUntil: "networkidle0" });
    const text = await page.$eval("main", (el) => el.textContent);
    check("thank-you page explains email delivery", text.includes("Thank you") && text.includes("PayPal receipt") && text.includes("email") && !/verified/i.test(text), text);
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
