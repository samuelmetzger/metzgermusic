/* Show the shop only when shopEnabled is true and every title has a PayPal payment URL. */
(function () {
  function catalogUrl() {
    var scripts = document.getElementsByTagName("script");
    for (var i = 0; i < scripts.length; i++) {
      var src = scripts[i].getAttribute("src") || "";
      if (src.indexOf("shop/gate.js") !== -1) {
        return src.replace(/shop\/gate\.js.*$/, "shop/catalog.json");
      }
    }
    return "shop/catalog.json";
  }

  function validPaymentUrl(value) {
    try {
      var url = new URL(String(value || ""));
      return url.protocol === "https:" && url.hostname === "www.paypal.com";
    } catch (e) {
      return false;
    }
  }

  function shopReady(catalog) {
    if (!catalog || catalog.shopEnabled !== true || !Array.isArray(catalog.items) || !catalog.items.length) {
      return false;
    }
    return catalog.items.every(function (item) {
      return item && validPaymentUrl(item.paymentUrl);
    });
  }

  function applyNav(ready) {
    window.METZGER_SHOP_PUBLIC = ready;
    if (ready) document.documentElement.classList.add("shop-live");
    else document.documentElement.classList.remove("shop-live");
    document.querySelectorAll("[data-shop-nav]").forEach(function (el) {
      el.hidden = !ready;
    });
  }

  window.MetzgerShopGate = {
    validPaymentUrl: validPaymentUrl,
    shopReady: shopReady,
    applyNav: applyNav,
    load: function () {
      return fetch(catalogUrl(), { cache: "no-store" }).then(function (res) {
        if (!res.ok) throw new Error("Catalog could not be loaded");
        return res.json();
      }).then(function (catalog) {
        var ready = shopReady(catalog);
        applyNav(ready);
        return { catalog: catalog, ready: ready };
      }).catch(function () {
        applyNav(false);
        return { catalog: null, ready: false };
      });
    }
  };

  applyNav(false);
  window.MetzgerShopGate.load();
})();
