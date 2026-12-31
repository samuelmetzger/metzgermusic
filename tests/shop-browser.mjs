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

let configOverride = null;
const mockSdk = `
window.paypal = {
  Buttons: function (opts) {
    window.__paypalOpts = opts;
    return {
      render: function (sel) {
        var host = document.querySelector(sel);
        var btn = document.createElement("button");
        btn.id = "mock-paypal";
        btn.type = "button";
        btn.textContent = "Mock PayPal";
        btn.addEventListener("click", async function () {
          try {
            if (opts.onClick) {
              var rejected = false;
              await opts.onClick({}, { resolve: function () {}, reject: function () { rejected = true; } });
              if (rejected) return;
            }
            var orderId = await opts.createOrder({}, { order: { create: async function (order) {
              window.__lastOrder = order;
              return "ORDER123";
            }}});
            if (window.__approveMode === "cancel") {
              if (opts.onCancel) opts.onCancel();
              return;
            }
            await opts.onApprove({ orderID: orderId || "ORDER123" }, { order: { capture: async function () {
              if (window.__captureThrow) throw new Error("network");
              return window.__captureResponse;
            }}});
          } catch (err) {
            if (opts.onError) opts.onError(err);
          }
        });
        host.appendChild(btn);
        return Promise.resolve();
      }
    };
  }
};
`;

