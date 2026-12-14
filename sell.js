(function () {
  "use strict";

  var form = document.getElementById("sellForm");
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
    status.classList.toggle("is-success", kind === "success");
  }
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
    var transfer = new DataTransfer();
    selectedFiles.forEach(function (file) { transfer.items.add(file); });
    mediaInput.files = transfer.files;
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

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    var formData = new FormData(form);
    submitButton.disabled = true;
    setStatus("Sending your property details…", "");
    try {
      var response = await fetch("/api/sell", { method: "POST", body: formData, headers: { Accept: "application/json" } });
      var result = await response.json().catch(function () { return {}; });
      if (!response.ok) throw new Error(result.error || "Your submission could not be sent. Please try again.");
      form.reset();
      selectedFiles = [];
      syncFiles();
      renderPreview();
      setStatus(result.message || "Thank you. The property team will contact you to confirm the details.", "success");
    } catch (error) {
      setStatus(error.message || "Your submission could not be sent. Please try again.", "error");
    } finally {
      submitButton.disabled = false;
    }
  });
})();
