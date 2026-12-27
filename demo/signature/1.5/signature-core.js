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
    this.strokes = 0; // drawn with the button held, a finger or a stylus
    this.passes = []; // drawn by moving the mouse
    this.fit();
    this._bind();
  }

  // Match the canvas to its size on screen, keeping anything already drawn.
  SignaturePad.prototype.fit = function () {
    var ratio = Math.max(window.devicePixelRatio || 1, 1); // crisp on high-DPI screens
    var w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || (w === this.w && h === this.h && ratio === this.ratio)) return;
    var kept = null;
    if (this.hasInk) {
      kept = document.createElement("canvas");
      kept.width = this.canvas.width; kept.height = this.canvas.height;
      kept.getContext("2d").drawImage(this.canvas, 0, 0);
    }
    var oldW = this.w, oldH = this.h;
    this.w = w; this.h = h; this.ratio = ratio;
    this.canvas.width = Math.round(w * ratio);
    this.canvas.height = Math.round(h * ratio);
    this.ctx.scale(ratio, ratio);
    this.ctx.lineJoin = "round";
    this.ctx.lineCap = "round";
    this.ctx.strokeStyle = this.penColor;
    this.ctx.lineWidth = this.penWidth;
    if (kept) {
      var k = Math.min(1, w / oldW, h / oldH);
      this.ctx.drawImage(kept, 0, 0, oldW * k, oldH * k);
    }
    // Never fill the background — export stays transparent.
  };

  SignaturePad.prototype._pos = function (e) {
    var rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  // Mouse: moving over the pad draws, with no button held. A click lifts the pen
  // and another puts it back down. Holding the button and dragging works too;
  // after a drag the pen only draws while held, until the next click.
  // Finger or stylus: drag to draw. One pointer at a time, so a resting palm or
  // second finger is ignored.
  SignaturePad.prototype._bind = function () {
    var self = this, canvas = this.canvas;
    var active = null; // pointerId held down
    var from = null;   // where it went down
    var dragged = false;
    this.lifted = false;
    this.inside = false;

    var begin = function (e, hover) {
      self.points = [self._pos(e)];
      self.drawing = true;
      self.hovering = hover;
      if (hover) self.passes.push({ first: self.points[0], last: self.points[0], length: 0 });
    };
    var add = function (e) {
      // Fast strokes: use every position the device recorded, not one per frame.
      var all = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      (all.length ? all : [e]).forEach(function (x) {
        var p = self._pos(x), last = self.points[self.points.length - 1];
        if (p.x === last.x && p.y === last.y) return;
        if (self.hovering) {
          var pass = self.passes[self.passes.length - 1];
          pass.length += Math.hypot(p.x - last.x, p.y - last.y);
          pass.last = p;
        }
        self.points.push(p);
        self._render();
      });
    };
    var end = function () { self.drawing = false; self.points = []; };
    // Only the pointer crossing the pad in a line, not writing.
    var onlyPassedOver = function () {
      var p = self.passes[0];
      return !self.strokes && self.passes.length === 1 && p.length < 1.15 * Math.hypot(p.last.x - p.first.x, p.last.y - p.first.y) + 4;
    };

    canvas.addEventListener("pointerdown", function (e) {
      if (active !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
      e.preventDefault();
      active = e.pointerId;
      from = self._pos(e);
      dragged = false;
      try { canvas.setPointerCapture(active); } catch (x) { /* drawing still works without it */ }
      if (e.pointerType !== "mouse") begin(e, false);
    });

    canvas.addEventListener("pointermove", function (e) {
      if (active !== null) {
        if (e.pointerId !== active) return;
        e.preventDefault();
        var p = self._pos(e);
        if (!dragged && Math.hypot(p.x - from.x, p.y - from.y) > 4) {
          dragged = true;
          if (e.pointerType === "mouse") {
            end();
            if (onlyPassedOver()) self.clear(); // the way in to a held signature
            self.points = [from];
            self.drawing = true;
            self.hovering = false;
          }
          self.strokes++;
        }
        if (self.drawing && (dragged || e.pointerType !== "mouse")) add(e);
        return;
      }
      if (e.pointerType !== "mouse" || self.lifted) return;
      if (!self.drawing) begin(e, true); else add(e);
      self._changed();
    });

    var release = function (e) {
      if (e.pointerId !== active) return;
      active = null;
      if (e.pointerType === "mouse") self.lifted = dragged || !self.lifted;
      else if (!dragged && e.type === "pointerup") { self._dot(from); self.strokes++; }
      end();
      self._changed();
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);

    canvas.addEventListener("pointerenter", function (e) { if (e.pointerType === "mouse") { self.inside = true; self._changed(); } });
    canvas.addEventListener("pointerleave", function (e) {
      if (e.pointerType !== "mouse" || active !== null) return;
      self.inside = false;
      end();
      if (onlyPassedOver()) self.clear();
      self._changed();
    });

    // Some in-app browsers scroll the page despite touch-action.
    ["touchstart", "touchmove"].forEach(function (n) {
      canvas.addEventListener(n, function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    });
  };

  // Tell the pad's owner when its ink or hint may have changed.
  SignaturePad.prototype._changed = function () {
    var now = [this.hasInk, this.hint()].join();
    if (now === this.was) return;
    this.was = now;
    if (this.onChange) this.onChange();
  };

  SignaturePad.prototype.hint = function () {
    if (!this.inside || !this.hasInk) return "";
    return this.lifted ? "Click to keep signing" : "Click to lift the pen";
  };

  // A tap, such as the dot on an i.
  SignaturePad.prototype._dot = function (p) {
    this.ctx.beginPath();
    this.ctx.arc(p.x, p.y, this.penWidth * 0.7, 0, Math.PI * 2);
    this.ctx.fillStyle = this.penColor;
    this.ctx.fill();
    this.hasInk = true;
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
    if (!this.hasInk) {
      this.hasInk = true;
      this._changed();
    }
  };

  SignaturePad.prototype.clear = function () {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hasInk = false;
    this.strokes = 0;
    this.passes = [];
    this.points = [];
    this.drawing = false;
  };

  SignaturePad.prototype.toDataURL = function () {
    return this.canvas.toDataURL("image/png");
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
          nameField: p.nameField || "",
          dateField: p.dateField || "",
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
  function readRecord(api) {
    var url = kintone.api.url("/k/v1/record.json", true);
    return kintone.api(url, "GET", { app: api.appId(), id: api.recordId() }).then(function (resp) { return resp.record; });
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
  var svg = function (d) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>";
  };
  var ICONS = {
    save: svg('<path d="M4 17.5V21h3.5L18.6 9.9a2.2 2.2 0 0 0 0-3.1l-.4-.4a2.2 2.2 0 0 0-3.1 0L4 17.5Z"/><path d="M13 21h8"/>'),
    clear: svg('<path d="m7 21-4.3-4.3a2 2 0 0 1 0-2.8L12.6 4a2 2 0 0 1 2.8 0l5.6 5.6a2 2 0 0 1 0 2.8L13 21"/><path d="M21 21H7"/><path d="m6 11 8 8"/>'),
    again: svg('<path d="M3 12a9 9 0 0 1 15.4-6.3L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.4 6.3L3 16"/><path d="M3 21v-5h5"/>'),
    remove: svg('<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/>'),
    undo: svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  };

  // Text of a name field: plain text, or the names in a user/group field.
  function nameText(field) {
    var v = field && field.value;
    if (Array.isArray(v)) return v.map(function (x) { return (x && (x.name || x.code)) || ""; }).filter(Boolean).join(", ");
    if (v && typeof v === "object") return v.name || v.code || "";
    return v ? String(v).trim() : "";
  }

  function dateText(field) {
    var v = field && field.value;
    if (!v || typeof v !== "string") return "";
    var day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    var d = day ? new Date(+day[1], day[2] - 1, +day[3]) : new Date(v);
    return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  }

  function signedText(record, config) {
    var name = nameText(record[config.nameField]);
    var date = dateText(record[config.dateField]);
    if (name) return "Signed by " + name + (date ? ", " + date : "");
    return date ? "Signed " + date : "Signed";
  }

  function fetchImage(fileKey) {
    return fetch(kintone.api.url("/k/v1/file.json", true) + "?fileKey=" + encodeURIComponent(fileKey), {
      credentials: "same-origin",
      headers: { "X-Requested-With": "XMLHttpRequest" },
    }).then(function (res) {
      if (!res.ok) throw new Error("Download failed (" + res.status + ")");
      return res.blob();
    }).then(function (blob) { return URL.createObjectURL(blob); });
  }

  function mount(spaceEl, config, api) {
    if (!spaceEl || spaceEl.getAttribute("data-sigpoc-mounted")) return;
    spaceEl.setAttribute("data-sigpoc-mounted", "1");

    var title = config.label.replace(/\s*:\s*$/, "");
    var code = config.attachmentField;
    var wrap = document.createElement("div");
    wrap.className = "sigpoc-wrap";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", title);
    wrap.innerHTML =
      '<div class="sigpoc-label"></div>' +
      '<div class="sigpoc-panel">' +
      '  <div class="sigpoc-area">' +
      '    <canvas class="sigpoc-canvas" role="img"></canvas>' +
      '    <img class="sigpoc-image" alt="" hidden>' +
      "  </div>" +
      '  <div class="sigpoc-caption" role="status"></div>' +
      '  <div class="sigpoc-actions">' +
      '    <button type="button" class="sigpoc-btn sigpoc-main"></button>' +
      '    <button type="button" class="sigpoc-btn sigpoc-side"></button>' +
      "  </div>" +
      "</div>";
    spaceEl.appendChild(wrap);

    var q = function (c) { return wrap.querySelector(".sigpoc-" + c); };
    var canvas = q("canvas"), image = q("image"), caption = q("caption"), mainBtn = q("main"), sideBtn = q("side");
    q("label").textContent = title + ":";
    canvas.setAttribute("aria-label", "Sign here: " + title);
    image.alt = title;
    image.addEventListener("error", function () { image.hidden = true; });

    var stored = null;    // { url, text } — the signature already on the record
    var again = false;    // signing over an existing signature
    var loading = true;
    var working = false;
    var error = "";
    var pad = new SignaturePad(canvas, config);
    pad.onChange = function () { if (pad.hasInk) error = ""; draw(); };

    function queued() { return readStash(api)[code]; }

    function button(el, icon, text, tone, action) {
      if (el.getAttribute("data-action") !== text) {
        el.innerHTML = ICONS[icon] + "<span></span>";
        el.lastChild.textContent = text;
        el.setAttribute("data-action", text);
      }
      el.setAttribute("data-tone", tone);
      el.setAttribute("aria-label", text + ": " + title);
      el.disabled = loading || working;
      el.onclick = action;
    }

    function draw() {
      var pending = queued();
      var fresh = pending && pending.action === "set";
      var removing = pending && pending.action === "clear";
      var signed = !again && !loading && (fresh || (stored && !removing));
      var text;

      wrap.classList.toggle("is-signed", Boolean(signed));
      if (signed) {
        var src = fresh ? pending.dataUrl : stored.url;
        if (src && image.getAttribute("src") !== src) image.src = src;
        image.hidden = !src;
        text = fresh ? "Save the record to keep this signature" : stored.text;
        button(mainBtn, "again", "Sign again", "main", function () { again = true; error = ""; pad.clear(); draw(); });
        button(sideBtn, "remove", "Delete", "danger", remove);
      } else {
        image.hidden = true;
        text = loading ? "Loading…" : removing && !pad.hasInk ? "Deleted when you save the record" : pad.hint() || "Sign here";
        button(mainBtn, "save", "Save signature", "main", capture);
        if (!pad.hasInk && again) {
          button(sideBtn, "undo", "Cancel", "plain", function () { again = false; error = ""; draw(); });
        } else if (!pad.hasInk && removing) {
          button(sideBtn, "undo", "Undo", "plain", function () { removeStashEntry(api, code); error = ""; draw(); });
        } else {
          button(sideBtn, "clear", "Clear", "plain", function () { pad.clear(); error = ""; draw(); });
        }
      }
      caption.textContent = error || (working ? "Saving…" : text);
      caption.classList.toggle("is-error", Boolean(error));
    }

    // Deletes on the record's own save. A signature that was only just captured
    // is dropped straight away, since nothing is stored for it yet.
    function remove() {
      var ok = stored ? setStashEntry(api, code, { action: "clear" }) : removeStashEntry(api, code);
      error = ok ? "" : "The signature couldn't be deleted in this browser.";
      if (ok) pad.clear();
      draw();
    }

    function capture() {
      if (!pad.hasInk) { error = "Please sign first"; draw(); return; }
      working = true; error = ""; draw();
      var dataUrl = pad.toDataURL();
      pad.toBlob(function (blob) {
        uploadBlob(blob)
          .then(function (fileKey) {
            if (!setStashEntry(api, code, { action: "set", fileKey: fileKey, dataUrl: dataUrl })) {
              throw new Error("The signature couldn't be kept in this browser.");
            }
            again = false;
            pad.clear();
          })
          .catch(function (err) { error = errText(err, "Upload failed"); })
          .then(function () { working = false; draw(); });
      });
    }

    // The pad can start hidden (tabs, conditional fields) and change width when
    // the device turns, so it is sized whenever its own size changes. The
    // attachment field shows the same signature, so it is hidden with the pad.
    function fit() {
      if (!canvas.clientWidth) return;
      pad.fit();
      if (api.hideField) api.hideField(code);
    }
    if (window.ResizeObserver) new ResizeObserver(fit).observe(canvas);
    fit();

    draw();
    readRecord(api)
      .then(function (record) {
        if (!record[code]) throw new Error('Field "' + code + '" is not on this app.');
        var file = record[code].value[0];
        if (!file) return null;
        stored = { url: "", text: signedText(record, config) };
        return fetchImage(file.fileKey).then(function (url) { stored.url = url; });
      })
      .catch(function (err) { error = errText(err, "The saved signature couldn't be loaded"); })
      .then(function () { loading = false; draw(); });
  }

  window.SignatureCore = {
    mount: mount,
    parseConfig: parseConfig,
    flush: flush,
    takeReloadFlag: takeReloadFlag,
  };
})();
