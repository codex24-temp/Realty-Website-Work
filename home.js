(async function () {
  "use strict";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  var ICON = {
    bed: ["M3 19V8M3 15h18v4M21 15v-3a3 3 0 0 0-3-3h-7v6", "M7 12h.01"],
    bath: ["M4 12h16v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z", "M6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2"],
    area: ["M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"]
  };

  /* Phone homepage only. Keep the form, controls and their listeners intact. */
  const mPhone = window.matchMedia("(max-width: 720px)");

  function mPhoneLayout() {
    if (!mPhone.matches) return;

    const mHero = document.querySelector(".hero");
    const mForm = document.getElementById("searchForm");
    const mBrand = mForm.querySelector(".site-brand");
    const mBrandNext = mBrand.nextSibling;
    const mLink = document.querySelector('.rail a[href="search.html"]');
    const mMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    mForm.before(mBrand);
    mHero.after(mForm);
    mForm.classList.add("m-search");

    // Reuse the wording in the two original lines, including any future edits.
    const mLede = mHero.querySelector(".hero-lede");
    const mList = el("ul", "m-list");
    mList.setAttribute("role", "list");
    for (const mItem of mLede.textContent.split("●")) {
      if (mItem.trim()) mList.append(el("li", null, mItem.trim()));
    }
    mLede.replaceWith(mList);

    function mShowSearch(event) {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      mForm.scrollIntoView({ block: "start", behavior: mMotion.matches ? "instant" : "smooth" });
    }
    mLink.addEventListener("click", mShowSearch);

    let mObserver;
    if (!mMotion.matches && "IntersectionObserver" in window) {
      mObserver = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting || !mPhone.matches) return;
        mForm.classList.add("m-revealed");
        mObserver.disconnect();
      }, { rootMargin: "0px 0px -68px 0px" });
      mObserver.observe(mForm);
    }

    // The next breakpoint crossing restores the original desktop DOM.
    mPhone.addEventListener("change", function mRestore() {
      if (mObserver) mObserver.disconnect();
      mLink.removeEventListener("click", mShowSearch);
      mForm.classList.remove("m-search", "m-revealed");
      mList.replaceWith(mLede);
      mBrand.replaceWith(mForm);
      mForm.insertBefore(mBrand, mBrandNext);
    }, { once: true });
  }

  mPhone.addEventListener("change", mPhoneLayout);
  if (mPhone.matches) mPhoneLayout();

  /* ---------- Listings (empty until the backend supplies real data) ---------- */
  var listings = [];
  try {
    const response = await fetch("/api/listings?limit=12");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Listing request failed.");
    listings = Array.isArray(payload.items) ? payload.items : [];
  } catch (_) {
    return;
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

  // Best Properties uses the same validated response and links as Latest properties.
  try {
    const featured = [];
    let offset = 0;
    while (true) {
      const response = await fetch("/api/listings?featured=1&limit=100&offset=" + offset);
      if (!response.ok) throw new Error("Featured listings unavailable.");
      const payload = await response.json();
      if (!Array.isArray(payload.items) || !payload.items.length) break;
      featured.push(...payload.items);
      offset += payload.items.length;
      if (offset >= payload.total) break;
    }
    bpInit(featured.filter(l => l && l.id != null && l.title && typeof l.price === "number"));
  } catch (_) {
    bpInit(valid);
  }

  function bpInit(bpListings) {
    const bpRoot = document.getElementById("bp-best");
    if (!bpRoot || !bpListings.length) return;
    const bpFeatured = bpListings.filter(item => item.featured);
    const bpItems = bpFeatured;
    if (!bpItems.length) return;
    const bpCount = bpItems.length;
    const bpIntervalMs = 5000;
    const bpLargest = Math.max(...bpItems.map(item => item.areaSqft || 0));
    const bpDeck = bpRoot.querySelector("#bp-deck");
    const bpTemplate = bpRoot.querySelector("#bp-template");
    const bpControls = bpRoot.querySelector(".bp-controls");
    const bpDots = bpRoot.querySelector(".bp-dots");
    const bpStatus = bpRoot.querySelector("#bp-status");
    const bpMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const bpNumber = window.Realty.format.number;
    let bpIndex = 0, bpOpen = false, bpPending = null;
    let bpVisible = false, bpHovered = false, bpTimer, bpClosing;
    let bpPointer = null, bpDragged = false;

    function bpSize(area) {
      const box = el("div", "bp-size");
      const label = el("div", "bp-size-label", "Size");
      label.append(el("small", null, bpNumber(area) + " / " + bpNumber(bpLargest) + " sq ft"));
      const meter = el("div", "bp-meter");
      meter.setAttribute("aria-hidden", "true");
      box.title = "Area compared with the largest property in this collection";
      for (let i = 0; i < 10; i++) {
        const segment = el("span");
        segment.style.setProperty("--bp-index", i);
        segment.style.setProperty("--bp-fill", Math.max(0, Math.min(1, area * 10 / bpLargest - i)));
        meter.append(segment);
      }
      box.append(label, meter);
      return box;
    }

    const bpCards = bpItems.map((item, i) => {
      const card = bpTemplate.content.firstElementChild.cloneNode(true);
      const front = card.querySelector(".bp-front");
      const sheet = card.querySelector(".bp-sheet");
      const kind = window.Realty.CATEGORY_LABEL[item.category] || item.commercialSubtype;
      const place = [item.locality, item.city, item.state].filter(Boolean).join(", ") || item.address;
      const deal = { sale: "For sale", rent: "For rent" }[item.listingType];
      const badge = [kind, deal].filter(Boolean).join(" · ");
      const area = item.areaSqft > 0 ? bpNumber(item.areaSqft) + " sq ft" : "";
      card.setAttribute("aria-label", (i + 1) + " of " + bpCount);
      if (item.photoUrl) {
        const photo = el("img");
        photo.alt = item.photoAlt || [item.title, place].filter(Boolean).join(", ");
        photo.loading = i === 0 ? "eager" : "lazy";
        photo.width = 660;
        photo.height = 964;
        photo.draggable = false;
        photo.addEventListener("error", () => photo.remove(), { once: true });
        photo.src = item.photoUrl;
        front.prepend(photo);
      }
      front.querySelector(".bp-kind").textContent = badge;
      front.querySelector(".bp-kind").hidden = !badge;
      front.querySelector(".bp-name").textContent = item.title;
      front.querySelector(".bp-location").textContent = place || "";
      front.querySelector(".bp-location").hidden = !place;
      const price = priceNode(item, "span", "bp-price");
      front.querySelector(".bp-summary").prepend(price);
      sheet.querySelector("h3").textContent = item.title;
      sheet.querySelector(".bp-view").href = hrefOf(item);
      const facts = sheet.querySelector("dl");
      for (const [label, value] of [
        ["Type", kind], ["Location", place], ["Area", area],
        ["Bedrooms", item.bedrooms], ["Bathrooms", item.bathrooms],
        ["Dimensions", item.plotDimensions], ["Furnishing", item.furnishing],
        ["Price", price.textContent]
      ]) {
        if (value == null || !String(value).trim()) continue;
        const row = el("div");
        row.append(el("dt", null, label), el("dd", null, value));
        facts.append(row);
      }
      if (area) sheet.querySelector(".bp-view").before(bpSize(item.areaSqft));
      front.addEventListener("click", () => i === bpIndex ? bpFlip(true) : bpSelect(i));
      sheet.querySelector(".bp-back").addEventListener("click", () => bpFlip(false));
      bpDeck.append(card);
      const dot = el("button", "bp-dot");
      dot.type = "button";
      dot.setAttribute("aria-label", "Show " + item.title + ", " + (i + 1) + " of " + bpCount);
      dot.addEventListener("click", () => bpSelect(i));
      bpDots.append(dot);
      return { card, front, sheet, dot };
    });

    function bpSchedule() {
      clearTimeout(bpTimer);
      // A tap can leave a button focused long after the finger lifts.
      const play = bpCount > 1 && bpVisible && !document.hidden && !bpMotion.matches &&
        !bpHovered && !bpPointer && !bpOpen && bpPending === null && !bpRoot.querySelector(":focus-visible");
      bpStatus.setAttribute("aria-live", play ? "off" : "polite");
      if (play) bpTimer = setTimeout(() => bpStep(1), bpIntervalMs);
    }

    function bpRender() {
      bpCards.forEach(({ card, front, dot }, i) => {
        let offset = (i - bpIndex + bpCount) % bpCount;
        if (offset > bpCount / 2) offset -= bpCount;
        const depth = Math.abs(offset);
        card.style.setProperty("--bp-offset", offset);
        card.style.setProperty("--bp-depth", depth);
        card.classList.toggle("bp-centre", depth === 0);
        card.setAttribute("aria-hidden", String(depth > 2));
        front.tabIndex = depth === 0 ? 0 : -1;
        if (!depth && front.firstElementChild.tagName === "IMG") front.firstElementChild.loading = "eager";
        dot.setAttribute("aria-current", String(depth === 0));
      });
      bpStatus.textContent = (bpIndex + 1) + " of " + bpCount + ": " + bpItems[bpIndex].title;
      bpSchedule();
    }

    function bpFlip(open) {
      if (bpPending !== null || open === bpOpen) return;
      const { card, front, sheet } = bpCards[bpIndex];
      const moveFocus = bpDeck.contains(document.activeElement);
      bpOpen = open;
      card.classList.toggle("bp-open", open);
      front.inert = open;
      sheet.inert = !open;
      front.setAttribute("aria-hidden", String(open));
      sheet.setAttribute("aria-hidden", String(!open));
      if (moveFocus) (open ? sheet.querySelector(".bp-back") : front).focus({ preventScroll: true });
      bpSchedule();
    }

    function bpDeal() {
      if (bpPending === null) return;
      clearTimeout(bpClosing);
      if (bpDeck.contains(document.activeElement)) bpDeck.focus({ preventScroll: true });
      bpIndex = bpPending;
      bpPending = null;
      bpRender();
    }
    function bpSelect(next) {
      if (next === bpIndex && bpPending === null) return;
      if (bpPending !== null) { bpPending = next; return; }
      if (bpOpen) {
        bpFlip(false);
        bpPending = next;
        bpSchedule();
        // Wait for the reverse flip (or the shorter reduced-motion fade).
        bpClosing = setTimeout(bpDeal, bpMotion.matches ? 160 : 550);
      } else {
        bpPending = next;
        bpDeal();
      }
    }
    function bpStep(direction) {
      bpSelect(((bpPending ?? bpIndex) + direction + bpCount) % bpCount);
    }

    bpControls.hidden = bpCount < 2;
    bpRoot.querySelector(".bp-prev").addEventListener("click", () => bpStep(-1));
    bpRoot.querySelector(".bp-next").addEventListener("click", () => bpStep(1));
    bpRoot.addEventListener("keydown", event => {
      if (event.altKey || event.metaKey || event.ctrlKey) return;
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        event.preventDefault();
        bpStep(event.key === "ArrowRight" ? 1 : -1);
      } else if (event.key === "Escape") {
        bpFlip(false);
      } else if (event.target === bpDeck && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        if (!event.repeat) bpFlip(!bpOpen);
      }
    });

    // Keep vertical gestures native. Only a horizontal drag consumes the click.
    bpDeck.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0) return;
      bpDragged = false;
      bpPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
      event.target.setPointerCapture(event.pointerId);
      bpSchedule();
    });
    bpDeck.addEventListener("pointermove", event => {
      if (bpCount < 2 || event.pointerId !== bpPointer?.id) return;
      const dx = event.clientX - bpPointer.x;
      if (!bpDragged && (Math.abs(dx) < 9 || Math.abs(dx) <= Math.abs(event.clientY - bpPointer.y))) return;
      bpDragged = true;
      if (bpOpen || bpMotion.matches || bpPending !== null) return;
      bpDeck.classList.add("bp-dragging");
      bpDeck.style.setProperty("--bp-pull", Math.max(-.85, Math.min(.85, dx / 160)));
    });
    function bpRelease(event) {
      if (event.pointerId !== bpPointer?.id) return;
      const dx = event.clientX - bpPointer.x;
      bpPointer = null;
      bpDeck.classList.remove("bp-dragging");
      bpDeck.style.removeProperty("--bp-pull");
      if (bpDragged && event.type === "pointerup" && Math.abs(dx) >= 32) bpStep(dx < 0 ? 1 : -1);
      bpSchedule();
    }
    bpDeck.addEventListener("pointerup", bpRelease);
    bpDeck.addEventListener("pointercancel", bpRelease);
    bpDeck.addEventListener("lostpointercapture", bpRelease);
    bpDeck.addEventListener("click", event => {
      if (!bpDragged || !event.detail) return;
      bpDragged = false;
      event.preventDefault();
      event.stopPropagation();
    }, true);
    // Pause over interactive targets, leaving the surrounding whitespace free.
    for (const target of bpRoot.querySelectorAll(".bp-card, .bp-controls button")) {
      target.addEventListener("pointerenter", () => { bpHovered = true; bpSchedule(); });
      target.addEventListener("pointerleave", () => { bpHovered = false; bpSchedule(); });
    }
    bpRoot.addEventListener("focusin", bpSchedule);
    bpRoot.addEventListener("focusout", () => queueMicrotask(bpSchedule));
    bpMotion.addEventListener("change", bpSchedule);
    document.addEventListener("visibilitychange", bpSchedule);
    bpRender();
    bpRoot.hidden = false;
    if (bpCount > 1 && "IntersectionObserver" in window) {
      const bpObserver = new IntersectionObserver(([entry]) => {
        bpVisible = entry.isIntersecting;
        bpSchedule();
      });
      bpObserver.observe(bpDeck);
    } else if (bpCount > 1) {
      bpVisible = true;
      bpSchedule();
    }
  }
})();
