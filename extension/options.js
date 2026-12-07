/* CS2 Analyst extension (S26): settings page — the app address the button opens, and the peak ELO switches. */
(function () {
  "use strict";
  // chrome.* with callbacks works in Chrome and Firefox (Firefox's browser.* takes promises only).
  var api = chrome;
  var input = document.getElementById("appUrl");
  var status = document.getElementById("status");
  var open = document.getElementById("open");

  document.documentElement.lang = api.i18n.getUILanguage().toLowerCase().indexOf("pl") === 0 ? "pl" : "en";
  document.querySelectorAll("[data-i18n]").forEach(function (el) {
    var text = api.i18n.getMessage(el.getAttribute("data-i18n"));
    if (text) el.textContent = text;
  });
  input.placeholder = CS2A.DEFAULT_APP_URL;

  function show(url) {
    input.value = url;
    open.href = url;
  }

  api.storage.sync.get({ appUrl: CS2A.DEFAULT_APP_URL }, function (items) {
    show((items && items.appUrl) || CS2A.DEFAULT_APP_URL);
  });

  // Peak ELO switches apply at once (the content script listens for storage changes).
  ["eloPanel", "eloInline"].forEach(function (key) {
    var box = document.getElementById(key);
    var defaults = {};
    defaults[key] = true;
    api.storage.sync.get(defaults, function (items) {
      box.checked = !items || items[key] !== false;
    });
    box.addEventListener("change", function () {
      var o = {};
      o[key] = box.checked;
      api.storage.sync.set(o);
    });
  });

  var peakInput = document.getElementById("peakCacheUrl");
  api.storage.sync.get({ peakCacheUrl: "" }, function (items) {
    peakInput.value = (items && items.peakCacheUrl) || "";
  });

  document.getElementById("form").addEventListener("submit", function (e) {
    e.preventDefault();
    var url = CS2A.normalizeAppUrl(input.value);
    if (!url) {
      status.className = "error";
      status.textContent = api.i18n.getMessage("optionsInvalid");
      return;
    }
    // Empty = the project's Worker, "off" = no shared cache; otherwise https (http only for localhost while testing a Worker).
    var raw = peakInput.value.trim();
    var peak = !raw ? "" : raw.toLowerCase() === "off" ? "off" : CS2A_ELO.normalizeSharedUrl(raw);
    if (peak === null) {
      status.className = "error";
      status.textContent = api.i18n.getMessage("optionsPeakCacheInvalid");
      return;
    }
    api.storage.sync.set({ appUrl: url, peakCacheUrl: peak }, function () {
      peakInput.value = peak;
      show(url);
      status.className = "ok";
      status.textContent = api.i18n.getMessage("optionsSaved");
    });
  });
})();