function send(res, status, body, type) {
  res.writeHead(status, { "Content-Type": type || "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, BASE);
  if (url.pathname === "/shop/config.js" && configOverride) {
    return send(res, 200, configOverride, MIME[".js"]);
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

function sandboxConfig(clientId) {
  return `window.METZGER_SHOP_CONFIG = { paypalClientId: "${clientId || "test-sandbox-client"}", currency: "USD", environment: "sandbox" };
(function () {
  window.METZGER_SHOP_PUBLIC = true;
  document.documentElement.classList.add("shop-live");
})();`;
}

function placeholderConfig() {
  return fs.readFileSync(path.join(root, "shop/config.js"), "utf8");
}

async function withPage(browser, fn, options = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  if (options.mockPayPal !== false) {
    await page.setRequestInterception(true);
    page.on("request", (request) => {
      if (request.url().includes("paypal.com/sdk/js")) {
        request.respond({ status: 200, contentType: "application/javascript", body: mockSdk });
      } else if (options.failPayPal && request.url().includes("paypal.com/sdk/js")) {
        request.abort();
      } else {
        request.continue();
      }
    });
  }
  try {
    await fn(page, errors);
  } finally {
    await context.close();
  }
  return errors;
}

function capture(status, amount, currency, extra = {}) {
  return {
    id: extra.orderId || "ORDER123",
    status: extra.orderStatus || status,
    payer: extra.email === undefined ? { email_address: "buyer@example.com" } : (extra.email ? { email_address: extra.email } : {}),
    purchase_units: [{
      payments: {
        captures: [{
          id: extra.captureId || "CAPTURE999",
          status,
          amount: { currency_code: currency || "USD", value: amount }
        }]
      }
    }]
  };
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

try {
  configOverride = placeholderConfig();
  await withPage(browser, async (page, errors) => {
    await page.goto(BASE + "/index.html", { waitUntil: "networkidle0" });
    const shopHidden = await page.$eval('[data-shop-nav]', (el) => getComputedStyle(el).display === "none");
    check("placeholder hides Shop nav", shopHidden);
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    const coming = await page.$eval("#shop-coming-soon", (el) => !el.hidden && el.textContent.includes("coming soon"));
    check("placeholder shop page shows coming soon", coming);
    check("placeholder pages have no console errors", errors.length === 0, errors.join(" | "));
  });

  configOverride = sandboxConfig();

  await withPage(browser, async (page, errors) => {
    await page.setViewport({ width: 390, height: 844 });
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    const titles = await page.$$eval(".shop-item h3", (nodes) => nodes.map((n) => n.textContent));
    check("shop lists remaining public-domain titles", titles.includes("The Liberty Bell") && !titles.includes("For All the Saints") && !titles.includes("Lift High the Cross"));
    const add = await page.$('button[aria-label^="Add to cart: The Liberty Bell"]');
    await add.click();
    await add.click().catch(() => {});
    const inCart = await page.$eval('.shop-version a[href="cart.html"]', (el) => el.textContent.includes("In cart"));
    check("add once shows In cart view-cart link", inCart);
    const badge = await page.$eval("[data-cart-count]", (el) => el.textContent);
    check("badge count is 1 after double add", badge === "(1)", badge);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check("shop has no horizontal overflow at 390", !overflow);
    await page.setViewport({ width: 320, height: 700 });
    const overflow320 = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check("shop has no horizontal overflow at 320", !overflow320);
    check("shop console clean", errors.filter((e) => !e.includes("favicon")).length === 0, errors.join(" | "));
  });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    await page.waitForSelector("#mock-paypal");
    const total = await page.$eval(".cart-total .price", (el) => el.textContent);
    check("cart total for Liberty Bell is $10", total === "$10", total);

    await page.evaluate(() => {
      window.__captureResponse = {
        id: "ORDER123",
        status: "COMPLETED",
        payer: { email_address: "buyer@example.com" },
        purchase_units: [{ payments: { captures: [{ id: "CAPTURE999", status: "COMPLETED", amount: { currency_code: "USD", value: "10.00" } }] } }]
      };
    });
    await Promise.all([
      page.waitForNavigation({ waitUntil: "networkidle0" }),
      page.click("#mock-paypal")
    ]);
    const thanks = await page.$eval("#thanks-root", (el) => el.textContent);
    check("completed capture shows transaction id", thanks.includes("CAPTURE999") && thanks.includes("buyer@example.com"), thanks);
    const cartAfter = await page.evaluate(() => localStorage.getItem("metzgermusic-shop-cart"));
    check("completed capture removes purchased item", cartAfter === "[]", cartAfter);
  });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    await page.waitForSelector("#mock-paypal");
    await page.evaluate(() => {
      window.__captureResponse = {
        id: "ORDER123",
        status: "COMPLETED",
        payer: { email_address: "buyer@example.com" },
        purchase_units: [{ payments: { captures: [{ id: "CAPTUREPEND", status: "PENDING", amount: { currency_code: "USD", value: "10.00" } }] } }]
      };
    });
    await page.click("#mock-paypal");
    await page.waitForFunction(() => document.getElementById("checkout-status").textContent.includes("pending"));
    const status = await page.$eval("#checkout-status", (el) => el.textContent);
    const cart = await page.evaluate(() => localStorage.getItem("metzgermusic-shop-cart"));
    check("pending capture keeps cart and explains wait", status.includes("pending") && cart.includes("the-liberty-bell"), status);
  });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    await page.waitForSelector("#mock-paypal");
    await page.evaluate(() => {
      window.__captureResponse = {
        id: "ORDER123",
        status: "COMPLETED",
        purchase_units: [{ payments: { captures: [{ id: "CAPTUREBAD", status: "DECLINED", amount: { currency_code: "USD", value: "10.00" } }] } }]
      };
    });
    await page.click("#mock-paypal");
    await page.waitForFunction(() => document.getElementById("checkout-status").textContent.includes("not completed"));
    const cart = await page.evaluate(() => localStorage.getItem("metzgermusic-shop-cart"));
    check("declined capture keeps cart", cart.includes("the-liberty-bell"));
  });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    await page.waitForSelector("#mock-paypal");
    await page.evaluate(() => { window.__captureThrow = true; });
    await page.click("#mock-paypal");
    await page.waitForFunction(() => document.getElementById("checkout-status").textContent.includes("don't pay again"));
    const status = await page.$eval("#checkout-status", (el) => el.textContent);
    const buttons = await page.$("#mock-paypal");
    check("network error tells buyer not to pay again", status.includes("ORDER123") && !buttons, status);
  });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: When I Survey the Wondrous Cross"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    await page.waitForSelector("#mock-paypal");
    const page2 = await page.browserContext().newPage();
    await page2.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page2.click('button[aria-label^="Add to cart: Carnival of the Animals"]');
    await page.waitForFunction(() => document.querySelector(".cart-total .price") && document.querySelector(".cart-total .price").textContent === "$35");
    const total = await page.$eval(".cart-total .price", (el) => el.textContent);
    check("cross-tab add updates displayed cart total", total === "$35", total);
    await page.evaluate(() => {
      window.__captureResponse = {
        id: "ORDER123",
        status: "COMPLETED",
        payer: { email_address: "buyer@example.com" },
        purchase_units: [{ payments: { captures: [{ id: "CAPTURE999", status: "COMPLETED", amount: { currency_code: "USD", value: "35.00" } }] } }]
      };
    });
    const orderTotal = await page.evaluate(async () => {
      const order = await window.__paypalOpts.createOrder({}, { order: { create: async (o) => { window.__lastOrder = o; return "ORDER123"; } } });
      return window.__lastOrder.purchase_units[0].amount.value;
    });
    check("PayPal order matches displayed cross-tab total", orderTotal === "35.00", orderTotal);
    await page2.close();
  });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    await page.click('button[aria-label^="Add to cart: The Thunderer"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Remove The Liberty Bell"]');
    const remaining = await page.$eval(".cart-line-title", (el) => el.textContent);
    const total = await page.$eval(".cart-total .price", (el) => el.textContent);
    check("remove leaves the other item", remaining === "The Thunderer" && total === "$10", remaining + " " + total);
  });

  await withPage(browser, async (page) => {
    await page.setRequestInterception(true);
    let fail = true;
    page.removeAllListeners("request");
    page.on("request", (request) => {
      if (request.url().includes("paypal.com/sdk/js")) {
        if (fail) request.abort();
        else request.respond({ status: 200, contentType: "application/javascript", body: mockSdk });
      } else request.continue();
    });
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    await page.waitForFunction(() => document.getElementById("checkout-status").textContent.includes("could not be loaded"));
    fail = false;
    await page.click("#checkout-status button");
    await page.waitForSelector("#mock-paypal");
    check("PayPal retry works after a failed SDK load", true);
  }, { mockPayPal: false });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/missing/deep", { waitUntil: "networkidle0" });
    const href = await page.$eval('link[rel="stylesheet"]', (el) => el.getAttribute("href"));
    check("nested 404 uses root-relative CSS", href.startsWith("/styles.css"), href);
  });

  await withPage(browser, async (page) => {
    await page.goto(BASE + "/shop-thanks.html", { waitUntil: "networkidle0" });
    const text = await page.$eval("#thanks-root", (el) => el.textContent);
    check("direct thank-you visit is neutral", text.includes("No recent order"), text);
  });

  await withPage(browser, async (page) => {
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(window, "localStorage", { get() { throw new Error("blocked"); } });
    });
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    const live = await page.$eval("#shop-live", (el) => el.textContent);
    check("blocked storage shows a message", live.toLowerCase().includes("contact"), live);
  }, { mockPayPal: false });

  // Real PayPal SDK, sandbox shortcut, no payment
  configOverride = sandboxConfig("sb");
  await withPage(browser, async (page, errors) => {
    await page.goto(BASE + "/shop.html", { waitUntil: "networkidle0" });
    await page.click('button[aria-label^="Add to cart: The Liberty Bell"]');
    await page.goto(BASE + "/cart.html", { waitUntil: "networkidle0" });
    try {
      await page.waitForSelector("#paypal-button-container iframe", { timeout: 25000 });
    } catch (e) {
      const status = await page.$eval("#checkout-status", (el) => el.textContent).catch(() => "");
      const html = await page.$eval("#paypal-button-container", (el) => el.innerHTML).catch(() => "");
      check("real PayPal SDK renders buttons", false, status + " | " + html.slice(0, 200) + " | " + errors.join(" | "));
      return;
    }
    const frames = await page.$$("#paypal-button-container iframe");
    check("real PayPal SDK renders buttons", frames.length > 0, String(frames.length));
    const paypalErrors = errors.filter((e) => !/favicon|paypal|third-party|Failed to load resource/i.test(e));
    check("real PayPal cart page has no unexpected console errors", paypalErrors.length === 0, paypalErrors.join(" | "));
  }, { mockPayPal: false });
} catch (err) {
  check("browser suite ran", false, String(err && err.stack || err));
} finally {
  await browser.close();
  server.close();
}

const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
if (failed.length) process.exit(1);
