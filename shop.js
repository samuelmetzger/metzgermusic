/* metzgermusic.com — sheet music shop and cart. Catalog prices are the only prices used. */
(function () {
  var CART_KEY = "metzgermusic-shop-cart";
  var THANKS_KEY = "metzgermusic-shop-thanks";
  var MAX_QTY = 20;
  var catalog = null;
  var config = window.METZGER_SHOP_CONFIG || { paypalClientId: "", currency: "USD" };

  function money(n) {
    return (Math.round(Number(n) * 100) / 100).toFixed(2);
  }

  function formatPrice(n) {
    var value = Number(n);
    return "$" + (value % 1 === 0 ? String(value) : money(value));
  }

  function readCart() {
    try {
      var raw = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter(function (line) {
        return line && typeof line.id === "string" && typeof line.versionId === "string";
      }).map(function (line) {
        var qty = parseInt(line.qty, 10);
        if (!qty || qty < 1) qty = 1;
        if (qty > MAX_QTY) qty = MAX_QTY;
        return { id: line.id, versionId: line.versionId, qty: qty };
      });
    } catch (e) {
      return [];
    }
  }

  function writeCart(cart) {
    localStorage.setItem(CART_KEY, JSON.stringify(cart));
    if (window.MetzgerCartBadge && window.MetzgerCartBadge.refresh) window.MetzgerCartBadge.refresh();
  }

  function findItem(id) {
    if (!catalog) return null;
    for (var i = 0; i < catalog.items.length; i++) {
      if (catalog.items[i].id === id) return catalog.items[i];
    }
    return null;
  }

  function findVersion(item, versionId) {
    if (!item || !item.versions) return null;
    for (var i = 0; i < item.versions.length; i++) {
      if (item.versions[i].id === versionId) return item.versions[i];
    }
    return null;
  }

  function resolvedCart() {
    var lines = [];
    readCart().forEach(function (line) {
      var item = findItem(line.id);
      var version = findVersion(item, line.versionId);
      if (!item || !version) return;
      var price = Number(version.price);
      if (!isFinite(price) || price < 0) return;
      lines.push({
        id: item.id,
        versionId: version.id,
        title: item.title,
        versionLabel: version.label,
        credits: item.credits || "",
        qty: line.qty,
        price: price,
        lineTotal: price * line.qty
      });
    });
    return lines;
  }

  function cartTotal(lines) {
    return (lines || resolvedCart()).reduce(function (sum, line) {
      return sum + line.lineTotal;
    }, 0);
  }

  function clip(text, max) {
    text = String(text || "");
    return text.length > max ? text.slice(0, max - 1) + "…" : text;
  }

  function buildPayPalOrder() {
    var currency = config.currency || "USD";
    var lines = resolvedCart();
    if (!lines.length) throw new Error("Cart is empty");
    var items = lines.map(function (line) {
      return {
        name: clip(line.title + " — " + line.versionLabel, 127),
        description: clip(line.credits || line.title, 127),
        sku: clip(line.id + ":" + line.versionId, 127),
        unit_amount: { currency_code: currency, value: money(line.price) },
        quantity: String(line.qty),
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
        amount: {
          currency_code: currency,
          value: total,
          breakdown: {
            item_total: { currency_code: currency, value: total }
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

  function addToCart(id, versionId) {
    var item = findItem(id);
    var version = findVersion(item, versionId);
    if (!item || !version) return;
    var cart = readCart();
    var found = null;
    cart.forEach(function (line) {
      if (line.id === id && line.versionId === versionId) found = line;
    });
    if (found) found.qty = Math.min(MAX_QTY, found.qty + 1);
    else cart.push({ id: id, versionId: versionId, qty: 1 });
    writeCart(cart);
  }

  function removeFromCart(id, versionId) {
    writeCart(readCart().filter(function (line) {
      return !(line.id === id && line.versionId === versionId);
    }));
  }

  function clearCart() {
    writeCart([]);
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (key) {
      if (key === "text") node.textContent = attrs[key];
      else if (key === "html") node.innerHTML = attrs[key];
      else if (attrs[key] !== undefined && attrs[key] !== null) node.setAttribute(key, attrs[key]);
    });
    (children || []).forEach(function (child) {
      if (child) node.appendChild(child);
    });
    return node;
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
  }

  function renderItem(item) {
    var article = el("article", { class: "item shop-item reveal", id: item.id });
    if (item.previewImage) {
      article.classList.remove("shop-item");
      article.appendChild(el("img", {
        class: "plate item-cover",
        src: item.previewImage,
        alt: item.title,
        loading: "lazy"
      }));
    }
    var body = el("div", { class: "item-body" });
    body.appendChild(el("h2", { text: item.title }));
    if (item.credits) body.appendChild(el("p", { class: "meta", text: item.credits }));
    if (item.description) body.appendChild(el("p", { class: "shop-copy", text: item.description }));
    if (item.copyright) body.appendChild(el("p", { class: "shop-copyright", text: item.copyright }));
    if (item.youtube) {
      var yt = el("p", { class: "shop-copy" });
      yt.appendChild(el("a", { href: item.youtube, target: "_blank", rel: "noopener", text: "Watch on YouTube" }));
      body.appendChild(yt);
    }
    var versions = el("div", { class: "shop-versions" });
    (item.versions || []).forEach(function (version) {
      var row = el("div", { class: "shop-version" });
      row.appendChild(el("span", { class: "shop-version-label", text: version.label }));
      row.appendChild(el("span", { class: "price", text: formatPrice(version.price) + " " }));
      var note = el("span", { class: "price-note", text: "PDF" });
      row.querySelector(".price").appendChild(note);
      var btn = el("button", {
        class: "btn",
        type: "button",
        text: "Add to cart"
      });
      btn.addEventListener("click", function () {
        addToCart(item.id, version.id);
        btn.textContent = "Added";
        setTimeout(function () { btn.textContent = "Add to cart"; }, 1200);
      });
      row.appendChild(btn);
      versions.appendChild(row);
    });
    body.appendChild(versions);
    article.appendChild(body);
    return article;
  }

  function renderCart() {
    var root = document.getElementById("cart-root");
    if (!root) return;
    var lines = resolvedCart();
    root.innerHTML = "";
    if (!lines.length) {
      root.appendChild(el("p", { class: "lede", text: "Your cart is empty." }));
      var emptyActions = el("div", { class: "actions" });
      emptyActions.appendChild(el("a", { class: "btn", href: "shop.html", text: "Browse the shop" }));
      root.appendChild(emptyActions);
      var payEmpty = document.getElementById("paypal-wrap");
      if (payEmpty) payEmpty.hidden = true;
      return;
    }
    var list = el("ul", { class: "price-list cart-list" });
    lines.forEach(function (line) {
      var li = el("li", { class: "cart-line" });
      var info = el("div", { class: "cart-line-info" });
      info.appendChild(el("span", { class: "cart-line-title", text: line.title }));
      info.appendChild(el("span", { class: "cart-line-version", text: line.versionLabel + (line.qty > 1 ? " × " + line.qty : "") }));
      li.appendChild(info);
      var right = el("div", { class: "cart-line-side" });
      right.appendChild(el("span", { class: "price", text: formatPrice(line.lineTotal) }));
      var remove = el("button", { class: "btn btn-ghost", type: "button", text: "Remove" });
      remove.addEventListener("click", function () {
        removeFromCart(line.id, line.versionId);
        renderCart();
        setupPayPal();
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
  }

  function setStatus(text, state) {
    var status = document.getElementById("checkout-status");
    if (!status) return;
    if (state) status.setAttribute("data-state", state);
    else status.removeAttribute("data-state");
    status.textContent = text || "";
  }

  function placeholderClientId(id) {
    return !id || id === "YOUR_SANDBOX_CLIENT_ID" || /^YOUR_/i.test(id);
  }

  function loadPayPal() {
    return new Promise(function (resolve, reject) {
      if (window.paypal && window.paypal.Buttons) return resolve(window.paypal);
      var existing = document.getElementById("paypal-sdk");
      if (existing) {
        existing.addEventListener("load", function () { resolve(window.paypal); });
        existing.addEventListener("error", reject);
        return;
      }
      var script = document.createElement("script");
      script.id = "paypal-sdk";
      script.src = "https://www.paypal.com/sdk/js?client-id=" + encodeURIComponent(config.paypalClientId) +
        "&currency=" + encodeURIComponent(config.currency || "USD") +
        "&intent=capture&components=buttons";
      script.onload = function () { resolve(window.paypal); };
      script.onerror = function () { reject(new Error("PayPal could not be loaded")); };
      document.head.appendChild(script);
    });
  }

  function payerEmail(details) {
    if (!details) return "";
    if (details.payer && details.payer.email_address) return details.payer.email_address;
    if (details.payment_source && details.payment_source.paypal && details.payment_source.paypal.email_address) {
      return details.payment_source.paypal.email_address;
    }
    return "";
  }

  var paypalRenderedFor = "";

  function setupPayPal() {
    var container = document.getElementById("paypal-button-container");
    if (!container) return;
    var lines = resolvedCart();
    container.innerHTML = "";
    paypalRenderedFor = "";
    if (!lines.length) return;
    if (placeholderClientId(config.paypalClientId)) {
      setStatus("Checkout is not available yet. Please use the contact page to order, or try again later.");
      return;
    }
    setStatus("");
    loadPayPal().then(function (paypal) {
      if (!paypal || !paypal.Buttons) throw new Error("PayPal buttons are unavailable");
      var snapshot = JSON.stringify(buildPayPalOrder());
      paypalRenderedFor = snapshot;
      return paypal.Buttons({
        style: { layout: "vertical", color: "gold", shape: "rect", label: "paypal" },
        createOrder: function (data, actions) {
          var order = buildPayPalOrder();
          window.MetzgerShop.lastOrder = order;
          return actions.order.create(order);
        },
        onApprove: function (data, actions) {
          setStatus("Completing payment…");
          return actions.order.capture().then(function (details) {
            var email = payerEmail(details);
            sessionStorage.setItem(THANKS_KEY, JSON.stringify({
              email: email,
              orderId: details.id || data.orderID || "",
              total: money(cartTotal())
            }));
            clearCart();
            window.location.href = "shop-thanks.html";
          });
        },
        onCancel: function () {
          setStatus("Payment was cancelled. Your cart is unchanged.");
        },
        onError: function () {
          setStatus("PayPal could not complete the payment. Please try again.");
        }
      }).render("#paypal-button-container");
    }).catch(function () {
      setStatus("PayPal could not be loaded. Please try again in a few minutes.");
    });
  }

  function renderThanks() {
    var root = document.getElementById("thanks-root");
    if (!root) return;
    var info = {};
    try { info = JSON.parse(sessionStorage.getItem(THANKS_KEY) || "{}"); } catch (e) { info = {}; }
    var emailNote = info.email
      ? "Samuel will email the PDFs to " + info.email + ", usually within a day."
      : "Samuel will email the PDFs to your PayPal email address, usually within a day.";
    root.innerHTML = "";
    root.appendChild(el("p", { class: "lede", text: "Thank you for your order. " + emailNote }));
    if (info.orderId) {
      root.appendChild(el("p", { class: "caption", text: "PayPal order " + info.orderId }));
    }
    var actions = el("div", { class: "actions" });
    actions.appendChild(el("a", { class: "btn", href: "shop.html", text: "Return to the shop" }));
    root.appendChild(actions);
  }

  function loadCatalog() {
    return fetch("shop/catalog.json", { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("Catalog could not be loaded");
      return res.json();
    }).then(function (data) {
      catalog = data;
      if (!catalog.items) catalog.items = [];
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

  window.MetzgerShop = {
    readCart: readCart,
    addToCart: addToCart,
    removeFromCart: removeFromCart,
    clearCart: clearCart,
    resolvedCart: resolvedCart,
    cartTotal: cartTotal,
    buildPayPalOrder: buildPayPalOrder,
    getCatalog: function () { return catalog; },
    lastOrder: null
  };

  var page = document.body.getAttribute("data-shop-page");
  if (!page) return;

  if (page === "thanks") {
    renderThanks();
    return;
  }

  loadCatalog().then(function () {
    if (page === "shop") {
      renderShop();
      revealNew();
    } else if (page === "cart") {
      renderCart();
      setupPayPal();
    }
  }).catch(function () {
    var target = document.getElementById("shop-catalog") || document.getElementById("cart-root");
    if (target) target.appendChild(el("p", { class: "lede", text: "The shop catalog could not be loaded. Please try again later." }));
  });
})();
