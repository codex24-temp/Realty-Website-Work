(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var params = new URLSearchParams(window.location.search);
  var id = params.get("id");
  var content = $("propertyContent");
  var errorBox = $("propertyError");
  var activeListing = null;

  function setStatus(node, message, kind) {
    node.textContent = message || "";
    node.classList.toggle("is-error", kind === "error");
    node.classList.toggle("is-success", kind === "success");
  }
  function text(node, value) { node.textContent = value == null ? "" : String(value); }
  function node(tag, className, value) {
    var result = document.createElement(tag);
    if (className) result.className = className;
    if (value != null) result.textContent = String(value);
    return result;
  }
  function price(value, listingType) {
    var result = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
    return result + (listingType === "rent" ? " per month" : "");
  }
  function addressOf(listing) {
    return [listing.address, listing.locality, listing.city, listing.state, listing.pincode].filter(Boolean).join(", ");
  }
  function showError(title, message) {
    content.hidden = true;
    errorBox.hidden = false;
    text($("pageTitle"), title);
    text($("propertyErrorTitle"), title);
    text($("propertyErrorText"), message);
  }
  function addFact(list, label, value) {
    if (value == null || value === "") return;
    var item = node("div", "property-fact");
    item.appendChild(node("dt", "", label));
    item.appendChild(node("dd", "", value));
    list.appendChild(item);
  }
  function addQuickFact(label) {
    if (!label) return;
    $("quickFacts").appendChild(node("span", "", label));
  }
  function setGallery(listing) {
    var main = $("photoMain");
    var thumbs = $("photoThumbs");
    main.replaceChildren();
    thumbs.replaceChildren();
    var photos = Array.isArray(listing.photos) ? listing.photos.filter(function (p) { return p && p.url; }) : [];
    function select(photo, button) {
      main.replaceChildren();
      var image = document.createElement("img");
      image.src = photo.url;
      image.alt = photo.alt || listing.title;
      image.decoding = "async";
      image.onerror = function () {
        main.replaceChildren(node("p", "photo-fallback", "Property photographs are temporarily unavailable."));
      };
      main.appendChild(image);
      Array.prototype.forEach.call(thumbs.querySelectorAll("button"), function (item) {
        item.setAttribute("aria-pressed", String(item === button));
      });
    }
    if (!photos.length) {
      main.appendChild(node("p", "photo-fallback", "No property photographs have been added yet."));
      thumbs.hidden = true;
      return;
    }
    thumbs.hidden = photos.length < 2;
    photos.forEach(function (photo, index) {
      var button = node("button", "photo-thumb");
      button.type = "button";
      button.setAttribute("aria-label", "Show photograph " + (index + 1));
      button.setAttribute("aria-pressed", "false");
      var image = document.createElement("img");
      image.src = photo.url;
      image.alt = "";
      image.loading = "lazy";
      button.appendChild(image);
      button.addEventListener("click", function () { select(photo, button); });
      thumbs.appendChild(button);
    });
    select(photos[0], thumbs.firstElementChild);
  }
  function render(listing) {
    if (/^demo-[0-9]+$/.test(listing.id)) {
      $("viewingForm").hidden = true;
      document.querySelector("#viewing .form-intro").textContent = "This is a fictional demonstration listing. Viewing requests are unavailable.";
    }
    activeListing = listing;
    var categoryLabels = { home: "Home or apartment", commercial: "Commercial", plot: "Plot", agricultural: "Agricultural land" };
    var transaction = listing.listingType === "rent" ? "For rent" : "For sale";
    var fullAddress = addressOf(listing);
    text($("pageTitle"), listing.title);
    text($("pageSubtitle"), [categoryLabels[listing.category], transaction].filter(Boolean).join(" · "));
    text($("breadcrumbTitle"), listing.title);
    text($("propertyBadge"), [categoryLabels[listing.category], transaction].filter(Boolean).join(" · "));
    text($("summaryTitle"), listing.title);
    text($("propertyAddress"), fullAddress);
    $("propertyPrice").replaceChildren(node("span", "", price(listing.price, listing.listingType)));
    text($("propertyDescription"), listing.description || "Contact us for more information about this property.");
    $("propertyFacts").replaceChildren();
    $("quickFacts").replaceChildren();
    if (listing.bedrooms != null) { addFact($("propertyFacts"), "Bedrooms", listing.bedrooms); addQuickFact(listing.bedrooms + (listing.bedrooms === 1 ? " bedroom" : " bedrooms")); }
    if (listing.bathrooms != null) { addFact($("propertyFacts"), "Bathrooms", listing.bathrooms); addQuickFact(listing.bathrooms + (listing.bathrooms === 1 ? " bathroom" : " bathrooms")); }
    if (listing.areaSqft != null) { var area = new Intl.NumberFormat("en-IN").format(listing.areaSqft) + " sq ft"; addFact($("propertyFacts"), "Area", area); addQuickFact(area); }
    if (listing.furnishing) addFact($("propertyFacts"), "Furnishing", listing.furnishing);
    if (listing.commercialSubtype) addFact($("propertyFacts"), "Property use", listing.commercialSubtype);
    if (listing.plotDimensions) addFact($("propertyFacts"), listing.category === "agricultural" ? "Land dimensions" : "Plot dimensions", listing.plotDimensions);
    addFact($("propertyFacts"), "Listing", transaction);
    addFact($("propertyFacts"), "Full address", fullAddress);
    $("inquiryListingId").value = listing.id;
    setGallery(listing);
    var config = window.REALTY_CONFIG || {};
    var call = $("callBtn");
    var whatsapp = $("waBtn");
    var empty = $("contactEmpty");
    var any = false;
    var digits = String(config.phone || "").replace(/\D/g, "");
    if (digits.length >= 10) {
      call.href = "tel:+" + digits;
      call.hidden = false;
      any = true;
    }
    var waDigits = String(config.whatsapp || "").replace(/\D/g, "");
    if (waDigits.length >= 10) {
      var message = "Hello, I am interested in " + listing.title + " at " + fullAddress + ". Please contact me about arranging a viewing.";
      whatsapp.href = "https://wa.me/" + waDigits + "?text=" + encodeURIComponent(message);
      whatsapp.hidden = false;
      any = true;
    }
    empty.hidden = any;
    content.hidden = false;
    document.title = listing.title + " | " + ((config.businessName || "Property listings in India"));
    var viewedKey = "property-viewed:" + listing.id;
    try {
      if (!sessionStorage.getItem(viewedKey)) {
        fetch("/api/listings/" + encodeURIComponent(listing.id) + "/view", { method: "POST", keepalive: true }).catch(function () {});
        sessionStorage.setItem(viewedKey, "1");
      }
    } catch (_) {
      fetch("/api/listings/" + encodeURIComponent(listing.id) + "/view", { method: "POST", keepalive: true }).catch(function () {});
    }
  }

  $("viewingForm").addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!activeListing) return;
    var form = event.currentTarget;
    var button = form.querySelector("button[type=submit]");
    var status = $("formStatus");
    button.disabled = true;
    setStatus(status, "Sending your viewing request…", "");
    try {
      var response = await fetch("/api/inquiries", { method: "POST", body: new URLSearchParams(new FormData(form)), headers: { Accept: "application/json" } });
      var result = await response.json();
      if (!response.ok) throw new Error(result.error || "The request could not be sent. Please try again.");
      form.reset();
      $("inquiryListingId").value = activeListing.id;
      setStatus(status, "Your viewing request has been sent. The property manager will contact you.", "success");
    } catch (error) {
      setStatus(status, error.message || "The request could not be sent. Please try again.", "error");
    } finally {
      button.disabled = false;
    }
  });

  if (!id) {
    showError("Property unavailable", "Choose a property from search to view its details.");
    return;
  }
  fetch("/api/listings/" + encodeURIComponent(id), { headers: { Accept: "application/json" } })
    .then(function (response) {
      if (!response.ok) return response.json().catch(function () { return {}; }).then(function (payload) { throw new Error(payload.error || "This property is no longer available."); });
      return response.json();
    })
    .then(function (payload) { render(payload.listing); })
    .catch(function (error) { showError("Property unavailable", error.message || "This property could not be loaded."); });
})();
