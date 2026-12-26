(function () {
  "use strict";

  var $ = function (id) { return document.getElementById(id); };
  var csrfToken = "";
  var admin = null;
  var listingCache = [];
  var inquiryCache = [];
  var sellSubmissionCache = [];
  var currentTab = "overview";
  var keptPhotos = [];
  var selectedFiles = [];
  var selectedVideos = [];
  var objectUrls = [];
  var toastTimer = 0;
  var lastNewCount = null;
  var refreshTimer = 0;

  function el(tag, className, value) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (value != null) n.textContent = String(value);
    return n;
  }
  function setMessage(node, message, type) {
    node.textContent = message || "";
    node.classList.toggle("is-error", type === "error");
    node.classList.toggle("is-success", type === "success");
  }
  function showToast(message) {
    var toast = $("adminToast");
    toast.textContent = message || "";
    window.clearTimeout(toastTimer);
    if (message) toastTimer = window.setTimeout(function () { toast.textContent = ""; }, 4200);
  }
  async function api(url, options) {
    options = options || {};
    var headers = new Headers(options.headers || {});
    headers.set("Accept", "application/json");
    var method = String(options.method || "GET").toUpperCase();
    if (method !== "GET" && method !== "HEAD") {
      if (!csrfToken) await loadCsrf();
      headers.set("X-CSRF-Token", csrfToken);
    }
    var response = await fetch(url, Object.assign({}, options, { method: method, headers: headers, credentials: "same-origin" }));
    var result = response.status === 204 ? {} : await response.json().catch(function () { return {}; });
    if (result.csrfToken) csrfToken = result.csrfToken;
    if (!response.ok) {
      if (response.status === 401 && admin) handleSignedOut();
      throw new Error(result.error || "The request could not be completed.");
    }
    return result;
  }
  async function loadCsrf() {
    var response = await fetch("/api/csrf", { credentials: "same-origin", headers: { Accept: "application/json" } });
    var result = await response.json().catch(function () { return {}; });
    if (!response.ok || !result.csrfToken) throw new Error(result.error || "Could not start a secure sign-in session. Refresh the page and try again.");
    csrfToken = result.csrfToken;
  }
  function handleSignedOut() {
    admin = null;
    window.clearInterval(refreshTimer);
    $("adminApp").hidden = true;
    $("loginPanel").hidden = false;
    setMessage($("loginMessage"), "Your session ended. Sign in again to continue.", "error");
  }
  function setSignedIn(value) {
    admin = value;
    $("loginPanel").hidden = true;
    $("adminApp").hidden = false;
    $("adminEmail").textContent = value.email;
  }
  function fmtNumber(n) { return new Intl.NumberFormat("en-IN").format(Number(n) || 0); }
  function fmtPrice(n, type) {
    var amount = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(Number(n) || 0);
    return amount + (type === "rent" ? " / month" : "");
  }
  function fmtDate(value) {
    if (!value) return "Not provided";
    var date = new Date(value);
    if (isNaN(date.getTime())) return value;
    return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(date);
  }
  function labelStatus(value) { return String(value || "").replaceAll("_", " "); }
  function categoryLabel(value) {
    return { home: "Home or apartment", commercial: "Commercial", plot: "Plot", agricultural: "Agricultural land" }[value] || value || "Property";
  }
  function addressOf(item) { return [item.address, item.locality, item.city, item.state].filter(Boolean).join(", "); }
  function addCell(row, content, className) {
    var cell = document.createElement("td");
    if (content instanceof Node) cell.appendChild(content);
    else cell.textContent = content == null ? "" : String(content);
    if (className) cell.className = className;
    row.appendChild(cell);
    return cell;
  }
  function addLink(label, href, className, newTab) {
    var link = el("a", className, label);
    link.href = href;
    if (newTab) { link.target = "_blank"; link.rel = "noopener"; }
    return link;
  }
  function phoneDigits(value) {
    var digits = String(value || "").replace(/\D/g, "");
    if (digits.indexOf("00") === 0) digits = digits.slice(2);
    if (digits.length === 10) return "91" + digits;
    if (digits.length === 11 && digits.charAt(0) === "0") return "91" + digits.slice(1);
    return digits;
  }
  function callHref(value) {
    var digits = phoneDigits(value);
    return digits.length >= 10 && digits.length <= 15 ? "tel:+" + digits : "";
  }
  function statusPill(status, archived) {
    var pill = el("span", "status-pill" + (archived ? " is-archived" : ""), archived ? "Removed" : labelStatus(status));
    return pill;
  }
  function toggleEmpty(id, visible) { $(id).hidden = !visible; }
  function setMetric(id, value) { $(id).textContent = fmtNumber(value); }
  function setInterestRate(id, value) { $(id).textContent = value == null ? "Not enough activity" : Number(value).toFixed(1) + "%"; }

  function renderInterest(listings) {
    var rows = $("interestRows");
    rows.replaceChildren();
    var active = listings.filter(function (item) { return !item.archivedAt; });
    active.forEach(function (item) {
      var row = document.createElement("tr");
      var titleLink = addLink(item.title, "property.html?id=" + encodeURIComponent(item.id), "table-primary", true);
      addCell(row, titleLink);
      addCell(row, fmtNumber(item.views30));
      addCell(row, fmtNumber(item.inquiries30));
      addCell(row, item.views30 ? Number(item.interestRate30).toFixed(1) + "%" : "No detail views");
      rows.appendChild(row);
    });
    toggleEmpty("interestEmpty", active.length > 0);
  }
  function renderActivity(events, target) {
    var list = $(target);
    list.replaceChildren();
    events.forEach(function (event) {
      var item = document.createElement("li");
      item.appendChild(el("span", "activity-summary", event.summary));
      item.appendChild(el("time", "activity-date", fmtDate(event.createdAt)));
      list.appendChild(item);
    });
  }
  function renderListingTable(listings) {
    var tbody = $("listingRows");
    tbody.replaceChildren();
    listings.forEach(function (item) {
      var row = document.createElement("tr");
      var title = document.createElement("div");
      title.appendChild(el("strong", "table-primary", item.title));
      title.appendChild(el("span", "table-secondary", categoryLabel(item.category) + (item.featured ? " · Featured" : "")));
      addCell(row, title);
      addCell(row, addressOf(item));
      addCell(row, (item.listingType === "rent" ? "Rent" : "Sale") + " · " + categoryLabel(item.category));
      addCell(row, fmtPrice(item.price, item.listingType));
      addCell(row, statusPill(item.status, Boolean(item.archivedAt)));
      addCell(row, fmtNumber(item.views30) + " / " + fmtNumber(item.inquiries30));
      var actionsCell = document.createElement("td");
      var actions = el("div", "table-actions");
      var edit = el("button", "", "Edit");
      edit.type = "button";
      edit.dataset.action = "edit";
      edit.dataset.id = item.id;
      actions.appendChild(edit);
      if (item.archivedAt) {
        var restore = el("button", "", "Restore");
        restore.type = "button";
        restore.dataset.action = "restore";
        restore.dataset.id = item.id;
        actions.appendChild(restore);
      } else {
        var remove = el("button", "", "Remove");
        remove.type = "button";
        remove.dataset.action = "archive";
        remove.dataset.id = item.id;
        actions.appendChild(remove);
      }
      actionsCell.appendChild(actions);
      row.appendChild(actionsCell);
      tbody.appendChild(row);
    });
    toggleEmpty("listingEmpty", listings.length > 0);
  }
  function inquiryContact(inquiry) {
    var holder = document.createElement("div");
    holder.appendChild(el("strong", "table-primary", inquiry.name));
    holder.appendChild(el("span", "table-secondary", inquiry.phone));
    var digits = phoneDigits(inquiry.phone);
    var links = el("div", "table-actions");
    if (digits.length >= 10 && digits.length <= 15) {
      links.appendChild(addLink("Call", callHref(inquiry.phone), "", false));
      var message = "Hello " + inquiry.name + ", I am contacting you about your viewing request for " + inquiry.listingTitle + ".";
      links.appendChild(addLink("WhatsApp", "https://wa.me/" + digits + "?text=" + encodeURIComponent(message), "", true));
    }
    if (inquiry.email) links.appendChild(addLink("Email", "mailto:" + encodeURIComponent(inquiry.email), "", false));
    if (links.childElementCount) holder.appendChild(links);
    if (inquiry.email) holder.appendChild(el("span", "table-secondary", inquiry.email));
    return holder;
  }
  function renderInquiries(inquiries, updateBadge, exactNewCount) {
    var tbody = $("inquiryRows");
    tbody.replaceChildren();
    inquiries.forEach(function (inquiry) {
      var row = document.createElement("tr");
      addCell(row, inquiryContact(inquiry));
      addCell(row, inquiry.listingTitle || "Property no longer available");
      addCell(row, inquiry.preferredTime ? fmtDate(inquiry.preferredTime) : "No preference");
      var request = el("div", "inquiry-message", inquiry.message || "No message provided.");
      request.title = inquiry.message || "";
      addCell(row, request);
      var status = document.createElement("select");
      status.className = "status-select";
      status.setAttribute("aria-label", "Status for " + inquiry.name + "'s viewing request");
      [["new", "New"], ["contacted", "Contacted"], ["viewing_scheduled", "Viewing scheduled"], ["completed", "Completed"], ["closed", "Closed"]].forEach(function (pair) {
        var option = document.createElement("option");
        option.value = pair[0]; option.textContent = pair[1];
        status.appendChild(option);
      });
      status.value = inquiry.status;
      status.dataset.id = inquiry.id;
      addCell(row, status);
      var alertCell = document.createElement("td");
      var alertStatus = el("span", "whatsapp-state whatsapp-" + inquiry.whatsappStatus, {
        sent: "Sent", failed: "Failed", pending: "Sending", not_configured: "Not connected"
      }[inquiry.whatsappStatus] || "Unknown");
      alertCell.appendChild(alertStatus);
      if (inquiry.whatsappStatus === "failed") {
        var retry = el("button", "text-button whatsapp-retry", "Retry");
        retry.type = "button"; retry.dataset.id = inquiry.id;
        alertCell.appendChild(retry);
      }
      if (inquiry.whatsappError) {
        var detail = el("span", "table-secondary", inquiry.whatsappError);
        detail.title = inquiry.whatsappError;
        alertCell.appendChild(detail);
      }
      row.appendChild(alertCell);
      var actionsCell = document.createElement("td");
      var remove = el("button", "text-button", "Delete details");
      remove.type = "button";
      remove.className = "text-button inquiry-delete";
      remove.dataset.id = inquiry.id;
      actionsCell.appendChild(remove);
      row.appendChild(actionsCell);
      tbody.appendChild(row);
    });
    toggleEmpty("inquiryEmpty", inquiries.length > 0);
    if (updateBadge) {
      var freshCount = exactNewCount != null ? Number(exactNewCount) : inquiryCache.filter(function (item) { return item.status === "new"; }).length;
      $("newInquiryCount").textContent = fmtNumber(freshCount);
      if (lastNewCount != null && freshCount > lastNewCount) showToast("A new viewing request has arrived.");
      lastNewCount = freshCount;
    }
  }
  function appendSellerMedia(holder, media) {
    (media || []).forEach(function (item) {
      if (!item || !item.url) return;
      var link = document.createElement("a");
      link.className = "seller-media-link";
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noopener";
      if (item.kind === "video") {
        var video = document.createElement("video");
        video.src = item.url;
        video.controls = true;
        video.playsInline = true;
        video.preload = "metadata";
        video.setAttribute("aria-label", "Preview " + (item.name || "submitted video"));
        link.appendChild(video);
      } else {
        var image = document.createElement("img");
        image.src = item.url;
        image.alt = item.name || "Owner submitted property photo";
        image.loading = "lazy";
        link.appendChild(image);
      }
      link.appendChild(el("span", "seller-media-name", item.name || "Open submitted file"));
      holder.appendChild(link);
    });
  }
  function renderSellSubmissions(submissions, newCount) {
    var holder = $("sellSubmissionRows");
    var selectedStatus = $("sellStatusFilter").value;
    var visible = selectedStatus ? submissions.filter(function (item) { return item.status === selectedStatus; }) : submissions;
    holder.replaceChildren();
    visible.forEach(function (item) {
      var card = el("article", "seller-card panel glass");
      var head = el("div", "seller-card-head");
      var titleBox = el("div", "seller-card-title");
      titleBox.appendChild(el("p", "eyebrow", categoryLabel(item.category)));
      titleBox.appendChild(el("h3", "", item.propertyTitle));
      titleBox.appendChild(el("p", "seller-card-location", [item.locality, item.city, item.state].filter(Boolean).join(", ")));
      head.appendChild(titleBox);
      var headMeta = el("div", "seller-card-meta");
      headMeta.appendChild(statusPill(item.status, false));
      headMeta.appendChild(el("time", "activity-date", fmtDate(item.createdAt)));
      head.appendChild(headMeta);
      card.appendChild(head);

      var details = el("div", "seller-card-details");
      var contact = el("div", "seller-contact");
      contact.appendChild(el("strong", "", item.name));
      contact.appendChild(el("span", "table-secondary", item.phone));
      var digits = phoneDigits(item.phone);
      var contactLinks = el("div", "table-actions");
      if (digits.length >= 10 && digits.length <= 15) {
        contactLinks.appendChild(addLink("Call", callHref(item.phone), "", false));
        var message = "Hello " + item.name + ", I am contacting you about your property submission for " + item.propertyTitle + ".";
        contactLinks.appendChild(addLink("WhatsApp", "https://wa.me/" + digits + "?text=" + encodeURIComponent(message), "", true));
      }
      if (item.email) contactLinks.appendChild(addLink("Email", "mailto:" + encodeURIComponent(item.email), "", false));
      if (contactLinks.childElementCount) contact.appendChild(contactLinks);
      if (item.email) contact.appendChild(el("span", "table-secondary", item.email));
      details.appendChild(contact);

      var propertyInfo = el("div", "seller-property-info");
      if (item.askingPrice != null) propertyInfo.appendChild(el("p", "", "Expected price: " + fmtPrice(item.askingPrice, "sale")));
      if (item.areaSqft != null) propertyInfo.appendChild(el("p", "", "Area: " + fmtNumber(item.areaSqft) + " sq ft"));
      propertyInfo.appendChild(el("p", "", item.consentAt ? "Contact permission recorded" : "Contact permission not recorded"));
      details.appendChild(propertyInfo);
      card.appendChild(details);

      if (item.description) card.appendChild(el("p", "seller-description", item.description));
      if (item.media && item.media.length) {
        var media = el("div", "seller-media-grid");
        appendSellerMedia(media, item.media);
        card.appendChild(media);
      }

      var workflow = el("div", "seller-workflow");
      var statusLabel = el("label", "form-field seller-status-field", "Follow-up status");
      var statusSelect = document.createElement("select");
      statusSelect.className = "status-select";
      statusSelect.dataset.field = "status";
      [["new", "New"], ["contacted", "Contacted"], ["follow_up", "Follow up"], ["listed", "Listed"], ["closed", "Closed"]].forEach(function (pair) {
        var option = document.createElement("option");
        option.value = pair[0]; option.textContent = pair[1]; statusSelect.appendChild(option);
      });
      statusSelect.value = item.status;
      statusSelect.dataset.id = item.id;
      statusLabel.appendChild(statusSelect);
      workflow.appendChild(statusLabel);

      var notesLabel = el("label", "form-field seller-notes-field", "Team notes");
      var notes = document.createElement("textarea");
      notes.className = "seller-notes";
      notes.rows = 2;
      notes.maxLength = 2000;
      notes.placeholder = "Record follow-up notes for the team";
      notes.value = item.adminNotes || "";
      notes.dataset.id = item.id;
      notesLabel.appendChild(notes);
      workflow.appendChild(notesLabel);

      var actions = el("div", "seller-card-actions");
      var save = el("button", "btn btn-dark", "Save follow-up");
      save.type = "button";
      save.dataset.sellAction = "save";
      save.dataset.id = item.id;
      actions.appendChild(save);
      var remove = el("button", "btn btn-glass seller-delete", "Delete submission");
      remove.type = "button";
      remove.dataset.sellAction = "delete";
      remove.dataset.id = item.id;
      actions.appendChild(remove);
      workflow.appendChild(actions);
      card.appendChild(workflow);
      holder.appendChild(card);
    });
    $("sellSubmissionEmpty").textContent = selectedStatus ? "No " + labelStatus(selectedStatus) + " Sell submissions." : "No Sell submissions yet.";
    toggleEmpty("sellSubmissionEmpty", visible.length > 0);
    if (newCount != null) $("newSellCount").textContent = fmtNumber(newCount);
  }
  function renderOverview(overview, listings, events) {
    setMetric("metricPublished", overview.publishedListings);
    setMetric("metricNew", overview.newInquiries);
    setMetric("metricViews", overview.views30);
    setMetric("metricRequests", overview.inquiries30);
    setMetric("metricSellNew", overview.newSellerSubmissions);
    renderInterest(listings);
    renderActivity(events.slice(0, 8), "recentActivity");
    toggleEmpty("recentActivityEmpty", events.length > 0);
  }
  async function refreshDashboard(quiet) {
    try {
      var result = await Promise.all([
        api("/api/admin/overview"),
        api("/api/admin/inquiries"),
        api("/api/admin/activity"),
        api("/api/admin/sell-submissions")
      ]);
      var overviewResult = result[0];
      listingCache = overviewResult.listings || [];
      renderOverview(overviewResult.overview || {}, listingCache, result[2].events || []);
      renderListingTable(listingCache);
      inquiryCache = result[1].inquiries || [];
      var selectedStatus = $("inquiryStatusFilter").value;
      renderInquiries(selectedStatus ? inquiryCache.filter(function (item) { return item.status === selectedStatus; }) : inquiryCache, true, (overviewResult.overview || {}).newInquiries);
      sellSubmissionCache = result[3].submissions || [];
      renderSellSubmissions(sellSubmissionCache, (overviewResult.overview || {}).newSellerSubmissions);
      renderActivity(result[2].events || [], "activityRows");
      toggleEmpty("activityEmpty", (result[2].events || []).length > 0);
      if (!quiet) showToast("Dashboard refreshed.");
    } catch (error) {
      if (!quiet) showToast(error.message);
    }
  }
  function showView(name) {
    currentTab = name;
    document.querySelectorAll("[data-admin-panel]").forEach(function (panel) { panel.hidden = panel.getAttribute("data-admin-panel") !== name; });
    document.querySelectorAll("[data-admin-view]").forEach(function (button) {
      var active = button.getAttribute("data-admin-view") === name;
      button.classList.toggle("is-active", active);
      if (active) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
    });
  }

  function setConditionalFields() {
    var category = $("listingCategory").value;
    document.querySelectorAll(".home-field").forEach(function (field) { field.hidden = category !== "home"; });
    document.querySelectorAll(".commercial-field").forEach(function (field) { field.hidden = category !== "commercial"; });
    document.querySelectorAll(".plot-field").forEach(function (field) { field.hidden = category !== "plot" && category !== "agricultural"; });
    $("plotDimensionsLabel").textContent = category === "agricultural" ? "Land dimensions or local measure" : "Plot dimensions";
    $("listingPlotDimensions").placeholder = category === "agricultural" ? "Width × depth, acres, or local measure" : "Width × depth, in feet";
  }
  function releaseObjectUrls() {
    objectUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    objectUrls = [];
  }
  function setFiles(files) {
    selectedFiles = files;
    var transfer = new DataTransfer();
    selectedFiles.forEach(function (file) { transfer.items.add(file); });
    $("listingPhotos").files = transfer.files;
  }
  function setVideos(files) {
    selectedVideos = files;
    var transfer = new DataTransfer();
    files.forEach(function (file) { transfer.items.add(file); });
    $("listingVideos").files = transfer.files;
  }
  function renderPhotoPreview() {
    releaseObjectUrls();
    var holder = $("photoPreview");
    holder.replaceChildren();
    keptPhotos.forEach(function (photo, index) {
      var wrapper = el("div", "photo-preview-item");
      var video = photo.kind === "video" || [".mp4", ".webm"].some(function (ext) { return photo.url.toLowerCase().endsWith(ext); });
      var image = document.createElement(video ? "video" : "img"); image.src = photo.url;
      if (video) { image.muted = true; image.playsInline = true; image.preload = "metadata"; }
      else image.alt = photo.alt || "Existing property photograph";
      var remove = el("button", "", "Remove"); remove.type = "button"; remove.setAttribute("aria-label", "Remove media");
      remove.addEventListener("click", function () { keptPhotos.splice(index, 1); $("retainedPhotos").value = JSON.stringify(keptPhotos.map(function (item) { return item.url; })); renderPhotoPreview(); });
      wrapper.append(image, remove); holder.appendChild(wrapper);
    });
    selectedFiles.forEach(function (file, index) {
      var wrapper = el("div", "photo-preview-item");
      var url = URL.createObjectURL(file); objectUrls.push(url);
      var image = document.createElement("img"); image.src = url; image.alt = file.name;
      var remove = el("button", "", "Remove"); remove.type = "button"; remove.setAttribute("aria-label", "Remove " + file.name);
      remove.addEventListener("click", function () { var next = selectedFiles.slice(); next.splice(index, 1); setFiles(next); renderPhotoPreview(); });
      wrapper.append(image, remove); holder.appendChild(wrapper);
    });
    selectedVideos.forEach(function (file, index) {
      var wrapper = el("div", "photo-preview-item");
      var url = URL.createObjectURL(file); objectUrls.push(url);
      var video = document.createElement("video"); video.src = url; video.muted = true; video.playsInline = true; video.preload = "metadata";
      var remove = el("button", "", "Remove"); remove.type = "button"; remove.setAttribute("aria-label", "Remove " + file.name);
      remove.addEventListener("click", function () { var next = selectedVideos.slice(); next.splice(index, 1); setVideos(next); renderPhotoPreview(); });
      wrapper.append(video, remove); holder.appendChild(wrapper);
    });
  }
  function clearListingForm() {
    $("listingForm").reset();
    $("listingId").value = "";
    keptPhotos = [];
    selectedFiles = [];
    selectedVideos = [];
    $("retainedPhotos").value = "[]";
    setMessage($("listingFormMessage"), "", "");
    setConditionalFields();
    renderPhotoPreview();
  }
  function openNewListing() {
    clearListingForm();
    $("listingDialogTitle").textContent = "Add property";
    $("listingDialog").showModal();
  }
  function openEditListing(id) {
    var item = listingCache.find(function (listing) { return listing.id === id; });
    if (!item) return;
    clearListingForm();
    $("listingDialogTitle").textContent = "Edit property";
    $("listingId").value = item.id;
    $("listingTitle").value = item.title || "";
    $("listingCategory").value = item.category;
    $("listingType").value = item.listingType;
    $("listingPrice").value = item.price;
    $("listingStatus").value = item.status;
    $("listingAddress").value = item.address || "";
    $("listingLocality").value = item.locality || "";
    $("listingCity").value = item.city || "";
    $("listingState").value = item.state || "";
    $("listingPincode").value = item.pincode || "";
    $("listingBedrooms").value = item.bedrooms == null ? "" : item.bedrooms;
    $("listingBathrooms").value = item.bathrooms == null ? "" : item.bathrooms;
    $("listingArea").value = item.areaSqft == null ? "" : item.areaSqft;
    $("listingCommercialSubtype").value = item.commercialSubtype || "";
    $("listingPlotDimensions").value = item.plotDimensions || "";
    $("listingFurnishing").value = item.furnishing || "";
    $("listingDescription").value = item.description || "";
    $("listingFeatured").checked = Boolean(item.featured);
    $("listingPhotoAlt").value = "";
    keptPhotos = Array.isArray(item.photos) ? item.photos.slice() : [];
    $("retainedPhotos").value = JSON.stringify(keptPhotos.map(function (photo) { return photo.url; }));
    setConditionalFields();
    renderPhotoPreview();
    $("listingDialog").showModal();
  }

  $("loginForm").addEventListener("submit", async function (event) {
    event.preventDefault();
    var loginForm = event.currentTarget;
    var button = loginForm.querySelector("button[type=submit]");
    button.disabled = true;
    setMessage($("loginMessage"), "Signing in…", "");
    try {
      await loadCsrf();
      var form = new FormData(loginForm);
      var result = await api("/api/admin/login", { method: "POST", body: JSON.stringify({ email: form.get("email"), password: form.get("password") }), headers: { "Content-Type": "application/json" } });
      setSignedIn(result.admin);
      loginForm.reset();
      setMessage($("loginMessage"), "", "");
      await refreshDashboard(true);
      refreshTimer = window.setInterval(function () { refreshDashboard(true); }, 60000);
    } catch (error) {
      setMessage($("loginMessage"), error.message, "error");
    } finally { button.disabled = false; }
  });

  $("logoutButton").addEventListener("click", async function () {
    try { await api("/api/admin/logout", { method: "POST" }); } catch (_) {}
    handleSignedOut();
    csrfToken = "";
  });
  document.querySelectorAll("[data-admin-view]").forEach(function (button) { button.addEventListener("click", function () { showView(button.getAttribute("data-admin-view")); }); });
  document.querySelectorAll("[data-open-view]").forEach(function (button) { button.addEventListener("click", function () { showView(button.getAttribute("data-open-view")); }); });
  $("refreshDashboard").addEventListener("click", function () { refreshDashboard(false); });
  $("newListingButton").addEventListener("click", openNewListing);
  $("closeListingDialog").addEventListener("click", function () { $("listingDialog").close(); });
  $("cancelListingDialog").addEventListener("click", function () { $("listingDialog").close(); });
  $("listingCategory").addEventListener("change", setConditionalFields);
  $("listingPhotos").addEventListener("change", function (event) {
    var next = selectedFiles.concat(Array.prototype.slice.call(event.target.files || []));
    var keptImageCount = keptPhotos.filter(function (p) { return p.kind !== "video" && ![".mp4", ".webm"].some(function (ext) { return p.url.toLowerCase().endsWith(ext); }); }).length;
    if (keptImageCount + next.length > 8) {
      setMessage($("listingFormMessage"), "A property can have at most 8 photographs.", "error");
      next = next.slice(0, Math.max(0, 8 - keptImageCount));
    }
    setFiles(next);
    renderPhotoPreview();
  });
  $("listingVideos").addEventListener("change", function (event) {
    var next = selectedVideos.concat(Array.prototype.slice.call(event.target.files || []));
    var keptCount = keptPhotos.filter(function (p) { return p.kind === "video" || [".mp4", ".webm"].some(function (ext) { return p.url.toLowerCase().endsWith(ext); }); }).length;
    if (keptCount + next.length > 2) {
      setMessage($("listingFormMessage"), "A property can have at most 2 videos.", "error");
      next = next.slice(0, Math.max(0, 2 - keptCount));
    }
    setVideos(next);
    renderPhotoPreview();
  });
  $("listingForm").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    var button = $("saveListingButton");
    var id = $("listingId").value;
    button.disabled = true;
    setMessage($("listingFormMessage"), "Saving property…", "");
    try {
      var response = await api(id ? "/api/admin/listings/" + encodeURIComponent(id) : "/api/admin/listings", {
        method: id ? "PATCH" : "POST",
        body: new FormData(form)
      });
      $("listingDialog").close();
      await refreshDashboard(true);
      showToast(id ? "Property updated." : "Property added.");
    } catch (error) {
      setMessage($("listingFormMessage"), error.message, "error");
    } finally { button.disabled = false; }
  });
  $("listingRows").addEventListener("click", async function (event) {
    var button = event.target.closest("button[data-action]");
    if (!button) return;
    var id = button.dataset.id;
    var item = listingCache.find(function (listing) { return listing.id === id; });
    if (button.dataset.action === "edit") { openEditListing(id); return; }
    try {
      if (button.dataset.action === "archive") {
        if (!window.confirm("Remove “" + (item ? item.title : "this property") + "” from the public website? The record and its activity will remain in the dashboard.")) return;
        await api("/api/admin/listings/" + encodeURIComponent(id), { method: "DELETE" });
        showToast("Property removed from the public website.");
      } else if (button.dataset.action === "restore") {
        await api("/api/admin/listings/" + encodeURIComponent(id) + "/restore", { method: "POST" });
        showToast("Property restored.");
      }
      await refreshDashboard(true);
    } catch (error) { showToast(error.message); }
  });
  $("inquiryRows").addEventListener("change", async function (event) {
    var select = event.target.closest("select[data-id]");
    if (!select) return;
    try {
      await api("/api/admin/inquiries/" + encodeURIComponent(select.dataset.id), { method: "PATCH", body: JSON.stringify({ status: select.value }), headers: { "Content-Type": "application/json" } });
      showToast("Viewing request status updated.");
      await refreshDashboard(true);
    } catch (error) { showToast(error.message); }
  });
  $("inquiryRows").addEventListener("click", async function (event) {
    var button = event.target.closest("button.whatsapp-retry[data-id]");
    if (button) {
      button.disabled = true;
      try {
        var result = await api("/api/admin/inquiries/" + encodeURIComponent(button.dataset.id) + "/notify", { method: "POST" });
        showToast(result.whatsappStatus === "sent" ? "WhatsApp alert sent." : "WhatsApp alert could not be sent. Check the server configuration.");
        await refreshDashboard(true);
      } catch (error) { showToast(error.message); }
      finally { button.disabled = false; }
      return;
    }
    var remove = event.target.closest("button.inquiry-delete[data-id]");
    if (!remove) return;
    var item = inquiryCache.find(function (inquiry) { return inquiry.id === remove.dataset.id; });
    if (!window.confirm("Permanently delete the stored contact details for " + (item ? item.name : "this visitor") + "? This cannot be undone.")) return;
    remove.disabled = true;
    try {
      await api("/api/admin/inquiries/" + encodeURIComponent(remove.dataset.id), { method: "DELETE" });
      showToast("Visitor details deleted.");
      await refreshDashboard(true);
    } catch (error) { showToast(error.message); }
    finally { remove.disabled = false; }
  });
  $("inquiryStatusFilter").addEventListener("change", async function () {
    try {
      renderInquiries(this.value ? inquiryCache.filter(function (item) { return item.status === this.value; }, this) : inquiryCache, false);
    } catch (error) { showToast(error.message); }
  });
  $("sellStatusFilter").addEventListener("change", function () {
    renderSellSubmissions(sellSubmissionCache);
  });
  $("sellSubmissionRows").addEventListener("click", async function (event) {
    var button = event.target.closest("button[data-sell-action]");
    if (!button) return;
    var id = button.dataset.id;
    var item = sellSubmissionCache.find(function (submission) { return submission.id === id; });
    if (button.dataset.sellAction === "delete") {
      if (!window.confirm("Permanently delete this Sell submission and its uploaded photos and videos?")) return;
      button.disabled = true;
      try {
        await api("/api/admin/sell-submissions/" + encodeURIComponent(id), { method: "DELETE" });
        showToast("Sell submission and uploaded files deleted.");
        await refreshDashboard(true);
      } catch (error) { showToast(error.message); }
      finally { button.disabled = false; }
      return;
    }
    if (button.dataset.sellAction === "save") {
      var card = button.closest(".seller-card");
      var statusField = card.querySelector('select[data-field="status"]');
      var notesField = card.querySelector(".seller-notes");
      button.disabled = true;
      try {
        await api("/api/admin/sell-submissions/" + encodeURIComponent(id), {
          method: "PATCH",
          body: JSON.stringify({ status: statusField.value, adminNotes: notesField.value }),
          headers: { "Content-Type": "application/json" }
        });
        showToast("Sell follow-up saved.");
        await refreshDashboard(true);
      } catch (error) { showToast(error.message); }
      finally { button.disabled = false; }
    }
  });
  $("passwordForm").addEventListener("submit", async function (event) {
    event.preventDefault();
    var form = event.currentTarget;
    var submit = form.querySelector("button[type=submit]");
    var values = new FormData(form);
    submit.disabled = true;
    setMessage($("passwordMessage"), "Updating password…", "");
    try {
      await api("/api/admin/password", { method: "PATCH", body: JSON.stringify({ currentPassword: values.get("currentPassword"), newPassword: values.get("newPassword") }), headers: { "Content-Type": "application/json" } });
      form.reset();
      setMessage($("passwordMessage"), "Password changed. Your current session remains active.", "success");
    } catch (error) { setMessage($("passwordMessage"), error.message, "error"); }
    finally { submit.disabled = false; }
  });

  async function initialize() {
    try {
      await loadCsrf();
      var response = await fetch("/api/admin/session", { credentials: "same-origin", headers: { Accept: "application/json" } });
      if (!response.ok) return;
      var result = await response.json();
      csrfToken = result.csrfToken || csrfToken;
      setSignedIn(result.admin);
      await refreshDashboard(true);
      refreshTimer = window.setInterval(function () { refreshDashboard(true); }, 60000);
    } catch (error) {
      setMessage($("loginMessage"), error.message, "error");
    }
  }

  initialize();
})();
