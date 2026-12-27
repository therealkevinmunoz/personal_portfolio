/* Signature Capture (POC) — core.
 *
 * Flow: the pad's buttons queue an intent in sessionStorage (the PNG is
 * uploaded right away, so only its fileKey + a preview are held); the queue is
 * flushed to the record on `*.edit.submit.success`, i.e. after Kintone's own
 * save. Attachment values cannot be read or written through the edit-screen
 * event object, so REST is the only route in — and writing *after* the UI save
 * is what keeps the record's revision from moving under the open form, which
 * is what produced the "record has been updated" error.
 *
 * Exposes window.SignatureCore.{parseConfig, mount, flush, takeReloadFlag}.
 * `api` supplies appId()/recordId() so desktop and mobile share the logic.
 */
(function () {
  "use strict";

  // --- pointer-based signature pad ---------------------------------------
  function SignaturePad(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.penColor = opts.penColor || "#111827";
    this.penWidth = Number(opts.penWidth) || 2.5;
    this.points = [];
    this.drawing = false;
    this.hasInk = false;
    this._resize();
    this._bind();
  }

  SignaturePad.prototype._resize = function () {
    var ratio = Math.max(window.devicePixelRatio || 1, 1);
    var rect = this.canvas.getBoundingClientRect();
    // Keep a crisp line on high-DPI phones.
    this.canvas.width = Math.round(rect.width * ratio);
    this.canvas.height = Math.round(rect.height * ratio);
    this.ctx.scale(ratio, ratio);
    this.ctx.lineJoin = "round";
    this.ctx.lineCap = "round";
    this.ctx.strokeStyle = this.penColor;
    this.ctx.lineWidth = this.penWidth;
    // Never fill the background — export stays transparent.
  };

  SignaturePad.prototype._pos = function (e) {
    var rect = this.canvas.getBoundingClientRect();
    var src = e.touches && e.touches[0] ? e.touches[0] : e;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  };

  SignaturePad.prototype._bind = function () {
    var self = this;
    var start = function (e) {
      e.preventDefault();
      self.drawing = true;
      self.points = [self._pos(e)];
    };
    var move = function (e) {
      if (!self.drawing) return;
      e.preventDefault();
      self.points.push(self._pos(e));
      self._render();
      self.hasInk = true;
    };
    var end = function () { self.drawing = false; self.points = []; };

    // Pointer Events cover mouse, touch and pen; fall back for old Safari.
    if (window.PointerEvent) {
      this.canvas.addEventListener("pointerdown", start);
      this.canvas.addEventListener("pointermove", move);
      window.addEventListener("pointerup", end);
    } else {
      this.canvas.addEventListener("mousedown", start);
      this.canvas.addEventListener("mousemove", move);
      window.addEventListener("mouseup", end);
      this.canvas.addEventListener("touchstart", start, { passive: false });
      this.canvas.addEventListener("touchmove", move, { passive: false });
      window.addEventListener("touchend", end);
    }
  };

  // Quadratic smoothing over the last three points for a natural line.
  SignaturePad.prototype._render = function () {
    var p = this.points;
    var n = p.length;
    if (n < 3) return;
    var c = (p[n - 3].x + p[n - 2].x) / 2;
    var d = (p[n - 3].y + p[n - 2].y) / 2;
    var e = (p[n - 2].x + p[n - 1].x) / 2;
    var f = (p[n - 2].y + p[n - 1].y) / 2;
    this.ctx.beginPath();
    this.ctx.moveTo(c, d);
    this.ctx.quadraticCurveTo(p[n - 2].x, p[n - 2].y, e, f);
    this.ctx.stroke();
  };

  SignaturePad.prototype.clear = function () {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hasInk = false;
  };

  SignaturePad.prototype.toDataURL = function () {
    return this.canvas.toDataURL("image/png");
  };

  // Redraw a queued signature after the edit screen is reloaded. The context is
  // already scaled by devicePixelRatio, so draw at CSS size.
  SignaturePad.prototype.fromDataURL = function (dataUrl) {
    var self = this;
    var rect = this.canvas.getBoundingClientRect();
    var img = new Image();
    img.onload = function () {
      self.ctx.drawImage(img, 0, 0, rect.width, rect.height);
      self.hasInk = true; // re-saving the restored signature must stay possible
    };
    img.src = dataUrl;
  };

  SignaturePad.prototype.toBlob = function (cb) {
    if (this.canvas.toBlob) {
      this.canvas.toBlob(cb, "image/png"); // transparent PNG
    } else {
      // Old Safari fallback.
      var data = this.canvas.toDataURL("image/png").split(",")[1];
      var bin = atob(data);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      cb(new Blob([arr], { type: "image/png" }));
    }
  };

  // --- pending-change store ------------------------------------------------
  // sessionStorage: per-tab and temporary, which is what an unsaved edit is.
  var STASH = "sigpoc:pending:";
  var RELOAD = "sigpoc:reload:";

  function stashKey(api) { return STASH + api.appId() + ":" + api.recordId(); }

  function readStash(api) {
    try {
      return JSON.parse(sessionStorage.getItem(stashKey(api)) || "{}") || {};
    } catch (e) {
      return {};
    }
  }

  function writeStash(api, stash) {
    try {
      if (!Object.keys(stash).length) {
        sessionStorage.removeItem(stashKey(api));
        return true;
      }
      sessionStorage.setItem(stashKey(api), JSON.stringify(stash));
      return true;
    } catch (e) {
      // Quota: the preview is the only bulky part, so drop it and keep the key.
      try {
        Object.keys(stash).forEach(function (k) { delete stash[k].dataUrl; });
        sessionStorage.setItem(stashKey(api), JSON.stringify(stash));
        return true;
      } catch (e2) {
        return false;
      }
    }
  }

  function setStashEntry(api, fieldCode, entry) {
    var stash = readStash(api);
    stash[fieldCode] = entry;
    return writeStash(api, stash);
  }

  function removeStashEntry(api, fieldCode) {
    var stash = readStash(api);
    delete stash[fieldCode];
    return writeStash(api, stash);
  }

  function takeReloadFlag(appId, recordId) {
    try {
      var key = RELOAD + appId + ":" + recordId;
      if (!sessionStorage.getItem(key)) return false;
      sessionStorage.removeItem(key); // consume first — never loop on reload
      return true;
    } catch (e) {
      return false;
    }
  }

  // --- config -------------------------------------------------------------
  // Settings hold a list of pads; each pad pairs one blank-space element with
  // one attachment field. Older single-pad configs are migrated on read.
  function parseConfig(config) {
    var pads = [];
    try {
      pads = JSON.parse(config.pads || "[]");
    } catch (e) {
      pads = [];
    }
    if (!Array.isArray(pads)) pads = [];
    if (!pads.length && config.spaceId && config.attachmentField) {
      pads = [{
        spaceId: config.spaceId,
        attachmentField: config.attachmentField,
        label: config.label,
      }];
    }
    return pads
      .filter(function (p) { return p && p.spaceId && p.attachmentField; })
      .map(function (p) {
        return {
          spaceId: p.spaceId,
          attachmentField: p.attachmentField,
          label: p.label || "Customer signature",
          penColor: config.penColor || "#111827",
          penWidth: config.penWidth || "2.5",
        };
      });
  }

  // --- upload -------------------------------------------------------------
  function dataUrlToBlob(dataUrl) {
    var bin = atob(dataUrl.split(",")[1]);
    var arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: "image/png" });
  }

  function uploadBlob(blob) {
    var form = new FormData();
    form.append("__REQUEST_TOKEN__", kintone.getRequestToken());
    form.append("file", blob, "signature-" + Date.now() + ".png");
    return fetch(kintone.api.url("/k/v1/file.json", true), {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      body: form,
    })
      .then(function (res) {
        if (!res.ok) throw new Error("Upload failed (" + res.status + ")");
        return res.json();
      })
      .then(function (json) { return json.fileKey; });
  }

  // The edit-screen event object cannot expose attachment values, so the only
  // way to know whether the field already holds a file is to ask the record.
  function readAttachment(api, fieldCode) {
    var url = kintone.api.url("/k/v1/record.json", true);
    return kintone.api(url, "GET", { app: api.appId(), id: api.recordId() }).then(function (resp) {
      var field = resp.record[fieldCode];
      if (!field) throw new Error('Field "' + fieldCode + '" is not on this app.');
      return field.value || [];
    });
  }

  // --- flush to the record -------------------------------------------------
  function putRecord(api, stash) {
    var body = { app: api.appId(), id: api.recordId(), revision: -1, record: {} };
    Object.keys(stash).forEach(function (fieldCode) {
      var entry = stash[fieldCode];
      body.record[fieldCode] = {
        value: entry.action === "clear" ? [] : [{ fileKey: entry.fileKey }],
      };
    });
    return kintone.api(kintone.api.url("/k/v1/record.json", true), "PUT", body);
  }

  // An upload fileKey is single-use and expires after 3 days, so a stash that
  // outlived its key is re-uploaded from the stored preview and retried once.
  function reuploadStash(api, stash) {
    var jobs = Object.keys(stash)
      .filter(function (k) { return stash[k].action !== "clear" && stash[k].dataUrl; })
      .map(function (k) {
        return uploadBlob(dataUrlToBlob(stash[k].dataUrl)).then(function (fileKey) {
          stash[k].fileKey = fileKey;
        });
      });
    if (!jobs.length) return Promise.reject(new Error("no-retry"));
    return Promise.all(jobs).then(function () { return putRecord(api, stash); });
  }

  // Called from *.edit.submit.success — the record is already saved, so this
  // write cannot collide with the form. Returns null when nothing is queued.
  function flush(api, pads) {
    var all = readStash(api);
    var stash = {};
    pads.forEach(function (p) {
      if (all[p.attachmentField]) stash[p.attachmentField] = all[p.attachmentField];
    });
    if (!Object.keys(stash).length) return null;

    return putRecord(api, stash)
      .catch(function (err) {
        // Surface the original failure if the re-upload retry can't run.
        return reuploadStash(api, stash).catch(function () { throw err; });
      })
      .then(function () {
        var remaining = readStash(api);
        Object.keys(stash).forEach(function (k) { delete remaining[k]; });
        writeStash(api, remaining);
        try {
          // Signal the detail screen to re-read the record it is about to show.
          sessionStorage.setItem(RELOAD + api.appId() + ":" + api.recordId(), "1");
        } catch (e) { /* reload is a nicety, not a requirement */ }
      })
      .catch(function (err) {
        // Keep the stash: the next save of this record retries it.
        window.alert(
          "The record was saved, but the signature could not be attached.\n" +
          ((err && (err.message || err.error)) || "Unknown error") +
          "\n\nReopen the record and save again to retry."
        );
      });
  }

  function errText(err, fallback) {
    return (err && (err.message || err.error)) || fallback;
  }

  // --- mount --------------------------------------------------------------
  function mount(spaceEl, config, api) {
    if (!spaceEl || spaceEl.getAttribute("data-sigpoc-mounted")) return;
    spaceEl.setAttribute("data-sigpoc-mounted", "1");

    var wrap = document.createElement("div");
    wrap.className = "sigpoc-wrap";
    wrap.innerHTML =
      '<div class="sigpoc-label"></div>' +
      '<canvas class="sigpoc-canvas" role="img"></canvas>' +
      '<div class="sigpoc-actions">' +
      '  <button type="button" class="sigpoc-btn sigpoc-btn-primary sigpoc-save">Save signature</button>' +
      '  <button type="button" class="sigpoc-btn sigpoc-clear">Clear</button>' +
      '  <button type="button" class="sigpoc-btn sigpoc-btn-danger sigpoc-delete">Delete</button>' +
      "</div>" +
      '<div class="sigpoc-msg" role="status"></div>';
    spaceEl.appendChild(wrap);

    wrap.querySelector(".sigpoc-label").textContent = config.label || "Customer signature";
    var canvas = wrap.querySelector(".sigpoc-canvas");
    canvas.setAttribute("aria-label", "Sign here: " + (config.label || "Customer signature"));
    var msg = wrap.querySelector(".sigpoc-msg");
    var pad = new SignaturePad(canvas, config);

    var saveBtn = wrap.querySelector(".sigpoc-save");
    var clearBtn = wrap.querySelector(".sigpoc-clear");
    var deleteBtn = wrap.querySelector(".sigpoc-delete");
    function busy(on) { saveBtn.disabled = on; deleteBtn.disabled = on; }
    function say(text, cls) { msg.textContent = text; msg.className = "sigpoc-msg" + (cls ? " " + cls : ""); }

    // A queued signature survives a reload of the edit screen in this tab.
    var queued = readStash(api)[config.attachmentField];
    if (queued && queued.action === "clear") {
      say("Deletion queued — save the record to remove the signature.", "ok");
    } else if (queued) {
      if (queued.dataUrl) pad.fromDataURL(queued.dataUrl);
      say("Signature captured — save the record to attach it.", "ok");
    }

    // Clear only wipes the pad — it never touches the attachment field. A
    // signature already captured stays queued, so say so rather than implying
    // the wiped pad undid it.
    clearBtn.addEventListener("click", function () {
      pad.clear();
      var pending = readStash(api)[config.attachmentField];
      if (pending && pending.action === "set") {
        say("Pad cleared. The captured signature is still queued — use Delete to remove it.");
      } else {
        say("Pad cleared.");
      }
    });

    // Delete targets the attachment field only — the pad is left as it is.
    // Nothing is queued unless there is actually a signature to remove.
    deleteBtn.addEventListener("click", function () {
      busy(true);
      say("Checking…");
      readAttachment(api, config.attachmentField)
        .then(function (files) {
          var pending = readStash(api)[config.attachmentField];
          var captured = pending && pending.action === "set";
          if (!files.length && !captured) {
            say("There is no signature to delete.");
          } else if (!files.length) {
            // Nothing stored yet: drop the capture instead of queueing a write.
            removeStashEntry(api, config.attachmentField);
            say("Captured signature discarded — nothing was stored on the record.", "ok");
          } else if (setStashEntry(api, config.attachmentField, { action: "clear" })) {
            say("Deletion queued — save the record to remove the signature.", "ok");
          } else {
            say("The deletion could not be queued in this browser.", "err");
          }
        })
        .catch(function (err) { say(errText(err, "Could not check the attachment field."), "err"); })
        .then(function () { busy(false); });
    });

    saveBtn.addEventListener("click", function () {
      if (!pad.hasInk) {
        say("Please sign before saving.", "err");
        return;
      }
      busy(true);
      say("Uploading…");
      var dataUrl = pad.toDataURL();
      pad.toBlob(function (blob) {
        uploadBlob(blob)
          .then(function (fileKey) {
            var ok = setStashEntry(api, config.attachmentField, {
              action: "set",
              fileKey: fileKey,
              dataUrl: dataUrl,
            });
            say(
              ok
                ? "Signature captured — save the record to attach it."
                : "Signature uploaded, but it could not be queued in this browser.",
              ok ? "ok" : "err"
            );
          })
          .catch(function (err) { say(errText(err, "Upload failed."), "err"); })
          .then(function () { busy(false); });
      });
    });
  }

  window.SignatureCore = {
    mount: mount,
    parseConfig: parseConfig,
    flush: flush,
    takeReloadFlag: takeReloadFlag,
  };
})();
