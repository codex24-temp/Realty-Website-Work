(function () {
  "use strict";

  var form = document.getElementById("sellForm");
  var heading = document.getElementById("sellFormHeading");
  var steps = document.getElementById("sellSteps");
  var panels = form.querySelectorAll("[data-sell-step]");
  var navigation = document.querySelectorAll("[data-go-step]");
  var contactReview = document.getElementById("sellContactReview");
  var propertyReview = document.getElementById("sellPropertyReview");
  var success = document.getElementById("sellSuccess");
  var currentStep = 0;
  var sending = false;
  var mediaInput = document.getElementById("sellMedia");
  var preview = document.getElementById("sellMediaPreview");
  var status = document.getElementById("sellStatus");
  var submitButton = document.getElementById("sellSubmit");
  var selectedFiles = [];
  var objectUrls = [];
  var maxFiles = 12;
  var maxFileSize = 40 * 1024 * 1024;
  var maxTotalSize = 180 * 1024 * 1024;
  var supportedTypes = {
    "image/jpeg": true, "image/png": true, "image/webp": true, "image/heic": true, "image/heif": true,
    "video/mp4": true, "video/quicktime": true, "video/webm": true
  };
  var supportedExtensions = { jpg: true, jpeg: true, png: true, webp: true, heic: true, heif: true, mp4: true, mov: true, webm: true };

  function setStatus(message, kind) {
    status.textContent = message || "";
    status.classList.toggle("is-error", kind === "error");
    if (message) status.scrollIntoView({ block: "nearest" });
  }

  function reviewRow(list, label, value) {
    if (!value) return;
    var row = document.createElement("div");
    var term = document.createElement("dt");
    var detail = document.createElement("dd");
    term.textContent = label;
    detail.textContent = value;
    row.append(term, detail);
    list.appendChild(row);
  }

  function buildReview() {
    var fields = form.elements;
    function value(name) { return fields.namedItem(name).value.trim(); }
    contactReview.replaceChildren();
    propertyReview.replaceChildren();
    reviewRow(contactReview, "Name", value("name"));
    reviewRow(contactReview, "Phone number", value("phone"));
    reviewRow(contactReview, "Email", value("email"));
    reviewRow(propertyReview, "Property type", fields.category.selectedOptions[0].text);
    reviewRow(propertyReview, "Property title", value("propertyTitle"));
    reviewRow(propertyReview, "Location", [value("locality"), value("city"), value("state")].filter(Boolean).join(", "));
    var price = value("askingPrice");
    var area = value("areaSqft");
    if (price) reviewRow(propertyReview, "Expected price", window.Realty.format.inr(Number(price)));
    if (area) reviewRow(propertyReview, "Area", window.Realty.format.number(Number(area)) + " sq ft");
    reviewRow(propertyReview, "Description", value("description"));
    reviewRow(propertyReview, "Photos and videos", selectedFiles.map(function (file) { return file.name; }).join(", "));
  }

  function updateNavigation() {
    navigation.forEach(function (button) {
      var target = Number(button.dataset.goStep);
      button.disabled = sending || target >= currentStep;
      if (target === currentStep && steps.contains(button)) button.setAttribute("aria-current", "step");
      else button.removeAttribute("aria-current");
    });
    submitButton.disabled = sending;
    form.elements.consent.disabled = sending;
  }

  function showStep(index) {
    if (index === panels.length - 1) buildReview();
    preview.querySelectorAll("video").forEach(function (video) { video.pause(); });
    currentStep = index;
    panels.forEach(function (panel, i) { panel.hidden = i !== index; });
    updateNavigation();
    setStatus("");
    var title = panels[index].querySelector("h3");
    title.focus({ preventScroll: true });
    if (window.matchMedia("(max-width: 720px)").matches || steps.getBoundingClientRect().top < 0 || title.getBoundingClientRect().bottom > window.innerHeight - 100) {
      steps.scrollIntoView({ block: "start" });
    }
  }

  navigation.forEach(function (button) {
    button.addEventListener("click", function () {
      var target = Number(button.dataset.goStep);
      if (target < currentStep && !sending) showStep(target);
    });
  });
  updateNavigation();

  function validateStep(index) {
    var fields = panels[index].querySelectorAll("input, select, textarea");
    for (var i = 0; i < fields.length; i++) {
      var field = fields[i];
      var value = field.value.trim();
      field.setCustomValidity("");
      if (field.required && field.value && !value) {
        field.setCustomValidity("Please fill in this field.");
      } else if (field.name === "phone" && value && !/^\d{10,15}$/.test(value.replace(/\D/g, ""))) {
        field.setCustomValidity("Enter a phone number with 10 to 15 digits.");
      } else if (field.name === "email" && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        field.setCustomValidity("Enter a valid email address or leave this field blank.");
      }
      if (field.validity.valid) continue;
      if (index !== currentStep) showStep(index);
      field.scrollIntoView({ block: "center" });
      field.reportValidity();
      return false;
    }
    return true;
  }

  form.addEventListener("input", function (event) {
    if (event.target.validity && event.target.validity.customError) event.target.setCustomValidity("");
  });

  function readableSize(bytes) {
    return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
  }
  function supported(file) {
    var extension = String(file.name.split(".").pop() || "").toLowerCase();
    return Boolean(supportedTypes[file.type] || supportedExtensions[extension]);
  }
  function fileKey(file) { return [file.name, file.size, file.lastModified].join("|"); }
  function releaseUrls() {
    objectUrls.forEach(function (url) { URL.revokeObjectURL(url); });
    objectUrls = [];
  }
  function syncFiles() {
    try {
      var transfer = new DataTransfer();
      selectedFiles.forEach(function (file) { transfer.items.add(file); });
      mediaInput.files = transfer.files;
    } catch (_) {
      // Some mobile browsers cannot assign FileList. We submit selectedFiles directly.
      mediaInput.value = "";
    }
  }
  function renderPreview() {
    releaseUrls();
    preview.replaceChildren();
    if (!selectedFiles.length) return;
    selectedFiles.forEach(function (file, index) {
      var card = document.createElement("article");
      card.className = "sell-media-item";
      var url = URL.createObjectURL(file);
      objectUrls.push(url);
      if (file.type.indexOf("video/") === 0 || /\.(mp4|mov|webm)$/i.test(file.name)) {
        var video = document.createElement("video");
        video.src = url;
        video.controls = true;
        video.playsInline = true;
        video.preload = "metadata";
        video.setAttribute("aria-label", "Preview " + file.name);
        card.appendChild(video);
      } else {
        var image = document.createElement("img");
        image.src = url;
        image.alt = "Preview of " + file.name;
        image.loading = "lazy";
        image.onerror = function () { image.hidden = true; card.classList.add("is-unpreviewable"); };
        card.appendChild(image);
      }
      var details = document.createElement("div");
      details.className = "sell-media-details";
      var name = document.createElement("span");
      name.textContent = file.name;
      var size = document.createElement("small");
      size.textContent = readableSize(file.size);
      details.append(name, size);
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "sell-media-remove";
      remove.textContent = "Remove";
      remove.setAttribute("aria-label", "Remove " + file.name);
      remove.addEventListener("click", function () {
        selectedFiles.splice(index, 1);
        syncFiles();
        renderPreview();
        setStatus("", "");
      });
      card.append(details, remove);
      preview.appendChild(card);
    });
  }

  mediaInput.addEventListener("change", function () {
    var incoming = Array.prototype.slice.call(mediaInput.files || []);
    var next = selectedFiles.slice();
    var keys = new Set(next.map(fileKey));
    var issue = "";
    incoming.forEach(function (file) {
      if (keys.has(fileKey(file))) return;
      if (!supported(file)) { issue = "One or more files use an unsupported format."; return; }
      if (file.size > maxFileSize) { issue = "Each photo or video must be 40 MB or smaller."; return; }
      if (next.length >= maxFiles) { issue = "You can add up to 12 photos and videos."; return; }
      if (next.reduce(function (sum, item) { return sum + item.size; }, file.size) > maxTotalSize) { issue = "Keep all selected files together under 180 MB."; return; }
      keys.add(fileKey(file));
      next.push(file);
    });
    selectedFiles = next;
    syncFiles();
    renderPreview();
    setStatus(issue, issue ? "error" : "");
  });

  async function sendEnquiry() {
    var formData = new FormData(form);
    formData.delete("media");
    selectedFiles.forEach(function (file) { formData.append("media", file); });
    sending = true;
    updateNavigation();
    setStatus("Sending your property details…", "");
    try {
      var response = await fetch("/api/sell", { method: "POST", body: formData, headers: { Accept: "application/json" } });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok || !result.ok) {
        setStatus(result.error || "Your submission could not be sent. Please try again.", "error");
        return;
      }
    } catch (_) {
      setStatus("Check your connection and try sending your details again.", "error");
      return;
    } finally {
      sending = false;
      updateNavigation();
    }
    form.reset();
    selectedFiles = [];
    renderPreview();
    contactReview.replaceChildren();
    propertyReview.replaceChildren();
    form.hidden = heading.hidden = steps.hidden = true;
    document.getElementById("sellSuccessMessage").textContent = result.message || "The property team will contact you to confirm your details.";
    success.hidden = false;
    success.focus({ preventScroll: true });
    success.scrollIntoView({ block: "center" });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (sending || form.hidden) return;
    // Enter may trigger the first submit button even when its step is hidden.
    for (var i = 0; i <= currentStep; i++) {
      if (!validateStep(i)) return;
    }
    if (currentStep < panels.length - 1) showStep(currentStep + 1);
    else sendEnquiry();
  });

  document.getElementById("sellAgain").addEventListener("click", function () {
    success.hidden = true;
    form.hidden = heading.hidden = steps.hidden = false;
    showStep(0);
  });
})();
