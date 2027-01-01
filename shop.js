/* metzgermusic.com — sheet music shop. Prices on this page are display-only; PayPal is authoritative. */
(function () {
  var catalog = null;

  function formatPrice(n) {
    var value = Number(n);
    return "$" + (value % 1 === 0 ? String(value) : value.toFixed(2));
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

  function setPanel(id, visible) {
    var node = document.getElementById(id);
    if (node) node.hidden = !visible;
  }

  function showLoading() {
    setPanel("shop-loading", true);
    setPanel("shop-coming-soon", false);
    setPanel("shop-error", false);
    setPanel("shop-catalog", false);
    setPanel("shop-lede", false);
  }

  function showComingSoon() {
    setPanel("shop-loading", false);
    setPanel("shop-coming-soon", true);
    setPanel("shop-error", false);
    setPanel("shop-catalog", false);
    setPanel("shop-lede", false);
  }

  function showError() {
    setPanel("shop-loading", false);
    setPanel("shop-coming-soon", false);
    setPanel("shop-error", true);
    setPanel("shop-catalog", false);
    setPanel("shop-lede", false);
  }

  function unavailableIds(items) {
    var gate = window.MetzgerShopGate;
    var blocked = {};
    var seen = {};
    (items || []).forEach(function (item) {
      var key = gate.paymentKey(item.paymentUrl);
      if (!key) {
        blocked[item.id] = true;
        return;
      }
      if (seen[key]) {
        blocked[item.id] = true;
        blocked[seen[key]] = true;
        return;
      }
      seen[key] = item.id;
    });
    return blocked;
  }

  function renderShop() {
    var root = document.getElementById("shop-catalog");
    if (!root || !catalog || !Array.isArray(catalog.items)) return;
    root.innerHTML = "";
    var blocked = unavailableIds(catalog.items);
    var groups = [];
    catalog.items.forEach(function (item) {
      var group = item.group || "Sheet Music";
      if (groups.indexOf(group) === -1) groups.push(group);
    });
    groups.forEach(function (group) {
      var section = el("section", { class: "wrap shop-group-block" });
      section.appendChild(el("h2", { class: "shop-group", text: group }));
      var list = el("div", { class: "items" });
      catalog.items.filter(function (item) {
        return (item.group || "Sheet Music") === group;
      }).forEach(function (item) {
        var card = renderItem(item, blocked[item.id]);
        if (card) list.appendChild(card);
      });
      section.appendChild(list);
      root.appendChild(section);
    });
    if (location.hash) {
      var target = document.getElementById(location.hash.slice(1));
      if (target && target.scrollIntoView) target.scrollIntoView();
    }
  }

  function renderItem(item, unavailable) {
    var gate = window.MetzgerShopGate;
    if (!gate || !item || !Array.isArray(item.versions) || !item.versions.length) return null;
    var article = el("article", { class: "item shop-item reveal", id: item.id });
    var body = el("div", { class: "item-body" });
    body.appendChild(el("h3", { text: item.title }));
    if (item.credits) body.appendChild(el("p", { class: "meta", text: item.credits }));
    if (item.description) body.appendChild(el("p", { class: "shop-copy", text: item.description }));
    if (item.id === "carnival-of-the-animals") {
      body.appendChild(el("p", { class: "shop-copy", text: "This is Transcriptions for the Symphonic Organ, Vol. 2." }));
    }
    if (item.copyright) body.appendChild(el("p", { class: "shop-copyright", text: item.copyright }));
    var versions = el("div", { class: "shop-versions" });
    item.versions.forEach(function (version) {
      if (!version || !gate.validPrice(version.price) || !version.label) return;
      var row = el("div", { class: "shop-version" });
      row.appendChild(el("span", { class: "shop-version-label", text: version.label }));
      var price = el("span", { class: "price", text: formatPrice(version.price) + " " });
      price.appendChild(el("span", { class: "price-note", text: "PDF" }));
      row.appendChild(price);
      versions.appendChild(row);
    });
    if (!versions.childNodes.length) return null;
    body.appendChild(versions);
    var note = item.versions.length > 1
      ? "Choose the version on PayPal’s page. After payment, Samuel emails the PDF, usually within 24–48 hours."
      : "After payment, Samuel emails the PDF, usually within 24–48 hours.";
    body.appendChild(el("p", { class: "shop-copy", text: note }));
    var paymentUrl = unavailable ? "" : gate.normalizedPaymentUrl(item.paymentUrl);
    if (paymentUrl) {
      var actions = el("div", { class: "actions" });
      var buy = el("a", {
        class: "btn",
        href: paymentUrl,
        target: "_blank",
        rel: "noopener",
        "aria-label": "Buy on PayPal: " + item.title + " (opens in a new tab)"
      });
      buy.appendChild(document.createTextNode("Buy on PayPal"));
      buy.appendChild(el("span", { class: "shop-new-tab", text: " (opens in a new tab)" }));
      actions.appendChild(buy);
      body.appendChild(actions);
    } else {
      body.appendChild(el("p", { class: "shop-unavailable", text: "This title is not available yet." }));
    }
    article.appendChild(body);
    return article;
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

  if (document.body.getAttribute("data-shop-page") !== "shop") return;

  showLoading();
  var load = window.MetzgerShopGate && (window.MetzgerShopGate.initialLoad || window.MetzgerShopGate.load());
  if (!load) {
    showError();
    return;
  }
  load.then(function (result) {
    try {
      if (!result || result.error) {
        showError();
        return;
      }
      if (result.catalog && result.catalog.shopEnabled === true && !window.MetzgerShopGate.catalogValid(result.catalog)) {
        showError();
        return;
      }
      if (!result.open) {
        showComingSoon();
        return;
      }
      catalog = result.catalog;
      setPanel("shop-loading", false);
      setPanel("shop-coming-soon", false);
      setPanel("shop-error", false);
      setPanel("shop-catalog", true);
      setPanel("shop-lede", true);
      renderShop();
      revealNew();
    } catch (e) {
      showError();
    }
  }).catch(showError);
})();
