(async function () {
  "use strict";

  var PAGE_SIZE = 12;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /* ---------- Read the query string ---------- */
  var params = new URLSearchParams(window.location.search);
  function param(k) { return (params.get(k) || "").trim(); }

  var mode = param("for") === "rent" ? "rent" : "sale";
  var type = ["home", "commercial", "plot", "agricultural"].indexOf(param("type")) > -1 ? param("type") : "";
  var text = param("location") || param("q");
  var priceParam = param("price");
  var areaMin = param("areaMin") === "" ? null : Number(param("areaMin"));
  var areaMax = param("areaMax") === "" ? null : Number(param("areaMax"));
  if (areaMin !== null && (isNaN(areaMin) || areaMin < 0)) areaMin = null;
  if (areaMax !== null && (isNaN(areaMax) || areaMax < 0)) areaMax = null;
  var beds = parseInt(param("beds"), 10);
  if (!(beds >= 1 && beds <= 5)) beds = 0;
  var sort = ["newest", "price-asc", "price-desc"].indexOf(param("sort")) > -1 ? param("sort") : "newest";

  /* ---------- Form controls ---------- */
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
  var fFor = document.getElementById("fFor");
  var fPrice = document.getElementById("fPrice");
  var fType = document.getElementById("fType");
  var fBeds = document.getElementById("fBeds");
  var modeBtns = Array.prototype.slice.call(document.querySelectorAll(".mode[data-mode]"));

  function setMode(m, keepPrice) {
    fFor.value = m;
    modeBtns.forEach(function (b) {
      b.setAttribute("aria-pressed", b.getAttribute("data-mode") === m ? "true" : "false");
    });
    fPrice.innerHTML = "";
    PRICE[m].forEach(function (o) {
      var opt = document.createElement("option");
      opt.value = o[0];
      opt.textContent = o[1];
      fPrice.appendChild(opt);
    });
    if (keepPrice) fPrice.value = keepPrice;
  }
  setMode(mode, priceParam);
  if (fPrice.value !== priceParam) priceParam = "";

  document.getElementById("fLocation").value = text;
  fType.value = type;
  fBeds.value = beds ? String(beds) : "";
  document.getElementById("fAreaMin").value = areaMin === null ? "" : areaMin;
  document.getElementById("fAreaMax").value = areaMax === null ? "" : areaMax;
  document.getElementById("fSort").value = sort;
  document.getElementById("clearLink").href = "search.html?for=" + mode;
  document.getElementById("emptyAction").href = "search.html?for=" + mode;

  document.getElementById("fSort").addEventListener("change", function () {
    document.getElementById("searchForm").requestSubmit();
  });

  /* Bedrooms only make sense for homes and apartments */
  function syncBeds() {
    var relevant = fType.value === "" || fType.value === "home";
    fBeds.disabled = !relevant;
    document.getElementById("bedsHint").hidden = relevant;
    if (!relevant) fBeds.value = "";
  }
  fType.addEventListener("change", syncBeds);
  syncBeds();

  /* Filters stay open on wide screens and start closed on narrow ones */
  var filtersBox = document.getElementById("filters");
  var wide = window.matchMedia("(min-width: 981px)");
  function syncFilters() {
    if (wide.matches) filtersBox.setAttribute("open", "");
    else if (!document.activeElement || !filtersBox.contains(document.activeElement)) filtersBox.removeAttribute("open");
  }
  syncFilters();
  if (wide.addEventListener) wide.addEventListener("change", syncFilters);
  filtersBox.querySelector("summary").addEventListener("click", function (e) {
    if (wide.matches) e.preventDefault();
  });
  /* Keep the filters open when a filter field is already in use on a narrow screen */
  if (!wide.matches && (areaMin !== null || areaMax !== null || beds)) filtersBox.setAttribute("open", "");

  /* ---------- Data ---------- */
  var all = [];
  var listingsLoadFailed = false;
  try {
    var response = await fetch("/api/listings?limit=500");
    var payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Listing request failed.");
    all = Array.isArray(payload.items) ? payload.items : [];
  } catch (_) {
    listingsLoadFailed = true;
  }

  function parseRange(s) {
    if (!s) return null;
    var a = s.split("-");
    var lo = a[0] === "" ? 0 : Number(a[0]);
    var hi = (a[1] == null || a[1] === "") ? Infinity : Number(a[1]);
    if (isNaN(lo) || isNaN(hi)) return null;
    return [lo, hi];
  }
  var priceRange = parseRange(priceParam);
  var tokens = text.toLowerCase().split(/\s+/).filter(Boolean);

  function haystack(l) {
    return [l.id, l.title, l.address, l.locality, l.city, l.state].filter(function (v) { return v != null; }).join(" ").toLowerCase();
  }

  var matches = all.filter(function (l) {
    if ((l.listingType || "sale") !== mode) return false;
    if (type && l.category !== type) return false;
    if (tokens.length) {
      var h = haystack(l);
      for (var i = 0; i < tokens.length; i++) if (h.indexOf(tokens[i]) === -1) return false;
    }
    if (priceRange && !(l.price >= priceRange[0] && l.price < priceRange[1])) return false;
    if (areaMin !== null || areaMax !== null) {
      if (typeof l.areaSqft !== "number") return false;
      if (areaMin !== null && l.areaSqft < areaMin) return false;
      if (areaMax !== null && l.areaSqft > areaMax) return false;
    }
    if (beds && (type === "" || type === "home")) {
      if (l.category === "home" && !(typeof l.bedrooms === "number" && l.bedrooms >= beds)) return false;
      if (l.category !== "home") return false;
    }
    return true;
  });

  matches.sort(function (a, b) {
    if (sort === "price-asc") return a.price - b.price;
    if (sort === "price-desc") return b.price - a.price;
    return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
  });

  /* ---------- Headings ---------- */
  var TYPE_LABEL = { home: "Homes and apartments", commercial: "Commercial properties", plot: "Plots", agricultural: "Agricultural land" };
  var title = (TYPE_LABEL[type] || "Properties") + " for " + (mode === "rent" ? "rent" : "sale");
  if (text) title += " in " + text;
  document.getElementById("pageTitle").textContent = title;

  var count = document.getElementById("resultCount");
  var toolbarTitle = document.getElementById("toolbarTitle");
  if (matches.length) {
    var label = matches.length + (matches.length === 1 ? " property" : " properties");
    count.textContent = label;
    toolbarTitle.textContent = label;
  }

  /* ---------- Rendering ---------- */
  var CATEGORY_LABEL = { home: "Home or apartment", commercial: "Commercial", plot: "Plot", agricultural: "Agricultural land" };
  function inr(n) {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
  }
  function addressOf(l) { return [l.address, l.locality, l.city, l.state].filter(Boolean).join(", "); }
  function metaOf(l) {
    var out = [];
    if (l.commercialSubtype) out.push(l.commercialSubtype);
    if (typeof l.bedrooms === "number") out.push(l.bedrooms + (l.bedrooms === 1 ? " Bed" : " Beds"));
    if (typeof l.bathrooms === "number") out.push(l.bathrooms + (l.bathrooms === 1 ? " Bath" : " Baths"));
    if (typeof l.areaSqft === "number") out.push(new Intl.NumberFormat("en-IN").format(l.areaSqft) + " sq ft");
    if (l.plotDimensions) out.push(l.plotDimensions);
    return out.join("  ·  ");
  }

  var grid = document.getElementById("grid");
  var moreBtn = document.getElementById("moreBtn");
  var shown = 0;

  function renderMore() {
    matches.slice(shown, shown + PAGE_SIZE).forEach(function (l) {
      var a = el("a", "tile");
      a.href = "property.html?id=" + encodeURIComponent(l.id);

      var ph = el("div", "tile-photo");
      if (l.photoUrl) {
        var im = document.createElement("img");
        im.src = l.photoUrl;
        im.alt = l.photoAlt || "";
        im.loading = "lazy";
        im.decoding = "async";
        ph.appendChild(im);
      }
      var badges = el("div", "badges");
      badges.appendChild(el("span", "badge", (l.listingType || "sale") === "rent" ? "For rent" : "For sale"));
      if (CATEGORY_LABEL[l.category]) badges.appendChild(el("span", "badge", CATEGORY_LABEL[l.category]));
      ph.appendChild(badges);
      a.appendChild(ph);

      var body = el("div", "tile-body");
      body.appendChild(el("h2", "tile-title", l.title));
      var addr = addressOf(l);
      if (addr) body.appendChild(el("p", "tile-addr", addr));
      var price = el("p", "tile-price", inr(l.price));
      if (l.listingType === "rent") price.appendChild(el("small", null, " per month"));
      body.appendChild(price);
      var meta = metaOf(l);
      if (meta) body.appendChild(el("p", "tile-meta", meta));
      a.appendChild(body);
      grid.appendChild(a);
    });
    shown = Math.min(matches.length, shown + PAGE_SIZE);
    moreBtn.hidden = shown >= matches.length;
  }
  moreBtn.addEventListener("click", renderMore);

  var empty = document.getElementById("empty");
  if (matches.length) {
    renderMore();
  } else {
    document.getElementById("sortWrap").hidden = true;
    empty.hidden = false;
    if (listingsLoadFailed) {
      document.getElementById("emptyTitle").textContent = "Properties could not be loaded";
      document.getElementById("emptyText").textContent = "Please refresh the page or contact us for help.";
    } else if (!all.length) {
      document.getElementById("emptyTitle").textContent = "No properties are listed yet";
      document.getElementById("emptyText").textContent = "Published properties will appear here.";
    } else {
      document.getElementById("emptyTitle").textContent = "No properties match these filters";
      document.getElementById("emptyText").textContent = "Try a wider price range, a different location or fewer filters.";
      document.getElementById("emptyAction").hidden = false;
    }
  }
})();
