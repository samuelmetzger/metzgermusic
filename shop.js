/* metzgermusic.com — sheet music shop and cart. Catalog prices are the only prices used. */
(function () {
  var THANKS_KEY = "metzgermusic-shop-thanks";
  var INVOICE_KEY = "metzgermusic-shop-invoice";
  var CHECKOUT_KEY = "metzgermusic-shop-checkout";
  var catalog = null;
  var config = window.METZGER_SHOP_CONFIG || { paypalClientId: "", currency: "USD", environment: "unconfigured" };
  var Cart = window.MetzgerShopCart;
  var displayedSnapshot = null;
  var paypalGeneration = 0;
  var paypalLoadPromise = null;
  var paying = false;
  var checkoutLocked = false;
  var buttonsRendered = false;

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
    var live = document.getElementById("shop-live");
    if (live) live.textContent = text || "";
  }

  function setStatus(text, state) {
    var status = document.getElementById("checkout-status");
    if (!status) return;
    if (state) status.setAttribute("data-state", state);
    else status.removeAttribute("data-state");
    status.textContent = text || "";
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

  function validateCatalog(data) {
    if (!data || data.currency !== "USD" || !Array.isArray(data.items)) {
      throw new Error("Catalog is invalid");
    }
    if ((config.currency || "USD") !== "USD") throw new Error("Shop currency must be USD");
    var itemIds = {};
    data.items.forEach(function (item) {
      if (!item || typeof item.id !== "string" || !item.id || itemIds[item.id]) {
        throw new Error("Catalog item ids must be unique");
      }
      itemIds[item.id] = true;
      if (!Array.isArray(item.versions) || !item.versions.length) throw new Error("Catalog item needs versions");
      var versionIds = {};
      item.versions.forEach(function (version) {
        if (!version || typeof version.id !== "string" || !version.id || versionIds[version.id]) {
          throw new Error("Catalog version ids must be unique");
        }
        versionIds[version.id] = true;
        if (!Cart.validPrice(version.price)) throw new Error("Catalog price is invalid");
      });
    });
    return data;
  }

  function findItem(id) {
    return Cart.findItem(id);
  }

  function findVersion(item, versionId) {
    return Cart.findVersion(item, versionId);
  }

  function resolvedCart() {
    var lines = [];
    Cart.persistNormalized().lines.forEach(function (line) {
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
        return {
          id: line.id,
          versionId: line.versionId,
          qty: 1,
          price: money(line.price)
        };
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

  function currentInvoiceId() {
    try {
      var existing = localStorage.getItem(INVOICE_KEY);
      if (existing) return existing;
      var id = "mm-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(INVOICE_KEY, id);
      return id;
    } catch (e) {
      return "mm-" + Date.now().toString(36);
    }
  }

  function clearInvoiceId() {
    try { localStorage.removeItem(INVOICE_KEY); } catch (e) {}
  }

  function buildPayPalOrder(lines) {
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
        invoice_id: currentInvoiceId(),
        amount: {
          currency_code: "USD",
          value: total,
          breakdown: {
            item_total: { currency_code: "USD", value: total }
          }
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
    if (!snapshot || !snapshot.lines) return;
    try {
      var keep = Cart.readNormalized().lines.filter(function (line) {
        return !snapshot.lines.some(function (bought) {
          return bought.id === line.id && bought.versionId === line.versionId;
        });
      });
      Cart.write(keep);
    } catch (e) {}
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
        announce("The cart could not be saved in this browser. Please use the contact page to order.");
        return;
      }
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
    if (location.hash) {
      var target = document.getElementById(location.hash.slice(1));
      if (target && target.scrollIntoView) target.scrollIntoView();
    }
  }

  function renderItem(item) {
    var article = el("article", { class: "item shop-item reveal", id: item.id });
    var preview = safeHttpsUrl(item.previewImage, []);
    if (item.previewImage && (!preview || item.previewImage.indexOf("images/") === 0)) {
      article.classList.remove("shop-item");
      article.appendChild(el("img", {
        class: "plate item-cover",
        src: item.previewImage.indexOf("images/") === 0 ? item.previewImage : preview,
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

  function showComingSoon(targetId) {
    var coming = document.getElementById("shop-coming-soon");
    var catalogRoot = document.getElementById("shop-catalog");
    var cartPage = document.querySelector(".cart-page");
    if (coming) coming.hidden = false;
    if (catalogRoot) catalogRoot.hidden = true;
    var lede = document.getElementById("shop-lede");
    if (lede) lede.hidden = true;
    if (cartPage && targetId === "cart-root") {
      var root = document.getElementById("cart-root");
      if (root) {
        root.innerHTML = "";
        root.appendChild(el("p", { class: "lede", text: "The shop is coming soon. Please use the contact page to order." }));
        var actions = el("div", { class: "actions" });
        actions.appendChild(el("a", { class: "btn", href: contactHref(), text: "Contact Samuel" }));
        root.appendChild(actions);
      }
      var pay = document.getElementById("paypal-wrap");
      if (pay) pay.hidden = true;
    }
  }

  function renderCart(focusKey) {
    var root = document.getElementById("cart-root");
    if (!root) return;
    var notice = Cart.persistNormalized();
    var lines = resolvedCart();
    displayedSnapshot = snapshotFromLines(lines);
    root.innerHTML = "";
    if (notice.dropped && notice.dropped.length) {
      root.appendChild(el("p", {
        class: "status",
        role: "status",
        text: "An item that is no longer available was removed from your cart."
      }));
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
      return;
    }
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
        removeFromCart(line.id, line.versionId);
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
    if (payWrap) payWrap.hidden = false;
    if (focusKey === "empty") {
      var browse = root.querySelector("a.btn");
      if (browse) browse.focus();
    } else if (focusKey) {
      var nextBtn = root.querySelector('[data-line="' + focusKey + '"]');
      if (nextBtn) nextBtn.focus();
    }
  }

  function placeholderClientId(id) {
    id = String(id || "").trim();
    return !id || /^YOUR_/i.test(id);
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
    if (details.payment_source && details.payment_source.card && details.payer && details.payer.email_address) {
      return details.payer.email_address;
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
    } catch (e) {}
  }

  function lockCheckout(message, state) {
    checkoutLocked = true;
    paying = false;
    buttonsRendered = false;
    var container = document.getElementById("paypal-button-container");
    if (container) container.innerHTML = "";
    setStatus(message, state);
    renderCart();
  }

  function setupPayPal() {
    var container = document.getElementById("paypal-button-container");
    if (!container) return;
    var generation = ++paypalGeneration;
    var lines = resolvedCart();
    container.innerHTML = "";
    buttonsRendered = false;
    if (!lines.length || checkoutLocked) return;
    if (!shopPublic() || placeholderClientId(config.paypalClientId)) {
      setStatus("Checkout is not available yet. Please use the contact page to order.");
      var status = document.getElementById("checkout-status");
      if (status && !status.querySelector("a")) {
        status.appendChild(document.createTextNode(" "));
        status.appendChild(el("a", { href: contactHref(), text: "Contact Samuel" }));
      }
      return;
    }
    setStatus("");
    loadPayPal().then(function (paypal) {
      if (generation !== paypalGeneration) return;
      if (!paypal || !paypal.Buttons) throw new Error("PayPal buttons are unavailable");
      container.innerHTML = "";
      return paypal.Buttons({
        style: { layout: "vertical", color: "gold", shape: "rect", label: "paypal" },
        onClick: function (data, actions) {
          if (paying || checkoutLocked) return actions.reject();
          var latest = snapshotFromLines(resolvedCart());
          if (!displayedSnapshot || !snapshotsEqual(latest, displayedSnapshot)) {
            renderCart();
            setStatus("Your cart changed. Review the updated total, then pay.");
            return actions.reject();
          }
        },
        createOrder: function (data, actions) {
          var latestLines = resolvedCart();
          var latest = snapshotFromLines(latestLines);
          if (!displayedSnapshot || !snapshotsEqual(latest, displayedSnapshot)) {
            renderCart();
            throw new Error("Cart changed before checkout");
          }
          var order = buildPayPalOrder(latestLines);
          window.MetzgerShop.lastOrder = order;
          window.MetzgerShop.lastSnapshot = latest;
          try {
            localStorage.setItem(CHECKOUT_KEY, JSON.stringify({
              snapshot: latest,
              invoiceId: order.purchase_units[0].invoice_id,
              startedAt: Date.now()
            }));
          } catch (e) {}
          return actions.order.create(order);
        },
        onApprove: function (data, actions) {
          paying = true;
          setStatus("Completing payment…");
          var expected = window.MetzgerShop.lastSnapshot || displayedSnapshot;
          return actions.order.capture().then(function (details) {
            var capture = firstCapture(details);
            var orderId = (details && details.id) || data.orderID || "";
            if (data.orderID && details && details.id && details.id !== data.orderID) {
              lockCheckout("We couldn't confirm your payment. Please don't pay again. Contact Samuel and include PayPal order " + orderId + ".", "error");
              return;
            }
            if (!capture) {
              lockCheckout("We couldn't confirm your payment. Please don't pay again. Contact Samuel and include PayPal order " + (orderId || "unknown") + ".", "error");
              return;
            }
            var amountOk = capture.amount &&
              capture.amount.currency_code === "USD" &&
              expected &&
              money(capture.amount.value) === expected.total;
            if (capture.status === "COMPLETED" && details.status === "COMPLETED" && amountOk) {
              saveThanks({
                status: "COMPLETED",
                email: payerEmail(details),
                orderId: orderId,
                captureId: capture.id || "",
                invoiceId: currentInvoiceId(),
                savedAt: Date.now()
              });
              removePurchased(expected);
              clearInvoiceId();
              try { localStorage.removeItem(CHECKOUT_KEY); } catch (e) {}
              window.location.href = "shop-thanks.html";
              return;
            }
            if (capture.status === "PENDING" || details.status === "PENDING") {
              saveThanks({
                status: "PENDING",
                email: payerEmail(details),
                orderId: orderId,
                captureId: capture.id || "",
                invoiceId: currentInvoiceId(),
                savedAt: Date.now()
              });
              lockCheckout("Payment is pending. Please don't pay again. Samuel will email the PDFs once the payment clears. PayPal order " + orderId + (capture.id ? ", transaction " + capture.id : "") + ".", "pending");
              return;
            }
            paying = false;
            setStatus("The payment was not completed, and the cart was not charged. You can try again or use the contact page.", "error");
          }).catch(function () {
            var orderId = data && data.orderID ? data.orderID : "";
            lockCheckout("We couldn't confirm your payment. Please don't pay again. Check your PayPal activity or contact Samuel" + (orderId ? " and include PayPal order " + orderId : "") + ".", "error");
          });
        },
        onCancel: function () {
          if (paying || checkoutLocked) return;
          paying = false;
          setStatus("Payment was cancelled. Your cart is unchanged.");
        },
        onError: function () {
          if (paying || checkoutLocked) {
            var orderId = "";
            try {
              var saved = JSON.parse(localStorage.getItem(CHECKOUT_KEY) || "{}");
              orderId = saved.orderId || "";
            } catch (e) {}
            lockCheckout("We couldn't confirm your payment. Please don't pay again. Check your PayPal activity or contact Samuel" + (orderId ? " and include PayPal order " + orderId : "") + ".", "error");
            return;
          }
          setStatus("PayPal could not complete the payment. You can try again.");
        }
      }).render("#paypal-button-container").then(function () {
        if (generation === paypalGeneration) buttonsRendered = true;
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
    var lines = resolvedCart();
    if (!lines.length || checkoutLocked) {
      var container = document.getElementById("paypal-button-container");
      if (container && !checkoutLocked) container.innerHTML = "";
      buttonsRendered = false;
      if (!lines.length) setStatus("");
      return;
    }
    if (!buttonsRendered) setupPayPal();
  }

  function readThanks() {
    try {
      var info = JSON.parse(sessionStorage.getItem(THANKS_KEY) || "null");
      if (!info || typeof info !== "object") return null;
      if (info.status !== "COMPLETED" && info.status !== "PENDING") return null;
      if (info.savedAt && Date.now() - info.savedAt > 24 * 60 * 60 * 1000) {
        sessionStorage.removeItem(THANKS_KEY);
        return null;
      }
      return info;
    } catch (e) {
      return null;
    }
  }

  function renderThanks() {
    var root = document.getElementById("thanks-root");
    if (!root) return;
    var info = readThanks();
    root.innerHTML = "";
    if (!info) {
      root.appendChild(el("p", { class: "lede", text: "No recent order was found in this browser. If you completed a payment, Samuel will email the PDFs to the address entered at checkout." }));
      var fallback = el("div", { class: "actions" });
      fallback.appendChild(el("a", { class: "btn", href: shopPublic() ? shopHref() : contactHref(), text: shopPublic() ? "Return to the shop" : "Contact Samuel" }));
      root.appendChild(fallback);
      return;
    }
    if (info.status === "PENDING") {
      root.appendChild(el("p", { class: "lede", text: "Payment is pending. Samuel will email the PDFs once the payment clears. Please don't pay again." }));
    } else if (info.email) {
      root.appendChild(el("p", { class: "lede", text: "Thank you for your order. Samuel will email the PDFs to " + info.email + ", usually within a day." }));
    } else {
      root.appendChild(el("p", { class: "lede", text: "Thank you for your order. Samuel will email the PDFs to the email address entered at checkout, usually within a day. If you do not receive them, contact Samuel with the transaction ID below." }));
    }
    if (info.captureId) {
      root.appendChild(el("p", { class: "caption", text: "PayPal transaction " + info.captureId }));
    }
    if (info.invoiceId) {
      root.appendChild(el("p", { class: "caption", text: "Invoice " + info.invoiceId }));
    }
    if (info.orderId) {
      root.appendChild(el("p", { class: "caption", text: "PayPal order " + info.orderId }));
    }
    var actions = el("div", { class: "actions" });
    actions.appendChild(el("a", { class: "btn", href: contactHref(), text: "Contact Samuel" }));
    if (shopPublic()) actions.appendChild(el("a", { class: "btn btn-ghost", href: shopHref(), text: "Return to the shop" }));
    root.appendChild(actions);
  }

  function loadCatalog() {
    return Cart.loadCatalog().then(function (data) {
      catalog = validateCatalog(data);
      Cart.setCatalog(catalog);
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
    renderCart();
    syncPayPal();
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
    showComingSoon(page === "cart" ? "cart-root" : "shop-catalog");
    return;
  }

  var coming = document.getElementById("shop-coming-soon");
  if (coming) coming.hidden = true;
  var catalogRoot = document.getElementById("shop-catalog");
  if (catalogRoot) catalogRoot.hidden = false;

  loadCatalog().then(function () {
    if (page === "shop") {
      renderShop();
      revealNew();
      window.addEventListener("storage", function () { renderShop(); revealNew(); });
      window.addEventListener("pageshow", function () { renderShop(); revealNew(); });
    } else if (page === "cart") {
      renderCart();
      setupPayPal();
      window.addEventListener("storage", refreshCartPage);
      window.addEventListener("pageshow", refreshCartPage);
      window.addEventListener("metzger-cart-changed", function () {
        if (!paying) {
          renderCart();
          syncPayPal();
        }
      });
    }
  }).catch(function () {
    var target = document.getElementById("shop-catalog") || document.getElementById("cart-root");
    if (target) target.appendChild(el("p", { class: "lede", text: "The shop catalog could not be loaded. Please try again later." }));
  });
})();
