/* metzgermusic.com — sheet music shop and cart. Catalog prices are the only prices used. */
(function () {
  var THANKS_KEY = "metzgermusic-shop-thanks";
  var INVOICE_KEY = "metzgermusic-shop-invoice";
  var CHECKOUT_KEY = "metzgermusic-shop-checkout";
  var ORDERS_KEY = "metzgermusic-shop-orders";
  var catalog = null;
  var config = window.METZGER_SHOP_CONFIG || { paypalClientId: "", currency: "USD", environment: "unconfigured" };
  var Cart = window.MetzgerShopCart;
  var displayedSnapshot = null;
  var frozenSnapshot = null;
  var paypalGeneration = 0;
  var paypalLoadPromise = null;
  var paying = false;
  var checkoutLocked = false;
  var buttonsRendered = false;
  var paypalButtons = null;
  var lastCartSignature = "";

  function money(n) {
    return (Math.round(Number(n) * 100) / 100).toFixed(2);
  }

  function formatPrice(n) {
    var value = Number(n);
    return "$" + (value % 1 === 0 ? String(value) : money(value));
  }

  function shopPublic() {
    return window.METZGER_SHOP_PUBLIC === true;
  }

  function contactHref() {
    return "/contact.html";
  }

  function shopHref() {
    return "shop.html";
  }

  function cartHref() {
    return "cart.html";
  }

  function announce(text) {
    var live = document.getElementById("shop-live") || document.getElementById("cart-live");
    if (live) live.textContent = text || "";
  }

  function showShopError(text) {
    var box = document.getElementById("shop-error");
    if (!box) return;
    box.hidden = !text;
    box.textContent = "";
    if (!text) return;
    box.appendChild(document.createTextNode(text + " "));
    box.appendChild(el("a", { href: contactHref(), text: "Contact Samuel" }));
  }

  function setStatus(text, state) {
    var status = document.getElementById("checkout-status");
    if (!status) return;
    if (state) status.setAttribute("data-state", state);
    else status.removeAttribute("data-state");
    status.textContent = text || "";
    var wrap = document.getElementById("checkout-status-wrap");
    if (wrap) wrap.hidden = !text && !status.querySelector("button, a");
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "text") node.textContent = attrs[key];
      else if (attrs[key] !== undefined && attrs[key] !== null) node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) {
      if (child) node.appendChild(child);
    });
    return node;
  }

  function safeHttpsUrl(value, hosts) {
    try {
      var url = new URL(String(value || ""), location.href);
      if (url.protocol !== "https:") return "";
      if (hosts && hosts.length) {
        var host = url.hostname.toLowerCase();
        var ok = hosts.some(function (allowed) {
          return host === allowed || host.slice(-(allowed.length + 1)) === "." + allowed;
        });
        if (!ok) return "";
      }
      return url.href;
    } catch (e) {
      return "";
    }
  }

  function findItem(id) {
    return Cart.findItem(id);
  }

  function findVersion(item, versionId) {
    return Cart.findVersion(item, versionId);
  }

  function resolvedCart() {
    var lines = [];
    Cart.readNormalized().lines.forEach(function (line) {
      var item = findItem(line.id);
      var version = findVersion(item, line.versionId);
      if (!item || !version || !Cart.validPrice(version.price)) return;
      lines.push({
        id: item.id,
        versionId: version.id,
        title: item.title,
        versionLabel: version.label,
        credits: item.credits || "",
        qty: 1,
        price: version.price,
        lineTotal: version.price
      });
    });
    return lines;
  }

  function cartTotal(lines) {
    return (lines || resolvedCart()).reduce(function (sum, line) {
      return sum + line.lineTotal;
    }, 0);
  }

  function snapshotFromLines(lines) {
    return {
      currency: "USD",
      total: money(cartTotal(lines)),
      lines: lines.map(function (line) {
        return { id: line.id, versionId: line.versionId, qty: 1, price: money(line.price) };
      })
    };
  }

  function snapshotsEqual(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  function clip(text, max) {
    text = String(text || "");
    return text.length > max ? text.slice(0, max - 1) + "…" : text;
  }

  function readJson(key, fallback) {
    try {
      var value = JSON.parse(localStorage.getItem(key) || "null");
      return value == null ? fallback : value;
    } catch (e) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function currentInvoiceId() {
    var existing = readJson(INVOICE_KEY, "");
    if (typeof existing === "string" && existing) return existing;
    var id = "mm-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
    try { writeJson(INVOICE_KEY, id); } catch (e) {}
    return id;
  }

  function readCheckout() {
    var record = readJson(CHECKOUT_KEY, null);
    return record && typeof record === "object" ? record : null;
  }

  function writeCheckout(record) {
    try { writeJson(CHECKOUT_KEY, record); } catch (e) {}
  }

  function readOrders() {
    var orders = readJson(ORDERS_KEY, {});
    return orders && typeof orders === "object" ? orders : {};
  }

  function saveOrder(orderId, snapshot, invoiceId) {
    var orders = readOrders();
    orders[orderId] = { snapshot: snapshot, invoiceId: invoiceId, createdAt: Date.now() };
    try { writeJson(ORDERS_KEY, orders); } catch (e) {}
  }

  function unresolvedState(state) {
    return state === "capturing" || state === "pending" || state === "uncertain" ||
      state === "completed" || state === "cleanup-failed";
  }

  function lockMessage(record) {
    var orderId = record && record.orderId ? record.orderId : "unknown";
    var captureId = record && record.captureId ? ", transaction " + record.captureId : "";
    if (record && record.state === "pending") {
      return "Payment is pending. Please don't pay again. Samuel will email the PDFs once the payment clears. PayPal order " + orderId + captureId + ".";
    }
    if (record && (record.state === "completed" || record.state === "cleanup-failed")) {
      return "Payment was received. Please don't pay again. Contact Samuel with PayPal order " + orderId + captureId + " if the PDFs do not arrive.";
    }
    return "We couldn't confirm your payment. Please don't pay again. Contact Samuel and include PayPal order " + orderId + captureId + ".";
  }

  function restoreCheckoutLock() {
    var record = readCheckout();
    checkoutLocked = !!(record && unresolvedState(record.state));
    return record;
  }

  function buildPayPalOrder(lines, invoiceId) {
    lines = lines || resolvedCart();
    if (!lines.length) throw new Error("Cart is empty");
    var items = lines.map(function (line) {
      return {
        name: clip(line.title + " — " + line.versionLabel, 127),
        description: clip(line.credits || line.title, 127),
        sku: clip(line.id + ":" + line.versionId, 127),
        unit_amount: { currency_code: "USD", value: money(line.price) },
        quantity: "1",
        category: "DIGITAL_GOODS"
      };
    });
    var total = money(cartTotal(lines));
    var itemSum = money(items.reduce(function (sum, item) {
      return sum + Number(item.unit_amount.value) * Number(item.quantity);
    }, 0));
    if (itemSum !== total) throw new Error("Cart total does not match catalog prices");
    return {
      intent: "CAPTURE",
      purchase_units: [{
        description: "Sheet music PDF — Samuel Metzger",
        custom_id: "metzgermusic-shop",
        invoice_id: invoiceId || currentInvoiceId(),
        amount: {
          currency_code: "USD",
          value: total,
          breakdown: { item_total: { currency_code: "USD", value: total } }
        },
        items: items
      }],
      application_context: {
        brand_name: "Samuel Metzger",
        shipping_preference: "NO_SHIPPING",
        user_action: "PAY_NOW"
      }
    };
  }

  function inCart(id, versionId) {
    return Cart.readNormalized().lines.some(function (line) {
      return line.id === id && line.versionId === versionId;
    });
  }

  function addToCart(id, versionId) {
    var item = findItem(id);
    var version = findVersion(item, versionId);
    if (!item || !version) return { ok: false, reason: "missing" };
    if (!Cart.storageAvailable()) return { ok: false, reason: "storage" };
    try {
      var cart = Cart.readNormalized().lines;
      if (cart.some(function (line) { return line.id === id && line.versionId === versionId; })) {
        return { ok: true, already: true };
      }
      cart.push({ id: id, versionId: versionId, qty: 1 });
      Cart.write(cart);
      return { ok: true, already: false };
    } catch (e) {
      return { ok: false, reason: "storage" };
    }
  }

  function removeFromCart(id, versionId) {
    if (!Cart.storageAvailable()) return false;
    try {
      Cart.write(Cart.readNormalized().lines.filter(function (line) {
        return !(line.id === id && line.versionId === versionId);
      }));
      return true;
    } catch (e) {
      return false;
    }
  }

  function removePurchased(snapshot) {
    if (!snapshot || !snapshot.lines) return false;
    try {
      var keep = Cart.readNormalized().lines.filter(function (line) {
        return !snapshot.lines.some(function (bought) {
          return bought.id === line.id && bought.versionId === line.versionId;
        });
      });
      Cart.write(keep);
      return true;
    } catch (e) {
      return false;
    }
  }

  function cartButton(item, version) {
    var already = inCart(item.id, version.id);
    if (already) {
      return el("a", {
        class: "btn",
        href: cartHref(),
        text: "In cart: view cart",
        "aria-label": "In cart: view cart for " + item.title + ", " + version.label
      });
    }
    var btn = el("button", {
      class: "btn",
      type: "button",
      text: "Add to cart",
      "aria-label": "Add to cart: " + item.title + ", " + version.label + ", " + formatPrice(version.price)
    });
    btn.addEventListener("click", function () {
      var result = addToCart(item.id, version.id);
      if (!result.ok) {
        var message = "The cart could not be saved in this browser. Please use the contact page to order.";
        announce(message);
        showShopError(message);
        return;
      }
      showShopError("");
      var replacement = cartButton(item, version);
      btn.replaceWith(replacement);
      replacement.focus();
      announce(result.already
        ? item.title + ", " + version.label + " is already in the cart."
        : item.title + ", " + version.label + " added to the cart.");
    });
    return btn;
  }

  function renderShop() {
    var root = document.getElementById("shop-catalog");
    if (!root || !catalog) return;
    var active = document.activeElement;
    var activeLabel = active && active.getAttribute ? active.getAttribute("aria-label") : "";
    root.innerHTML = "";
    var groups = [];
    catalog.items.forEach(function (item) {
      var group = item.group || "Sheet Music";
      if (groups.indexOf(group) === -1) groups.push(group);
    });
    groups.forEach(function (group) {
      var section = el("section", { class: "wrap shop-group-block" });
      section.appendChild(el("h2", { class: "shop-group", text: group }));
      var list = el("div", { class: "items" });
      catalog.items.filter(function (item) { return (item.group || "Sheet Music") === group; }).forEach(function (item) {
        list.appendChild(renderItem(item));
      });
      section.appendChild(list);
      root.appendChild(section);
    });
    if (activeLabel) {
      var restored = root.querySelector('[aria-label="' + activeLabel.replace(/"/g, "") + '"]');
      if (restored) restored.focus();
    }
    if (location.hash) {
      var target = document.getElementById(location.hash.slice(1));
      if (target && target.scrollIntoView) target.scrollIntoView();
    }
  }

  function renderItem(item) {
    var article = el("article", { class: "item shop-item reveal", id: item.id });
    var localImage = item.previewImage && String(item.previewImage).indexOf("images/") === 0;
    var preview = localImage ? item.previewImage : safeHttpsUrl(item.previewImage, []);
    if (preview) {
      article.classList.remove("shop-item");
      article.appendChild(el("img", {
        class: "plate item-cover",
        src: preview,
        alt: item.title,
        loading: "lazy"
      }));
    }
    var body = el("div", { class: "item-body" });
    body.appendChild(el("h3", { text: item.title }));
    if (item.credits) body.appendChild(el("p", { class: "meta", text: item.credits }));
    if (item.description) body.appendChild(el("p", { class: "shop-copy", text: item.description }));
    if (item.copyright) body.appendChild(el("p", { class: "shop-copyright", text: item.copyright }));
    var youtube = safeHttpsUrl(item.youtube, ["youtube.com", "youtu.be", "youtube-nocookie.com"]);
    if (youtube) {
      var yt = el("p", { class: "shop-copy" });
      yt.appendChild(el("a", { href: youtube, target: "_blank", rel: "noopener", text: "Watch on YouTube" }));
      body.appendChild(yt);
    }
    var versions = el("div", { class: "shop-versions" });
    (item.versions || []).forEach(function (version) {
      var row = el("div", { class: "shop-version" });
      row.appendChild(el("span", { class: "shop-version-label", text: version.label }));
      row.appendChild(el("span", { class: "price", text: formatPrice(version.price) + " " }));
      var note = el("span", { class: "price-note", text: "PDF" });
      row.querySelector(".price").appendChild(note);
      row.appendChild(cartButton(item, version));
      versions.appendChild(row);
    });
    body.appendChild(versions);
    article.appendChild(body);
    return article;
  }

  function showComingSoon(page) {
    var coming = document.getElementById("shop-coming-soon");
    var catalogRoot = document.getElementById("shop-catalog");
    var cartPage = document.querySelector(".cart-page");
    var cartLede = document.getElementById("cart-lede");
    if (coming) coming.hidden = false;
    if (catalogRoot) catalogRoot.hidden = true;
    var lede = document.getElementById("shop-lede");
    if (lede) lede.hidden = true;
    if (page === "cart") {
      if (cartLede) cartLede.hidden = true;
      if (cartPage) cartPage.hidden = true;
    }
  }

  function showSandboxBanner() {
    if (String(config.environment || "").toLowerCase() !== "sandbox" && String(config.paypalClientId || "").trim() !== "sb") return;
    if (document.getElementById("sandbox-banner")) return;
    var banner = el("p", {
      id: "sandbox-banner",
      class: "status",
      role: "status",
      text: "Sandbox checkout is for local testing only. No real payment is taken."
    });
    var head = document.querySelector(".page-head");
    if (head) head.appendChild(banner);
  }

  function renderLockActions(record) {
    var wrap = document.getElementById("checkout-status-wrap");
    var status = document.getElementById("checkout-status");
    if (!wrap || !status) return;
    wrap.hidden = false;
    var existing = wrap.querySelector(".checkout-lock-actions");
    if (existing) existing.remove();
    var actions = el("div", { class: "actions checkout-lock-actions" });
    actions.appendChild(el("a", { class: "btn", href: contactHref(), text: "Contact Samuel" }));
    var clear = el("button", {
      class: "btn btn-ghost",
      type: "button",
      text: "Clear this payment warning after contacting Samuel"
    });
    clear.addEventListener("click", function () {
      try {
        localStorage.removeItem(CHECKOUT_KEY);
        localStorage.removeItem(INVOICE_KEY);
      } catch (e) {}
      checkoutLocked = false;
      paying = false;
      setStatus("");
      renderCart();
      syncPayPal();
    });
    actions.appendChild(clear);
    wrap.appendChild(actions);
  }

  function renderCart(focusKey) {
    var root = document.getElementById("cart-root");
    if (!root) return;
    restoreCheckoutLock();
    var notice = Cart.persistNormalized();
    var dropped = Cart.readDroppedNotice();
    var lines = resolvedCart();
    displayedSnapshot = snapshotFromLines(lines);
    lastCartSignature = JSON.stringify(displayedSnapshot);
    root.innerHTML = "";
    if ((notice.dropped && notice.dropped.length) || dropped.length) {
      root.appendChild(el("p", {
        class: "status",
        role: "status",
        text: "An item that is no longer available was removed from your cart."
      }));
      Cart.clearDroppedNotice();
    }
    if (!Cart.storageAvailable()) {
      root.appendChild(el("p", {
        class: "lede",
        text: "This browser is blocking storage, so the cart cannot be saved. Please use the contact page to order."
      }));
      root.appendChild(el("a", { class: "btn", href: contactHref(), text: "Contact Samuel" }));
      var payBlocked = document.getElementById("paypal-wrap");
      if (payBlocked) payBlocked.hidden = true;
      return;
    }
    if (!lines.length) {
      root.appendChild(el("p", { class: "lede", text: "Your cart is empty." }));
      var emptyActions = el("div", { class: "actions" });
      emptyActions.appendChild(el("a", { class: "btn", href: shopHref(), text: "Browse the shop" }));
      root.appendChild(emptyActions);
      var payEmpty = document.getElementById("paypal-wrap");
      if (payEmpty) payEmpty.hidden = true;
      buttonsRendered = false;
      paypalGeneration += 1;
      if (focusKey === "empty") {
        var browse = root.querySelector("a.btn");
        if (browse) browse.focus();
      }
    } else {
      var list = el("ul", { class: "price-list cart-list" });
      lines.forEach(function (line, index) {
        var li = el("li", { class: "cart-line" });
        var info = el("div", { class: "cart-line-info" });
        info.appendChild(el("span", { class: "cart-line-title", text: line.title }));
        info.appendChild(el("span", { class: "cart-line-version", text: line.versionLabel }));
        li.appendChild(info);
        var right = el("div", { class: "cart-line-side" });
        right.appendChild(el("span", { class: "price", text: formatPrice(line.lineTotal) }));
        var remove = el("button", {
          class: "btn btn-ghost",
          type: "button",
          text: "Remove",
          "data-line": line.id + ":" + line.versionId,
          "aria-label": "Remove " + line.title + ", " + line.versionLabel
        });
        remove.disabled = checkoutLocked || paying;
        remove.addEventListener("click", function () {
          if (checkoutLocked || paying) return;
          var next = lines[index + 1] || lines[index - 1];
          if (!removeFromCart(line.id, line.versionId)) {
            setStatus("The cart could not be updated. Please use the contact page to order.", "error");
            return;
          }
          announce("Removed " + line.title + ", " + line.versionLabel + " from the cart.");
          renderCart(next ? next.id + ":" + next.versionId : "empty");
          syncPayPal();
        });
        right.appendChild(remove);
        li.appendChild(right);
        list.appendChild(li);
      });
      root.appendChild(list);
      var totalRow = el("p", { class: "cart-total" });
      totalRow.appendChild(el("span", { text: "Total" }));
      totalRow.appendChild(el("span", { class: "price", text: formatPrice(cartTotal(lines)) }));
      root.appendChild(totalRow);
      var payWrap = document.getElementById("paypal-wrap");
      if (payWrap) payWrap.hidden = checkoutLocked;
      if (focusKey) {
        var nextBtn = root.querySelector('[data-line="' + focusKey + '"]');
        if (nextBtn) nextBtn.focus();
      }
    }
    if (checkoutLocked) {
      var record = readCheckout();
      setStatus(lockMessage(record), record && record.state === "pending" ? "pending" : "error");
      renderLockActions(record);
    }
  }

  function placeholderClientId(id) {
    id = String(id || "").trim();
    return !id || /^YOUR_/i.test(id);
  }

  function cancelPayPalRender() {
    paypalGeneration += 1;
    buttonsRendered = false;
    if (paypalButtons && typeof paypalButtons.close === "function") {
      try { paypalButtons.close(); } catch (e) {}
    }
    paypalButtons = null;
    var container = document.getElementById("paypal-button-container");
    if (container) container.innerHTML = "";
  }

  function loadPayPal() {
    if (window.paypal && window.paypal.Buttons) return Promise.resolve(window.paypal);
    if (paypalLoadPromise) return paypalLoadPromise;
    paypalLoadPromise = new Promise(function (resolve, reject) {
      var existing = document.getElementById("paypal-sdk");
      if (existing) existing.remove();
      var script = document.createElement("script");
      script.id = "paypal-sdk";
      script.src = "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(String(config.paypalClientId || "").trim()) +
        "&currency=USD&intent=capture&components=buttons";
      script.onload = function () {
        if (window.paypal && window.paypal.Buttons) resolve(window.paypal);
        else reject(new Error("PayPal buttons are unavailable"));
      };
      script.onerror = function () {
        script.remove();
        paypalLoadPromise = null;
        reject(new Error("PayPal could not be loaded"));
      };
      document.head.appendChild(script);
    });
    return paypalLoadPromise;
  }

  function payerEmail(details) {
    if (!details) return "";
    if (details.payer && details.payer.email_address) return details.payer.email_address;
    if (details.payment_source && details.payment_source.paypal && details.payment_source.paypal.email_address) {
      return details.payment_source.paypal.email_address;
    }
    return "";
  }

  function firstCapture(details) {
    try {
      return details.purchase_units[0].payments.captures[0] || null;
    } catch (e) {
      return null;
    }
  }

  function saveThanks(info) {
    try {
      sessionStorage.setItem(THANKS_KEY, JSON.stringify(info));
      return true;
    } catch (e) {
      return false;
    }
  }

  function clearThanks() {
    try { sessionStorage.removeItem(THANKS_KEY); } catch (e) {}
  }

  function lockCheckout(record) {
    checkoutLocked = true;
    paying = false;
    cancelPayPalRender();
    writeCheckout(record);
    renderCart();
  }

  function showInlineReceipt(info) {
    var root = document.getElementById("cart-root");
    if (!root) return;
    root.innerHTML = "";
    renderThanksInto(root, info);
  }

  function uncertain(orderId, captureId, invoiceId, snapshot) {
    lockCheckout({
      state: "uncertain",
      orderId: orderId || "",
      captureId: captureId || "",
      invoiceId: invoiceId || "",
      snapshot: snapshot || null,
      savedAt: Date.now()
    });
  }

  function setupPayPal() {
    var container = document.getElementById("paypal-button-container");
    if (!container) return;
    restoreCheckoutLock();
    var generation = ++paypalGeneration;
    var lines = resolvedCart();
    container.innerHTML = "";
    buttonsRendered = false;
    if (checkoutLocked) {
      renderCart();
      return;
    }
    if (!lines.length) return;
    if (!shopPublic() || placeholderClientId(config.paypalClientId)) {
      setStatus("Checkout is not available yet. Please use the contact page to order.");
      var status = document.getElementById("checkout-status");
      if (status && !status.querySelector("a")) {
        status.appendChild(document.createTextNode(" "));
        status.appendChild(el("a", { href: contactHref(), text: "Contact Samuel" }));
      }
      return;
    }
    if (!paying) setStatus("");
    loadPayPal().then(function (paypal) {
      if (generation !== paypalGeneration || checkoutLocked || !resolvedCart().length) return;
      if (!paypal || !paypal.Buttons) throw new Error("PayPal buttons are unavailable");
      container.innerHTML = "";
      paypalButtons = paypal.Buttons({
        style: { layout: "vertical", color: "gold", shape: "rect", label: "paypal" },
        onClick: function (data, actions) {
          if (paying || checkoutLocked) return actions.reject();
          var latest = snapshotFromLines(resolvedCart());
          if (!displayedSnapshot || !snapshotsEqual(latest, displayedSnapshot)) {
            renderCart();
            setStatus("Your cart changed. Review the updated total, then pay.");
            return actions.reject();
          }
          frozenSnapshot = latest;
          clearThanks();
        },
        createOrder: function (data, actions) {
          if (!frozenSnapshot && displayedSnapshot) frozenSnapshot = displayedSnapshot;
          return Cart.loadCatalog(true).then(function (fresh) {
            catalog = fresh;
            Cart.setCatalog(fresh);
            var latestLines = resolvedCart();
            var latest = snapshotFromLines(latestLines);
            if (!frozenSnapshot || !snapshotsEqual(latest, frozenSnapshot)) {
              frozenSnapshot = null;
              renderCart();
              throw new Error("Cart changed before checkout");
            }
            latestLines.forEach(function (line) {
              var item = findItem(line.id);
              var version = findVersion(item, line.versionId);
              if (!item || !version || money(version.price) !== money(line.price)) {
                throw new Error("Catalog changed before checkout");
              }
            });
            var invoiceId = currentInvoiceId();
            var order = buildPayPalOrder(latestLines, invoiceId);
            window.MetzgerShop.lastOrder = order;
            window.MetzgerShop.lastSnapshot = frozenSnapshot;
            return actions.order.create(order).then(function (orderId) {
              saveOrder(orderId, frozenSnapshot, invoiceId);
              writeCheckout({
                state: "created",
                orderId: orderId,
                invoiceId: invoiceId,
                snapshot: frozenSnapshot,
                savedAt: Date.now()
              });
              return orderId;
            });
          });
        },
        onApprove: function (data, actions) {
          var orders = readOrders();
          var bound = data && data.orderID ? orders[data.orderID] : null;
          if (!bound || !bound.snapshot) {
            uncertain(data && data.orderID, "", "", frozenSnapshot);
            return;
          }
          paying = true;
          writeCheckout({
            state: "capturing",
            orderId: data.orderID,
            invoiceId: bound.invoiceId,
            snapshot: bound.snapshot,
            savedAt: Date.now()
          });
          setStatus("Completing payment…");
          return actions.order.capture().then(function (details) {
            var capture = firstCapture(details);
            var orderId = (details && details.id) || data.orderID || "";
            if (data.orderID && details && details.id && details.id !== data.orderID) {
              uncertain(orderId, capture && capture.id, bound.invoiceId, bound.snapshot);
              return;
            }
            if (!capture) {
              uncertain(orderId, "", bound.invoiceId, bound.snapshot);
              return;
            }
            var amountOk = capture.amount &&
              capture.amount.currency_code === "USD" &&
              money(capture.amount.value) === bound.snapshot.total;
            if (capture.status === "COMPLETED" && details.status === "COMPLETED" && amountOk) {
              var receipt = {
                status: "COMPLETED",
                email: payerEmail(details),
                orderId: orderId,
                captureId: capture.id || "",
                invoiceId: bound.invoiceId || "",
                savedAt: Date.now()
              };
              var cleaned = removePurchased(bound.snapshot);
              var saved = saveThanks(receipt);
              writeCheckout({
                state: cleaned ? "completed" : "cleanup-failed",
                orderId: orderId,
                captureId: capture.id || "",
                invoiceId: bound.invoiceId || "",
                snapshot: bound.snapshot,
                savedAt: Date.now()
              });
              if (cleaned) {
                try { localStorage.removeItem(INVOICE_KEY); } catch (e) {}
                if (saved) {
                  try { localStorage.removeItem(CHECKOUT_KEY); } catch (e) {}
                  window.location.href = "shop-thanks.html";
                  return;
                }
              }
              paying = false;
              checkoutLocked = true;
              showInlineReceipt(receipt);
              setStatus(cleaned
                ? "Payment was received. Please don't pay again."
                : "Payment was received, but the cart could not be updated. Please don't pay again. Contact Samuel with PayPal order " + orderId + ".",
                cleaned ? "ok" : "error");
              renderLockActions(readCheckout());
              return;
            }
            if (capture.status === "PENDING" || details.status === "PENDING") {
              saveThanks({
                status: "PENDING",
                email: payerEmail(details),
                orderId: orderId,
                captureId: capture.id || "",
                invoiceId: bound.invoiceId || "",
                savedAt: Date.now()
              });
              lockCheckout({
                state: "pending",
                orderId: orderId,
                captureId: capture.id || "",
                invoiceId: bound.invoiceId || "",
                snapshot: bound.snapshot,
                savedAt: Date.now()
              });
              return;
            }
            if (capture.status === "DECLINED" || capture.status === "FAILED") {
              paying = false;
              try { localStorage.removeItem(CHECKOUT_KEY); } catch (e) {}
              setStatus("The payment was declined. Your cart is unchanged. You can try again or use the contact page.", "error");
              renderCart();
              return;
            }
            uncertain(orderId, capture.id, bound.invoiceId, bound.snapshot);
          }).catch(function () {
            uncertain(data && data.orderID, "", bound.invoiceId, bound.snapshot);
          });
        },
        onCancel: function () {
          if (paying || checkoutLocked) return;
          paying = false;
          frozenSnapshot = null;
          setStatus("Payment was cancelled. Your cart is unchanged.");
        },
        onError: function () {
          if (paying || checkoutLocked) {
            var record = readCheckout() || {};
            uncertain(record.orderId, record.captureId, record.invoiceId, record.snapshot);
            return;
          }
          setStatus("PayPal could not complete the payment. You can try again.");
        }
      });
      return paypalButtons.render("#paypal-button-container").then(function () {
        if (generation !== paypalGeneration || checkoutLocked || !resolvedCart().length) {
          cancelPayPalRender();
          return;
        }
        buttonsRendered = true;
      });
    }).catch(function () {
      if (generation !== paypalGeneration) return;
      buttonsRendered = false;
      setStatus("PayPal could not be loaded. ");
      var status = document.getElementById("checkout-status");
      if (status) {
        var retry = el("button", { class: "btn", type: "button", text: "Retry PayPal" });
        retry.addEventListener("click", function () {
          paypalLoadPromise = null;
          setupPayPal();
        });
        status.appendChild(retry);
      }
    });
  }

  function syncPayPal() {
    restoreCheckoutLock();
    var lines = resolvedCart();
    if (checkoutLocked) {
      cancelPayPalRender();
      renderCart();
      return;
    }
    if (!lines.length) {
      cancelPayPalRender();
      if (!checkoutLocked) setStatus("");
      return;
    }
    if (!buttonsRendered) setupPayPal();
  }

  function readThanks() {
    try {
      var info = JSON.parse(sessionStorage.getItem(THANKS_KEY) || "null");
      if (!info || typeof info !== "object") return null;
      if (info.status !== "COMPLETED" && info.status !== "PENDING") return null;
      if (!info.savedAt || Date.now() - info.savedAt > 24 * 60 * 60 * 1000) {
        sessionStorage.removeItem(THANKS_KEY);
        return null;
      }
      if (!info.orderId || !info.captureId) return null;
      return info;
    } catch (e) {
      return null;
    }
  }

  function renderThanksInto(root, info) {
    if (info.status === "PENDING") {
      root.appendChild(el("p", { class: "lede", text: "Payment is pending. Samuel will email the PDFs once the payment clears. Please don't pay again." }));
    } else if (info.email) {
      root.appendChild(el("p", { class: "lede", text: "Thank you for your order. Samuel will email the PDFs to " + info.email + ", usually within a day." }));
    } else {
      root.appendChild(el("p", { class: "lede", text: "Thank you for your order. PayPal did not return an email address, so Samuel may need the transaction ID below to arrange delivery." }));
    }
    if (info.captureId) root.appendChild(el("p", { class: "caption", text: "PayPal transaction " + info.captureId }));
    if (info.invoiceId) root.appendChild(el("p", { class: "caption", text: "Invoice " + info.invoiceId }));
    if (info.orderId) root.appendChild(el("p", { class: "caption", text: "PayPal order " + info.orderId }));
    var actions = el("div", { class: "actions" });
    actions.appendChild(el("a", { class: "btn", href: contactHref(), text: "Contact Samuel" }));
    if (shopPublic()) actions.appendChild(el("a", { class: "btn btn-ghost", href: shopHref(), text: "Return to the shop" }));
    root.appendChild(actions);
  }

  function renderThanks() {
    var root = document.getElementById("thanks-root");
    if (!root) return;
    var info = readThanks();
    root.innerHTML = "";
    if (!info) {
      root.appendChild(el("p", { class: "lede", text: "No recent order was found in this browser. If you completed a payment, contact Samuel with the PayPal transaction ID from your receipt." }));
      var fallback = el("div", { class: "actions" });
      fallback.appendChild(el("a", { class: "btn", href: shopPublic() ? shopHref() : contactHref(), text: shopPublic() ? "Return to the shop" : "Contact Samuel" }));
      root.appendChild(fallback);
      return;
    }
    renderThanksInto(root, info);
  }

  function loadCatalog(force) {
    return Cart.loadCatalog(force).then(function (data) {
      catalog = data;
      return catalog;
    });
  }

  function revealNew() {
    var revealed = document.querySelectorAll(".reveal:not(.in)");
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
        });
      }, { rootMargin: "0px 0px -10% 0px" });
      revealed.forEach(function (node) { io.observe(node); });
    } else {
      revealed.forEach(function (node) { node.classList.add("in"); });
    }
  }

  function refreshCartPage() {
    if (paying) return;
    restoreCheckoutLock();
    var next = JSON.stringify(snapshotFromLines(resolvedCart()));
    if (next === lastCartSignature && !checkoutLocked) {
      renderCart();
      return;
    }
    renderCart();
    syncPayPal();
  }

  function cartStorageEvent(event) {
    if (event && event.storageArea && event.storageArea !== localStorage) return;
    if (event && event.key && event.key !== Cart.KEY && event.key !== CHECKOUT_KEY && event.key !== ORDERS_KEY) return;
    refreshCartPage();
  }

  window.MetzgerShop = {
    readCart: function () { return Cart.readNormalized().lines; },
    addToCart: addToCart,
    removeFromCart: removeFromCart,
    resolvedCart: resolvedCart,
    cartTotal: cartTotal,
    buildPayPalOrder: buildPayPalOrder,
    getCatalog: function () { return catalog; },
    lastOrder: null,
    lastSnapshot: null
  };

  var page = document.body.getAttribute("data-shop-page");
  if (!page) return;

  if (page === "thanks") {
    renderThanks();
    return;
  }

  if (!shopPublic()) {
    showComingSoon(page);
    return;
  }

  var coming = document.getElementById("shop-coming-soon");
  if (coming) coming.hidden = true;
  var catalogRoot = document.getElementById("shop-catalog");
  if (catalogRoot) catalogRoot.hidden = false;
  showSandboxBanner();

  loadCatalog().then(function () {
    if (page === "shop") {
      renderShop();
      revealNew();
      window.addEventListener("storage", function (event) {
        if (event && event.key && event.key !== Cart.KEY) return;
        loadCatalog(true).then(function () { renderShop(); revealNew(); }).catch(function () {});
      });
      window.addEventListener("pageshow", function () { renderShop(); revealNew(); });
    } else if (page === "cart") {
      renderCart();
      setupPayPal();
      window.addEventListener("storage", cartStorageEvent);
      window.addEventListener("pageshow", function () {
        paying = false;
        refreshCartPage();
      });
      window.addEventListener("metzger-cart-changed", function () {
        if (!paying) refreshCartPage();
      });
    }
  }).catch(function () {
    var target = document.getElementById("shop-catalog") || document.getElementById("cart-root");
    if (target) {
      target.hidden = false;
      target.appendChild(el("p", { class: "lede", text: "The shop catalog could not be loaded. Please try again later." }));
    }
  });
})();
