/*
  Shared JavaScript for the whole site.
  Used by: index.html, search.html, and every public page added later.

  HOW TO LOAD
  Load config.js, then this file in the <head> as normal blocking scripts:
    <script src="config.js"></script>
    <script src="site.js"></script>
  Loading it in the head applies the saved theme before the page is painted, so there is no flash.
  Everything else starts once the page has finished parsing.

  WHAT IT DOES ON ITS OWN (when the matching elements exist on the page)
  - Theme toggle:      #themeToggle                 (saves the choice in the browser)
  - Footer brand line: #footerBrand                 (shown only when businessName is set)
  - Page title:        <meta name="brand-title" content="{name} | Page title">
                       {name} is replaced by businessName when it is set. Without a name the <title> is left alone.
  - Buy / Rent bar:    .mode buttons with data-mode="sale" or "rent", the price <select name="price"> inside .topbar,
                       and every <input type="hidden" name="for">. The starting mode and price come from the page address.
  - Contact buttons:   #callBtn, #waBtn, #contactNumber, #contactEmpty
  - Pointer background: a restrained light reflection follows a mouse or pen over the hero or inner-page header.

  WHAT IT OFFERS TO PAGE SCRIPTS: window.Realty (config, element helpers, formatting, listing helpers, contact links).

  CONFIGURATION RULES
  REALTY_CONFIG holds public values only. Never put passwords, API tokens or other secrets in it.
  Empty values hide the related element on the public page. No placeholder text is ever shown to visitors.
*/
(function () {
  "use strict";

  var root = document.documentElement;

  /* ---------------------------------------------------------------- Theme
     Applied immediately, before the body exists. */
  try {
    var savedTheme = localStorage.getItem("theme");
    if (savedTheme === "dark" || savedTheme === "light") root.setAttribute("data-theme", savedTheme);
  } catch (e) { /* storage can be blocked; the page still works */ }

  /* --------------------------------------------------------------- Config */
  function config() { return window.REALTY_CONFIG || {}; }
  function businessName() { return String(config().businessName || "").trim(); }

  /* -------------------------------------------------------------- Helpers */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function svg(paths, cls) {
    var ns = "http://www.w3.org/2000/svg";
    var s = document.createElementNS(ns, "svg");
    s.setAttribute("viewBox", "0 0 24 24");
    s.setAttribute("class", "icon" + (cls ? " " + cls : ""));
    s.setAttribute("aria-hidden", "true");
    paths.forEach(function (d) {
      var p = document.createElementNS(ns, "path");
      p.setAttribute("d", d);
      s.appendChild(p);
    });
    return s;
  }

  var ICON = {
    pin: ["M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21z", "M12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z"],
    bed: ["M3 19V8M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6", "M7 12h.01"],
    bath: ["M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z", "M6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2"],
    area: ["M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"],
    arrow: ["M5 12h14M13 6l6 6-6 6"],
    upright: ["M7 17 17 7M8 7h9v9"]
  };

  function has(v) { return v != null && v !== ""; }
  function digits(s) { return String(s == null ? "" : s).replace(/\D/g, ""); }

  /* ----------------------------------------------------------- Formatting */
  function inr(n) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
  }
  function number(n) { return new Intl.NumberFormat("en-IN").format(n); }

  /* ----------------------------------------------------------- Price bands
     Values are "min-max" in rupees. The upper bound is exclusive and a missing bound means no limit. */
  var PRICE = {
    sale: [
      ["", "Any price"],
      ["0-2500000", "Under ₹25 lakh"],
      ["2500000-5000000", "₹25 lakh to ₹50 lakh"],
      ["5000000-10000000", "₹50 lakh to ₹1 crore"],
      ["10000000-20000000", "₹1 crore to ₹2 crore"],
      ["20000000-50000000", "₹2 crore to ₹5 crore"],
      ["50000000-", "Above ₹5 crore"]
    ],
    rent: [
      ["", "Any rent per month"],
      ["0-10000", "Under ₹10,000"],
      ["10000-25000", "₹10,000 to ₹25,000"],
      ["25000-50000", "₹25,000 to ₹50,000"],
      ["50000-100000", "₹50,000 to ₹1 lakh"],
      ["100000-", "Above ₹1 lakh"]
    ]
  };

  /* "min-max" string to [min, max], or null when empty or invalid */
  function parseRange(s) {
    if (!s) return null;
    var a = String(s).split("-");
    var lo = a[0] === "" ? 0 : Number(a[0]);
    var hi = (a[1] == null || a[1] === "") ? Infinity : Number(a[1]);
    if (isNaN(lo) || isNaN(hi)) return null;
    return [lo, hi];
  }

  /* -------------------------------------------------------------- Listings */
  var CATEGORY_LABEL = { home: "Home or apartment", commercial: "Commercial", plot: "Plot", agricultural: "Agricultural land" };

  /* A listing is shown publicly only when it has the basics and is published (or has no status field). */
  function isPublic(l) {
    return !!l && l.id != null && !!l.title && typeof l.price === "number" &&
      (l.status == null || l.status === "published");
  }
  function publicListings() {
    var all = config().listings;
    return Array.isArray(all) ? all.filter(isPublic) : [];
  }

  function listingHref(l) { return "property.html?id=" + encodeURIComponent(l.id); }

  /* Full street address, shown publicly */
  function listingAddress(l) {
    return [l.address, l.locality, l.city, l.state].filter(has).join(", ");
  }

  /* Facts with an icon, for cards that show icon columns. At most three. */
  function listingStats(l) {
    var out = [];
    if (has(l.bedrooms)) out.push({ icon: ICON.bed, text: l.bedrooms + (Number(l.bedrooms) === 1 ? " Bed" : " Beds") });
    if (has(l.bathrooms)) out.push({ icon: ICON.bath, text: l.bathrooms + (Number(l.bathrooms) === 1 ? " Bath" : " Baths") });
    if (has(l.areaSqft)) out.push({ icon: ICON.area, text: number(l.areaSqft) + " sq ft" });
    if (has(l.plotDimensions)) out.push({ icon: ICON.area, text: l.plotDimensions });
    return out.slice(0, 3);
  }

  /* One line of facts for list cards, for example "3 Beds  ·  2 Baths  ·  1,260 sq ft" */
  function listingMeta(l) {
    var out = [];
    if (has(l.commercialSubtype)) out.push(l.commercialSubtype);
    if (has(l.bedrooms)) out.push(l.bedrooms + (Number(l.bedrooms) === 1 ? " Bed" : " Beds"));
    if (has(l.bathrooms)) out.push(l.bathrooms + (Number(l.bathrooms) === 1 ? " Bath" : " Baths"));
    if (has(l.areaSqft)) out.push(number(l.areaSqft) + " sq ft");
    if (has(l.plotDimensions)) out.push(l.plotDimensions);
    return out.join("  ·  ");
  }

  /* Price element, with "per month" added for rentals */
  function priceNode(l, tag, cls) {
    var p = el(tag, cls, inr(l.price));
    if (l.listingType === "rent") p.appendChild(el("small", null, " per month"));
    return p;
  }

  /* Property tile used in the homepage grid and in search results.
     opts.headingLevel: 2 or 3 (default 3).  opts.badges: add For sale / For rent and category labels on the photo. */
  function listingCard(l, opts) {
    opts = opts || {};
    var a = el("a", "tile");
    a.href = listingHref(l);

    var photo = el("div", "tile-photo");
    if (l.photoUrl) {
      var img = document.createElement("img");
      img.src = l.photoUrl;
      img.alt = l.photoAlt || "";
      img.loading = "lazy";
      img.decoding = "async";
      photo.appendChild(img);
    }
    if (opts.badges) {
      var badges = el("div", "badges");
      badges.appendChild(el("span", "badge", l.listingType === "rent" ? "For rent" : "For sale"));
      if (CATEGORY_LABEL[l.category]) badges.appendChild(el("span", "badge", CATEGORY_LABEL[l.category]));
      photo.appendChild(badges);
    }
    a.appendChild(photo);

    var body = el("div", "tile-body");
    body.appendChild(el("h" + (opts.headingLevel === 2 ? 2 : 3), "tile-title", l.title));
    var addr = listingAddress(l);
    if (addr) body.appendChild(el("p", "tile-addr", addr));
    body.appendChild(priceNode(l, "p", "tile-price"));
    var meta = listingMeta(l);
    if (meta) body.appendChild(el("p", "tile-meta", meta));
    a.appendChild(body);
    return a;
  }

  /* --------------------------------------------------------------- Contact
     The phone and WhatsApp numbers come from REALTY_CONFIG and are public contact details. */
  function telHref() {
    var raw = String(config().phone || "").trim();
    if (!digits(raw)) return "";
    return "tel:" + (raw.charAt(0) === "+" ? "+" : "") + digits(raw);
  }
  function whatsappHref(message) {
    var n = digits(config().whatsapp);
    if (!n) return "";
    return "https://wa.me/" + n + (message ? "?text=" + encodeURIComponent(message) : "");
  }

  /* --------------------------------------------------------- Initialisers */
  var currentMode = "sale";

  function initTheme() {
    var btn = document.getElementById("themeToggle");
    if (!btn) return;
    var transition;
    var requestedTheme = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    function label() {
      btn.setAttribute("aria-label", root.getAttribute("data-theme") === "dark" ? "Switch to light theme" : "Switch to dark theme");
    }
    btn.addEventListener("click", function () {
      var next = requestedTheme === "dark" ? "light" : "dark";
      requestedTheme = next;
      function applyTheme() {
        root.setAttribute("data-theme", next);
        try { localStorage.setItem("theme", next); } catch (e) { /* ignore */ }
        label();
      }
      if (transition) transition.skipTransition();
      if (!document.startViewTransition || reducedMotion.matches) {
        applyTheme();
        return;
      }
      var rect = btn.getBoundingClientRect();
      var x = rect.left + rect.width / 2;
      var y = rect.top + rect.height / 2;
      var radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      root.style.setProperty("--theme-x", x + "px");
      root.style.setProperty("--theme-y", y + "px");
      root.style.setProperty("--theme-radius", radius + "px");
      var current = document.startViewTransition(applyTheme);
      transition = current;
      current.ready.catch(function () { /* A newer transition may replace this one. */ });
      current.finished.catch(function () {}).then(function () {
        if (transition === current) {
          transition = null;
          root.style.removeProperty("--theme-x");
          root.style.removeProperty("--theme-y");
          root.style.removeProperty("--theme-radius");
        }
      });
    });
    label();
  }

  function initBrand() {
    var name = businessName();
    var logoUrl = String(config().logoUrl || "").trim();
    var brandTagline = String(config().brandTagline || "").trim();
    var meta = document.querySelector('meta[name="brand-title"]');
    if (name && meta && meta.content) document.title = meta.content.replace("{name}", name);
    var header = document.querySelector("main .hero, body > header.band");
    var brandHost = document.querySelector("main .hero .topbar, body > header.band .topbar");
    if (header && name && logoUrl && !header.querySelector(".site-brand")) {
      var brand = document.createElement("a");
      brand.className = "site-brand";
      brand.href = "index.html";
      brand.setAttribute("aria-label", name + " home");
      var brandImage = document.createElement("img");
      brandImage.src = logoUrl;
      brandImage.alt = "";
      brandImage.width = 72;
      brandImage.height = 72;
      brandImage.decoding = "async";
      brandImage.onerror = function () { brandImage.hidden = true; };
      brand.appendChild(brandImage);
      var wordmark = document.createElement("span");
      wordmark.className = "site-brand-wordmark";
      var words = name.trim().split(/\s+/);
      var brandName = document.createElement("span");
      brandName.className = "site-brand-name";
      brandName.textContent = (words.shift() || name).toUpperCase();
      var brandSub = document.createElement("span");
      brandSub.className = "site-brand-sub";
      brandSub.textContent = words.join(" ").toUpperCase();
      wordmark.appendChild(brandName);
      if (brandSub.textContent) wordmark.appendChild(brandSub);
      brand.appendChild(wordmark);
      if (brandTagline) {
        var divider = document.createElement("span");
        divider.className = "site-brand-divider";
        divider.setAttribute("aria-hidden", "true");
        var tagline = document.createElement("span");
        tagline.className = "site-brand-tagline";
        tagline.textContent = brandTagline;
        brand.appendChild(divider);
        brand.appendChild(tagline);
      }
      var brandTarget = brandHost || header;
      brandTarget.insertBefore(brand, brandTarget.firstChild);
    }
    var fb = document.getElementById("footerBrand");
    if (fb && name) {
      fb.replaceChildren();
      if (logoUrl) {
        var logo = document.createElement("img");
        logo.className = "footer-brand-mark";
        logo.src = logoUrl;
        logo.alt = "";
        logo.loading = "lazy";
        logo.onerror = function () { logo.hidden = true; };
        fb.appendChild(logo);
      }
      fb.appendChild(document.createTextNode("© " + new Date().getFullYear() + " " + name));
      fb.hidden = false;
    }
    var faviconUrl = String(config().faviconUrl || "").trim();
    var favicon = document.querySelector('link[rel="icon"]');
    if (favicon && faviconUrl) {
      favicon.href = faviconUrl;
      if (/\.png(?:[?#]|$)/i.test(faviconUrl)) favicon.type = "image/png";
    }

    var legal = config().legal || {};
    [
      ["privacyLegalName", legal.legalName], ["privacyAddress", legal.registeredAddress],
      ["privacyEmail", legal.contactEmail], ["privacyEmailFollowup", legal.contactEmail], ["privacyRetention", legal.retentionPeriod],
      ["privacyHosting", legal.hostingProvider], ["termsLegalName", legal.legalName],
      ["termsAddress", legal.registeredAddress], ["termsContact", legal.contactEmail]
    ].forEach(function (pair) {
      var target = document.getElementById(pair[0]);
      var value = String(pair[1] || "").trim();
      if (target && value) {
        target.textContent = value;
        target.classList.remove("client-placeholder");
      }
    });
  }

  function initSearchBar() {
    var buttons = Array.prototype.slice.call(document.querySelectorAll(".mode[data-mode]"));
    var priceSel = document.querySelector('.topbar select[name="price"]');
    var forInputs = Array.prototype.slice.call(document.querySelectorAll('input[type="hidden"][name="for"]'));
    if (!buttons.length) return;

    var params = new URLSearchParams(window.location.search);

    function setMode(mode, keepPrice) {
      currentMode = mode === "rent" ? "rent" : "sale";
      forInputs.forEach(function (i) { i.value = currentMode; });
      buttons.forEach(function (b) {
        b.setAttribute("aria-pressed", b.getAttribute("data-mode") === currentMode ? "true" : "false");
      });
      if (priceSel) {
        priceSel.innerHTML = "";
        PRICE[currentMode].forEach(function (o) {
          var opt = document.createElement("option");
          opt.value = o[0];
          opt.textContent = o[1];
          priceSel.appendChild(opt);
        });
        if (keepPrice) priceSel.value = keepPrice;
      }
      document.dispatchEvent(new CustomEvent("realty:modechange", { detail: { mode: currentMode } }));
    }

    buttons.forEach(function (b) {
      b.addEventListener("click", function () {
        setMode(b.getAttribute("data-mode"));
        var form = document.getElementById("searchForm");
        if (form) form.requestSubmit();
      });
    });
    setMode(params.get("for") === "rent" ? "rent" : "sale", (params.get("price") || "").trim());
  }

  /* Native pickers handle selection, validation and keyboard use. */
  function initDropdowns() {
    if (!window.CSS) return;
    if (CSS.supports("(appearance: base-select) and selector(select::picker(select))")) {
      /* Give long search values a text box that can ellipsize before the arrow. */
      document.querySelectorAll(".field select").forEach(function (select) {
        var trigger = el("button");
        trigger.type = "button";
        trigger.appendChild(el("selectedcontent"));
        select.prepend(trigger);
      });
      return;
    }

    /* A pointer/touch fallback for browsers that only support popovers. */
    if (!HTMLElement.prototype.showPopover) return;

    root.classList.add("dropdown-popovers");
    var active, toggling;
    function control(target) {
      var label = target.closest("label");
      var select = target.closest("select") || (label && label.control);
      if (select && select.matches("select:enabled") && !select.multiple && select.size <= 1) return select;
    }

    document.addEventListener("pointerdown", function (event) {
      toggling = active && active === control(event.target);
    }, true);
    document.addEventListener("mousedown", function (event) {
      if (event.button === 0 && control(event.target)) event.preventDefault();
    });
    document.addEventListener("click", function (event) {
      var select = control(event.target);
      if (!select || !event.detail || event.defaultPrevented) return;
      event.preventDefault();
      if (toggling || active === select) return;
      openMenu(select);
    });

    function openMenu(select) {
      var menu = el("div", "dropdown-menu glass");
      menu.setAttribute("popover", "auto");
      menu.setAttribute("role", "listbox");
      var label = select.labels[0];
      var caption = label && (label.querySelector(".cap, .form-label") || label.firstChild);
      menu.setAttribute("aria-label", select.getAttribute("aria-label") || (caption && caption.textContent.trim()) || select.name);
      Array.from(select.options).forEach(function (option) {
        if (option.hidden) return;
        var row = el("button", "dropdown-option", option.label);
        row.type = "button";
        row.disabled = option.matches(":disabled");
        row.setAttribute("role", "option");
        row.setAttribute("aria-selected", String(option.selected));
        row.addEventListener("click", function () {
          menu.hidePopover();
          select.focus({ preventScroll: true });
          if (select.disabled || option.selected) return;
          select.selectedIndex = option.index;
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
        });
        menu.appendChild(row);
      });
      var choices = Array.from(menu.querySelectorAll("button:enabled"));
      if (!choices.length) return;

      function position() {
        var rect = select.getBoundingClientRect();
        var width = Math.min(window.innerWidth - 24, Math.max(rect.width, 240));
        var gap = select.closest(".field") ? 16 : 7;
        var above = rect.top - gap - 10;
        var below = window.innerHeight - rect.bottom - gap - 10;
        menu.style.width = width + "px";
        var up = below < menu.scrollHeight && above > below;
        menu.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) + "px";
        menu.style.maxHeight = Math.min(360, Math.max(above, below)) + "px";
        menu.style.top = (up ? rect.top - gap - menu.offsetHeight : rect.bottom + gap) + "px";
      }
      function dismiss(event) {
        if (event.target !== menu && menu.matches(":popover-open")) menu.hidePopover();
      }
      menu.addEventListener("keydown", function (event) {
        var i = choices.indexOf(document.activeElement);
        var next = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: choices.length - 1 }[event.key];
        if (typeof next === "number") {
          event.preventDefault();
          choices[Math.max(0, Math.min(next, choices.length - 1))].focus();
        } else if (event.key === "Tab" || event.key === "Escape") {
          if (event.key === "Escape") event.preventDefault();
          menu.hidePopover();
          select.focus({ preventScroll: true });
        }
      });
      menu.addEventListener("beforetoggle", function (event) {
        if (event.newState !== "closed") return;
        active = null;
        select.classList.remove("dropdown-open");
        window.removeEventListener("resize", position);
        window.removeEventListener("scroll", dismiss, true);
        window.setTimeout(function () { menu.remove(); }, 160);
      });
      (select.closest("dialog") || document.body).appendChild(menu);
      select.focus({ preventScroll: true });
      menu.showPopover();
      active = select;
      select.classList.add("dropdown-open");
      position();
      var current = menu.querySelector("[aria-selected=true]:enabled") || choices[0];
      current.focus({ preventScroll: true });
      menu.scrollTop = current.offsetTop - (menu.clientHeight - current.offsetHeight) / 2;
      window.addEventListener("resize", position);
      window.addEventListener("scroll", dismiss, true);
    }
  }

  function initHomeContactNavigation() {
    var contact = document.getElementById("contact");
    var contactLink = document.querySelector('.rail-link[href="#contact"]');
    var homeLink = document.querySelector('.rail-link[href="index.html"]');
    if (!contact || !contactLink || !homeLink) return;

    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    var navigating = false;
    var navigationTimer;
    var scheduled = false;

    function highlight(link) {
      [homeLink, contactLink].forEach(function (item) {
        if (item === link) item.setAttribute("aria-current", "location");
        else item.removeAttribute("aria-current");
      });
    }
    function update() {
      scheduled = false;
      if (navigating) return;
      var atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      var inContact = contact.getBoundingClientRect().top <= window.innerHeight * 0.65 || atBottom;
      highlight(inContact ? contactLink : homeLink);
    }
    function onScroll() {
      if (!scheduled) {
        scheduled = true;
        window.requestAnimationFrame(update);
      }
    }
    function finishNavigation() {
      window.clearTimeout(navigationTimer);
      navigating = false;
      update();
    }
    contactLink.addEventListener("click", function (event) {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigating = true;
      highlight(contactLink);
      if (window.location.hash !== "#contact") window.history.pushState(null, "", "#contact");
      contact.scrollIntoView({ behavior: reducedMotion.matches ? "instant" : "smooth", block: "start" });
      window.clearTimeout(navigationTimer);
      navigationTimer = window.setTimeout(finishNavigation, 1200);
    });
    homeLink.addEventListener("click", function (event) {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      navigating = true;
      highlight(homeLink);
      if (window.location.hash) window.history.pushState(null, "", window.location.pathname + window.location.search);
      window.scrollTo({ top: 0, behavior: reducedMotion.matches ? "instant" : "smooth" });
      window.clearTimeout(navigationTimer);
      navigationTimer = window.setTimeout(finishNavigation, 1200);
    });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("scrollend", function () { if (navigating) finishNavigation(); });
    update();
  }

  function initContact() {
    var call = document.getElementById("callBtn");
    var wa = document.getElementById("waBtn");
    var num = document.getElementById("contactNumber");
    var person = document.getElementById("contactPerson");
    var none = document.getElementById("contactEmpty");
    if (!call && !wa) return;

    if (person && String(config().contactName || "").trim()) {
      person.textContent = "Contact: " + String(config().contactName).trim();
      person.hidden = false;
    }

    var any = false;
    var tel = telHref();
    if (call && tel) {
      call.href = tel;
      call.hidden = false;
      any = true;
      if (num) {
        num.textContent = String(config().phone).trim();
        num.hidden = false;
      }
    }
    var link = whatsappHref(wa ? (wa.getAttribute("data-message") || "Hello, I would like to ask about a property on your website.") : "");
    if (wa && link) {
      wa.href = link;
      wa.hidden = false;
      any = true;
    }
    if (none && any) none.hidden = true;
  }

  function bindPointerGlow(container, surface, xProperty, yProperty) {
    if (!container || !surface) return;

    var frame = 0;
    var x = 50;
    var y = 42;

    function reset() {
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
      surface.classList.remove("is-pointer-active");
      surface.style.removeProperty(xProperty);
      surface.style.removeProperty(yProperty);
    }

    container.addEventListener("pointermove", function (event) {
      if (event.pointerType === "touch") return;
      var bounds = container.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;

      x = Math.max(0, Math.min(100, ((event.clientX - bounds.left) / bounds.width) * 100));
      y = Math.max(0, Math.min(100, ((event.clientY - bounds.top) / bounds.height) * 100));
      if (frame) return;

      frame = window.requestAnimationFrame(function () {
        surface.style.setProperty(xProperty, x.toFixed(1) + "%");
        surface.style.setProperty(yProperty, y.toFixed(1) + "%");
        surface.classList.add("is-pointer-active");
        frame = 0;
      });
    }, { passive: true });

    container.addEventListener("pointerleave", reset);
    container.addEventListener("pointercancel", reset);
  }

  function initPointerGlow() {
    var finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!finePointer.matches || reducedMotion.matches) return;

    bindPointerGlow(document.querySelector(".hero"), document.getElementById("heroMedia"), "--hero-glow-x", "--hero-glow-y");
    bindPointerGlow(document.querySelector(".band"), document.querySelector(".band"), "--band-glow-x", "--band-glow-y");
  }

  function init() {
    initTheme();
    initBrand();
    initSearchBar();
    initDropdowns();
    initContact();
    initHomeContactNavigation();
    initPointerGlow();
  }

  /* ---------------------------------------------------------------- Public */
  window.Realty = {
    config: config,
    el: el,
    svg: svg,
    ICON: ICON,
    digits: digits,
    format: { inr: inr, number: number },
    PRICE: PRICE,
    parseRange: parseRange,
    getMode: function () { return currentMode; },
    CATEGORY_LABEL: CATEGORY_LABEL,
    listing: {
      isPublic: isPublic,
      all: publicListings,
      href: listingHref,
      address: listingAddress,
      stats: listingStats,
      meta: listingMeta,
      priceNode: priceNode,
      card: listingCard
    },
    contact: { telHref: telHref, whatsappHref: whatsappHref }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
