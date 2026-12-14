(async function () {
  "use strict";

  var cfg = window.REALTY_CONFIG || {};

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
    s.setAttribute("class", "icon " + (cls || ""));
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

  /* ---------- Brand and hero image ---------- */
  if (cfg.heroImageUrl) {
    var img = document.createElement("img");
    img.src = cfg.heroImageUrl;
    img.alt = cfg.heroImageAlt || "";
    img.decoding = "async";
    document.getElementById("heroMedia").appendChild(img);
    if (cfg.heroImageAlt) document.getElementById("heroMedia").removeAttribute("aria-hidden");
  }

  /* ---------- Listings (empty until the backend supplies real data) ---------- */
  var listings = [];
  var listingsLoadFailed = false;
  try {
    const response = await fetch("/api/listings?limit=12");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Listing request failed.");
    listings = Array.isArray(payload.items) ? payload.items : [];
  } catch (_) {
    listingsLoadFailed = true;
  }
  if (listingsLoadFailed) {
    document.getElementById("feature").textContent = "Property listings are temporarily unavailable. Please try again.";
  }

  function inr(n) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
  }
  function addressOf(l) {
    return [l.address, l.locality, l.city, l.state].filter(Boolean).join(", ");
  }
  function hrefOf(l) { return "property.html?id=" + encodeURIComponent(l.id); }
  function statsOf(l) {
    var out = [];
    if (l.bedrooms != null) out.push({ icon: ICON.bed, text: l.bedrooms + (l.bedrooms === 1 ? " Bed" : " Beds") });
    if (l.bathrooms != null) out.push({ icon: ICON.bath, text: l.bathrooms + (l.bathrooms === 1 ? " Bath" : " Baths") });
    if (l.areaSqft != null) out.push({ icon: ICON.area, text: new Intl.NumberFormat("en-IN").format(l.areaSqft) + " sq ft" });
    if (l.plotDimensions) out.push({ icon: ICON.area, text: l.plotDimensions });
    return out.slice(0, 3);
  }
  function priceNode(l, tag, cls) {
    var p = el(tag, cls, inr(l.price));
    if (l.listingType === "rent") {
      var s = el("small", null, " per month");
      p.appendChild(s);
    }
    return p;
  }

  var valid = listings.filter(function (l) {
    return l && l.id != null && l.title && typeof l.price === "number";
  });

  if (valid.length) {
    var l0 = valid[0];
    var box = document.getElementById("feature");
    box.innerHTML = "";

    var head = el("div", "feature-head");
    head.appendChild(el("h2", "feature-title", l0.title));
    var rl = el("a", "round-link");
    rl.href = hrefOf(l0);
    rl.setAttribute("aria-label", "View details for " + l0.title);
    rl.appendChild(svg(ICON.upright, "icon-sm"));
    head.appendChild(rl);
    box.appendChild(head);

    var addr = el("p", "feature-addr");
    addr.appendChild(svg(ICON.pin, "icon-sm"));
    addr.appendChild(el("span", null, addressOf(l0)));
    box.appendChild(addr);

    box.appendChild(priceNode(l0, "p", "feature-price"));

    var st = statsOf(l0);
    if (st.length) {
      var row = el("div", "stats");
      row.style.gridTemplateColumns = "repeat(" + st.length + ", 1fr)";
      st.forEach(function (s) {
        var d = el("div", "stat");
        d.appendChild(svg(s.icon));
        d.appendChild(el("span", null, s.text));
        row.appendChild(d);
      });
      box.appendChild(row);
    }

    var more = el("a", "btn btn-dark");
    more.href = hrefOf(l0);
    more.appendChild(el("span", null, "View Details"));
    more.appendChild(svg(ICON.arrow, "icon-sm"));
    box.appendChild(more);

    var grid = document.getElementById("latestGrid");
    valid.slice(0, 6).forEach(function (l) {
      var a = el("a", "tile");
      a.href = hrefOf(l);
      var ph = el("div", "tile-photo");
      if (l.photoUrl) {
        var im = document.createElement("img");
        im.src = l.photoUrl;
        im.alt = l.photoAlt || "";
        im.loading = "lazy";
        im.decoding = "async";
        ph.appendChild(im);
      }
      a.appendChild(ph);
      var body = el("div", "tile-body");
      body.appendChild(el("h3", "tile-title", l.title));
      body.appendChild(el("p", "tile-addr", addressOf(l)));
      body.appendChild(priceNode(l, "p", "tile-price"));
      var meta = statsOf(l).map(function (s) { return s.text; }).join("  ·  ");
      if (meta) body.appendChild(el("p", "tile-meta", meta));
      a.appendChild(body);
      grid.appendChild(a);
    });
    document.getElementById("latest").hidden = false;
  }
})();
