{
  const $ = (id) => document.getElementById(id);
  // On the way to Meet the Engineer, every project's color slides across the screen, from right to left. The next page finishes the slide.
  const across = (to) => {
    if (document.querySelector(".shade")) return; if (matchMedia("(prefers-reduced-motion: reduce)").matches) { location.href = to; return; }
    const sheet = document.createElement("div"); sheet.className = "shade across"; document.body.append(sheet);
    setTimeout(() => { try { sessionStorage.setItem("lights", "meet"); } catch {} location.href = to; }, 340);
  };
  document.addEventListener("click", (e) => { const a = e.target.closest(".pager a, .ends a"); if (a?.getAttribute("href") === "meet-the-engineer.html" && !e.button && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) { e.preventDefault(); across(a.href); } });
  // The hidden page: note each project opened in this browser session. The end depends on where someone started: once
  // they have been all the way around, the link back to their first project leads to my contact card instead.
  // Going around the home page's carousel opens it too ("met").
  const list = document.querySelector("[data-all]");
  if (list) {
    const KEY = "projects-opened", every = list.dataset.all.split(" "), here = location.pathname.split("/").pop().replace(/\.html$/, "");
    const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY)) || []; } catch { return []; } }, full = () => { const l = read(); return every.every((s) => l.includes(s)); };
    if (every.includes(here) && !read().includes(here)) try { sessionStorage.setItem(KEY, JSON.stringify([...read(), here])); } catch {}
    const met = () => { try { return sessionStorage.getItem("met"); } catch {} }, open = full() || !!met();
    if (open) {
      const shut = document.querySelector("[data-locked]"); if (shut) { shut.hidden = true; document.querySelector("[data-open]").hidden = false; }
      const n = document.querySelector(".pager[data-all] p"); if (n) n.textContent = n.textContent.replace(/\d+$/, every.length + 1);
      const seen = read(), first = every.indexOf(seen[0]), at = (i) => every[(i + every.length) % every.length], back = seen[1] === at(first - 1);
      // After the first visit, the card keeps one place: after the last project and before the first. Otherwise its Next would lead back to itself.
      let been = ""; try { been = sessionStorage.getItem("been"); if (shut) sessionStorage.setItem("been", "1"); } catch {}
      const side = !every.includes(here) ? "" : been ? (here === at(-1) ? "next" : here === every[0] ? "prev" : "") : first < 0 ? "" : !back && here === at(first - 1) ? "next" : back && here === at(first + 1) ? "prev" : "";
      // On the contact card, Next is always the first project. Previous is the last one they saw, unless that's the first project too.
      if (shut && !been && first > 1) {
        const a = document.querySelector(".ends a[rel=prev]"), from = document.querySelector(`.rainbow a[href="${at(first - 1)}.html"]`);
        if (a && from) { a.href = from.getAttribute("href"); a.querySelector("strong").textContent = from.textContent; }
      }
      if (side) document.querySelectorAll(`.pager[data-all] a[rel=${side}], .ends a[rel=${side}]`).forEach((a) => {
        a.href = "meet-the-engineer.html"; const name = list.dataset.title;
        if (a.closest(".pager")) { a.querySelector("span").textContent = name; a.setAttribute("aria-label", `${side === "next" ? "Next" : "Previous"} page: ${name}`); }
        else { a.querySelector("strong").textContent = name; a.querySelector("span").textContent = side === "next" ? "Next page" : "Previous page"; a.style.setProperty("--tint", "#1f3a5f"); }
      });
    }
    // Coming back with the browser's Back button can show an older copy of the page.
    addEventListener("pageshow", (e) => { if (e.persisted && (full() || !!met()) !== open) location.reload(); });
  }
  document.querySelectorAll("[data-player]").forEach((box) => {
    const figs = [...box.querySelectorAll("figure")], btns = [...box.querySelectorAll(".rail button")], cap = box.querySelector(".caption");
    const show = (i) => { figs.forEach((f, k) => { f.hidden = k !== i; }); btns.forEach((b, k) => b.setAttribute("aria-pressed", k === i)); cap.textContent = btns[i].dataset.t; };
    btns.forEach((b, i) => {
      b.addEventListener("click", () => show(i));
      b.addEventListener("keydown", (e) => { const n = i + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0); if (n !== i && btns[n]) { btns[n].focus(); show(n); } });
    });
  });
  // Carousel: swipe, drag, trackpad or arrow keys. A full set of copies sits on each side, and the row slips back
  // to the real cards whenever it rests or nears an edge, so it never runs out in either direction.
  const row = $("boxes");
  if (row) {
    const real = [...row.children], count = real.length, still = matchMedia("(prefers-reduced-motion: reduce)");
    const copy = (b) => { const c = b.cloneNode(true); c.inert = true; c.setAttribute("aria-hidden", "true"); return c; };
    row.prepend(...real.map(copy)); row.append(...real.map(copy));
    const all = [...row.children], left = (i) => all[i].offsetLeft - (row.clientWidth - all[i].offsetWidth) / 2;
    const wrap = (i) => (i % count) + count, round = () => all[count].offsetLeft - all[0].offsetLeft;
    let cur = count, wait, drag = null, moved = false, goal = false, tries = 0;
    // The front card is flat and sharp. The ones beside it slide apart, then tuck in behind, smaller and blurred.
    const paint = () => {
      const v = row.clientWidth, w = all[0].offsetWidth, step = all[1].offsetLeft - all[0].offsetLeft, tuck = Math.min(v * 0.485, w * 0.64) - w * 0.43, swing = w * 0.48 - tuck / 2;
      all.forEach((b, i) => {
        const d = (left(i) - row.scrollLeft) / step, a = Math.abs(d), n = Math.min(a, 1), f = b.firstElementChild;
        b.style.visibility = a > 1.6 ? "hidden" : ""; if (a > 1.6) return;
        const x = Math.sign(d) * (tuck * n + swing * Math.sin(Math.PI * n)) - d * step;
        b.style.zIndex = 20 - Math.round(a * 10);
        const turn = v <= 900 && !still.matches ? Math.sign(d) * 7 * Math.sin(Math.PI * n) : 0;
        f.style.transform = `translateX(${x.toFixed(1)}px) rotate(${turn.toFixed(2)}deg) scale(${(1 - 0.14 * n).toFixed(4)})`;
        f.style.filter = a < 0.15 ? "" : `blur(${Math.round(n * 4)}px) brightness(${(1 - 0.08 * n).toFixed(2)})`;
        f.style.opacity = a > 1 ? Math.max(0, 1 - (a - 1) * 2) : "";
      });
    };
    let due = 0; const ask = () => { due ||= requestAnimationFrame(() => { due = 0; paint(); }); };
    const tell = (i) => { const s = `${wrap(i) - count + 1} of ${count}`; if ($("spot").textContent !== s) $("spot").textContent = s; };
    // The end is wherever someone started. lap counts the cards moved from there, one way or the other. A full
    // circle opens the contact card in place of the first card again, and the next lap starts from here.
    let lap = 0, last = -1, leaving = false; try { lap = +sessionStorage.getItem("lap") || 0; } catch {}
    const step = (k) => (last < 0 ? 0 : ((k - last + count * 1.5) % count) - count / 2), around = (n) => Math.abs(n) >= count;
    // Someone who goes back and forth gets there too: once every card has been in front, the next move opens it.
    let cards = []; try { cards = JSON.parse(sessionStorage.getItem("cards")) || []; } catch {}
    const saw = (l) => { cards = l; try { sessionStorage.setItem("cards", JSON.stringify(l)); } catch {} }, done = () => cards.length >= count;
    const keep = (n) => { lap = n; try { sessionStorage.setItem("lap", n); } catch {} };
    const meet = () => {
      if (leaving) return; leaving = true; keep(0); saw([]);
      try { sessionStorage.setItem("met", "1"); } catch {}
      across(real[0].getAttribute("href").replace(/[^/]+$/, "meet-the-engineer.html"));
    };
    addEventListener("pageshow", (e) => { if (e.persisted) { document.querySelector(".shade")?.remove(); leaving = false; jump(wrap(cur)); } });
    const show = () => { const k = wrap(cur) - count; tell(cur); keep((lap + step(k)) % count); last = k; if (!cards.includes(k)) saw([...cards, k]); try { sessionStorage.setItem("box", k); } catch {} };
    const jump = (i) => { row.style.scrollSnapType = "none"; row.scrollTo({ left: left(i), behavior: "instant" }); cur = i; row.style.scrollSnapType = ""; paint(); };
    const near = () => all.reduce((m, b, i) => (Math.abs(left(i) - row.scrollLeft) < Math.abs(left(m) - row.scrollLeft) ? i : m), 0);
    const settle = () => { if (drag) return; if (goal && Math.abs(left(cur) - row.scrollLeft) >= 3) { if (tries++ < 12) { clearTimeout(wait); wait = setTimeout(settle, 140); return; } jump(cur); } goal = false; const i = near(); cur = i; if (Math.abs(left(i) - row.scrollLeft) < 3) { row.style.scrollSnapType = ""; if (wrap(i) !== i) jump(wrap(i)); } show(); };
    const go = (d, tour) => { if (!tour && d && (around(lap + d) || done())) return meet(); if (wrap(cur) !== cur) { const off = row.scrollLeft - left(cur), i = wrap(cur); jump(i); row.style.scrollSnapType = "none"; row.scrollTo({ left: left(i) + off, behavior: "instant" }); } cur += d; goal = true; tries = 0; row.style.scrollSnapType = "none"; row.scrollTo({ left: left(cur), behavior: still.matches ? "instant" : "smooth" }); show(); clearTimeout(wait); wait = setTimeout(settle, 160); };
    // Still moving near an edge: slip back one full set. The cards look the same there, so nothing seems to change.
    const slip = () => { const x = row.scrollLeft, d = x < left(2) ? 1 : x > left(all.length - 3) ? -1 : 0; if (!d || goal) return; const s = row.style.scrollSnapType; row.style.scrollSnapType = "none"; row.scrollTo({ left: x + d * round(), behavior: "instant" }); row.style.scrollSnapType = s; if (drag) drag.from += d * round(); cur = near(); };
    row.addEventListener("scroll", () => { slip(); ask(); if (!goal && !drag && last >= 0) { const k = wrap(near()) - count; if (around(lap + step(k)) || (k !== last && done())) return meet(); } tell(goal ? cur : near()); clearTimeout(wait); wait = setTimeout(settle, 140); });
    row.addEventListener("keydown", (e) => { const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0; if (d) { e.preventDefault(); go(d); } });
    // The headphones ask for a card by its number. Take the shorter way round.
    row.addEventListener("front", (e) => { let d = e.detail - (wrap(cur) - count); if (d > count / 2) d -= count; if (d < -count / 2) d += count; if (d) { go(d, true); keep(0); saw([]); } });
    row.addEventListener("wheel", () => { if (goal) { goal = false; row.style.scrollSnapType = ""; } }, { passive: true });
    row.addEventListener("pointerdown", (e) => { moved = false; if (goal) { goal = false; row.style.scrollSnapType = ""; } if (e.pointerType === "mouse" && !e.button) { settle(); drag = { x: e.clientX, from: row.scrollLeft }; } });
    addEventListener("pointermove", (e) => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 6) { moved = true; row.classList.add("held"); row.style.scrollSnapType = "none"; } if (moved) row.scrollTo({ left: drag.from - dx, behavior: "instant" }); });
    const drop = (e) => { if (!drag) return; const dx = e.clientX - drag.x; drag = null; row.classList.remove("held"); if (moved) go(dx < -50 ? 1 : dx > 50 ? -1 : 0); };
    addEventListener("pointerup", drop); addEventListener("pointercancel", drop);
    row.addEventListener("click", (e) => { if (moved) { e.preventDefault(); moved = false; return; } if (!e.detail) return; const hit = e.target.closest(".box"); if (hit !== all[cur]) { e.preventDefault(); go(e.clientX > innerWidth / 2 ? 1 : -1); } }, true);
    row.addEventListener("dragstart", (e) => e.preventDefault());
    // With History open there is less room, so the card shrinks as a whole: --k is its new width over its usual one.
    // With 900px or less, it becomes the tall card instead (the @container rules in style.css).
    const fit = () => {
      const s = document.body.style, v = document.documentElement.clientWidth, side = parseFloat(s.getPropertyValue("--side")) || 360, room = v - (document.body.classList.contains("tc") && v > 900 ? side : 0), wide = (x) => Math.min(1152, 0.76 * x);
      document.body.classList.toggle("tall", room <= 900); s.setProperty("--k", room <= 900 ? 1 : (wide(room) / wide(v)).toFixed(4)); s.setProperty("--card", all[0].offsetWidth + "px");
    };
    addEventListener("resize", () => { fit(); jump(wrap(cur)); }); fit();
    let was = 0; try { was = +sessionStorage.getItem("box") || 0; } catch {}
    jump(count + (was < count ? was : 0)); show();
  }
  // Tabs: one button shows one panel. A live demo inside a panel loads the first time it's shown.
  document.querySelectorAll("[data-tabs]").forEach((box) => {
    const btns = [...box.querySelectorAll(":scope > .rail button")], panels = [...box.querySelectorAll(":scope > .panel")];
    const show = (i) => { btns.forEach((b, k) => b.setAttribute("aria-pressed", k === i)); panels.forEach((p, k) => { p.hidden = k !== i; }); const f = panels[i].querySelector("iframe[data-src]"); if (f) { f.src = f.dataset.src; f.removeAttribute("data-src"); } };
    btns.forEach((b, i) => { b.addEventListener("click", () => show(i)); b.addEventListener("keydown", (e) => { const n = i + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0); if (n !== i && btns[n]) { btns[n].focus(); show(n); } }); });
  });
  // Any picture in a set opens larger, and the arrows go through the rest of the set.
  const zooms = [...document.querySelectorAll(".zoom")];
  if (zooms.length) {
    const box = document.createElement("dialog"); box.className = "large"; box.setAttribute("aria-label", "Larger picture");
    box.innerHTML = '<button type="button" class="x" aria-label="Close">\u00d7</button><p><button type="button" aria-label="Previous picture">\u2039</button><span aria-live="polite"></span><button type="button" aria-label="Next picture">\u203a</button></p>';
    document.body.append(box);
    const [shut, back, on] = box.querySelectorAll("button"), pic = new Image(), say = box.querySelector("span"); let set = [], at = 0;
    const show = (i) => { if (!pic.parentNode) shut.after(pic); at = (i + set.length) % set.length; const s = set[at].querySelector("img"); pic.width = s.naturalWidth || s.width; pic.height = s.naturalHeight || s.height; pic.src = s.currentSrc || s.src; pic.alt = s.alt; say.textContent = `${s.alt}${set.length > 1 ? ` (${at + 1} of ${set.length})` : ""}`; back.hidden = on.hidden = set.length < 2; };
    zooms.forEach((z) => z.addEventListener("click", () => { set = [...z.closest(".steps,.shots,.board").querySelectorAll(".zoom")]; show(set.indexOf(z)); box.showModal(); }));
    shut.addEventListener("click", () => box.close()); back.addEventListener("click", () => show(at - 1)); on.addEventListener("click", () => show(at + 1));
    box.addEventListener("click", (e) => { if (e.target === box) box.close(); });
    box.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") show(at - 1); if (e.key === "ArrowRight") show(at + 1); });
    box.addEventListener("close", () => set[at]?.focus({ preventScroll: true }));
  }
  const n = (x) => x.toLocaleString("en-US");
  if ($("mi")) {
    const run = () => { const v = +$("mi").value, due = Math.floor(v / 500) > Math.floor(44500 / 500); $("mi-n").textContent = n(v); $("mi-r").classList.toggle("on", due);
      $("mi-r").textContent = due ? `Crossed ${n(Math.floor(v / 500) * 500)}. A pending inspection is booked when the return is saved.` : `${n(45000 - v)} miles until the next inspection. The return is saved and nothing else happens.`; };
    $("mi").addEventListener("input", run); run();
  }
  if ($("am")) {
    const run = () => { const v = +$("am").value, big = v >= 200000; $("am-n").textContent = "$" + n(v); $("am-r").classList.toggle("on", big);
      $("am-r").textContent = big ? "Extended route: finance and the directors review it too." : "Standard route: business review, then management.";
      const steps = big ? ["Draft", "Business review", "Finance review*", "Management approval", "Director approval*", "Approved"] : ["Draft", "Business review", "Management approval", "Approved"];
      $("am-s").replaceChildren(...steps.map((s) => { const li = document.createElement("li"); li.textContent = s.replace("*", ""); if (s.endsWith("*")) li.className = "new"; return li; })); };
    $("am").addEventListener("input", run); run();
  }
  // History: a list of changes, newest first. All are marked on the page until one is chosen.
  const past = $("past") && JSON.parse($("past").textContent), btn = $("tc");
  if (past && btn) {
    const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const side = make("aside", "history"), head = make("div", "bar"), title = make("h2", "", "History"), shut = make("button", "shut"), list = make("div", "days");
    const find = (s) => (s.startsWith("h2:") ? [...document.querySelectorAll("main h2")].find((h) => h.textContent === s.slice(3))?.closest("section") : document.querySelector(s));
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    side.hidden = true; side.setAttribute("aria-label", "History"); title.tabIndex = -1;
    shut.type = "button"; shut.setAttribute("aria-label", "Close history"); shut.textContent = "\u00d7";
    // The left edge can be dragged, or moved with the arrow keys. It stops at the middle of the page.
    const small = matchMedia("(max-width:900px)"), grip = make("div", "grip"), LOW = 280, USUAL = 360; let size = USUAL;
    let rise = 55, pull = null; try { rise = +localStorage.getItem("history-height") || 55; } catch {}
    const lift = (r, low = 25) => {
      rise = Math.max(low, Math.min(r, 88)); document.body.style.setProperty("--rise", rise.toFixed(1) + "svh"); document.body.classList.toggle("high", rise > 65);
      grip.setAttribute("aria-orientation", "horizontal"); grip.setAttribute("aria-valuemin", 25); grip.setAttribute("aria-valuemax", 88); grip.setAttribute("aria-valuenow", Math.round(rise));
    };
    const settle = (r) => { lift(r); try { localStorage.setItem("history-height", Math.round(rise)); } catch {} };
    const resize = (w) => { if (small.matches) { lift(rise); return size = w; } grip.setAttribute("aria-orientation", "vertical"); const half = Math.floor(document.documentElement.clientWidth / 2); size = w; const now = Math.round(Math.max(LOW, Math.min(w, half))); document.body.style.setProperty("--side", now + "px"); grip.setAttribute("aria-valuemin", LOW); grip.setAttribute("aria-valuemax", half); grip.setAttribute("aria-valuenow", now); return now; };
    const keep = (w) => { size = resize(w); dispatchEvent(new Event("resize")); try { localStorage.setItem("history-width", size); } catch {} };
    grip.tabIndex = 0; grip.setAttribute("role", "separator"); grip.setAttribute("aria-label", "Resize history"); grip.title = "Drag to resize"; grip.dataset.cursor = "off";
    grip.addEventListener("pointerdown", (e) => { if (small.matches) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); document.body.classList.add("sizing"); });
    grip.addEventListener("pointermove", (e) => { if (!small.matches && grip.hasPointerCapture(e.pointerId)) keep(document.documentElement.clientWidth - e.clientX); });
    grip.addEventListener("lostpointercapture", () => document.body.classList.remove("sizing"));
    grip.addEventListener("dblclick", () => { if (!small.matches) keep(USUAL); });
    grip.addEventListener("keydown", (e) => { if (small.matches) return; const d = e.key === "ArrowLeft" ? 24 : e.key === "ArrowRight" ? -24 : 0; if (d) { e.preventDefault(); keep(+grip.getAttribute("aria-valuenow") + d); } });
    try { size = +localStorage.getItem("history-width") || USUAL; } catch {}
    resize(size); addEventListener("resize", () => { const old = document.body.style.getPropertyValue("--side"); resize(size); if (old !== document.body.style.getPropertyValue("--side")) dispatchEvent(new Event("resize")); });
    // On a phone, History comes up from the bottom. Drag its handle or title to make it taller or shorter, tap the handle
    // for tall or usual, or drag it all the way down to close it. The height is a percentage of the screen.
    for (const part of [grip, head]) {
      part.addEventListener("pointerdown", (e) => { if (!small.matches || e.button || e.target.closest("button")) return; pull = { y: e.clientY, from: rise, now: rise, each: rise / side.offsetHeight, moved: false }; part.setPointerCapture(e.pointerId); });
      part.addEventListener("pointermove", (e) => { if (!pull) return; const d = pull.y - e.clientY; if (!pull.moved && Math.abs(d) < 5) return; pull.moved = true; document.body.classList.add("sizing"); pull.now = pull.from + d * pull.each; lift(pull.now, 8); });
      part.addEventListener("lostpointercapture", (e) => {
        if (!pull) return; const p = pull; pull = null; document.body.classList.remove("sizing");
        if (p.moved && e.type !== "pointercancel" && p.now < 18) { lift(p.from); set(false, true); }
        else if (p.moved) settle(p.now);
        else if (part === grip) settle(p.from > 70 ? 55 : 88);
      });
    }
    grip.addEventListener("keydown", (e) => { const d = e.key === "ArrowUp" ? 6 : e.key === "ArrowDown" ? -6 : 0; if (d && small.matches) { e.preventDefault(); settle(rise + d); } });
    head.append(title, shut); side.append(grip, head, list); document.body.append(side);
    const every = new Set();
    // Marks these parts and nothing else. A box of removed text shows only the lines that are marked.
    const only = (parts) => {
      document.querySelectorAll(".cur").forEach((e) => e.classList.remove("cur")); parts.forEach((e) => e.classList.add("cur"));
      document.querySelectorAll(".removed").forEach((b) => { const l = [...b.querySelectorAll("li")]; l.forEach((x) => { x.hidden = !x.querySelector(".cur"); }); b.hidden = l.every((x) => x.hidden); });
    };
    const clear = () => { list.querySelectorAll("[aria-expanded=true]").forEach((b) => { b.setAttribute("aria-expanded", "false"); b.nextElementSibling.hidden = true; }); };
    let day = null;
    past.map((v, r) => ({ ...v, r })).filter((v) => v.what.length).reverse().forEach((v) => {
      if (day?.at !== v.at) { const s = make("section"), ul = make("ul"); s.append(make("h3", "", v.at), make("p", "by", v.name), ul); list.append(s); day = { at: v.at, ul }; }
      const mine = [...document.querySelectorAll(`[data-r="${v.r}"]`)].filter((e) => !e.closest("[inert]")), gone = mine.filter((e) => e.tagName === "DEL"), marks = mine.filter((e) => e.tagName !== "DEL");
      const parts = v.layout.flatMap(([s, , also]) => { const e = find(s); if (!e) console.error("Change not found: " + s); return ["main", ".chat", "#tc"].includes(s) || !e ? [] : also ? [...document.querySelectorAll(also)].filter((x) => !x.closest("[inert]")) : [e]; });
      const show = [...marks, ...gone, ...parts]; show.forEach((e) => every.add(e));
      const li = make("li"), notes = v.layout.map((l) => l[1]).filter(Boolean);
      if (!notes.length && !gone.length && !marks.length) li.append(make("p", "plain", v.what[0]));
      else {
        const b = make("button", "", v.what[0]), more = make("div", "more"); b.type = "button"; b.setAttribute("aria-expanded", "false"); more.hidden = true;
        notes.forEach((n) => more.append(make("p", "", n)));
        if (gone.length) { const ul = make("ul"); gone.slice(0, 3).forEach((d) => { const x = make("li"); x.append(make("del", "", d.textContent.trim())); ul.append(x); }); more.append(make("p", "", "Deleted:"), ul); if (gone.length > 3) more.append(make("p", "", `And ${gone.length - 3} more on the page`)); }
        b.addEventListener("click", () => {
          const open = b.getAttribute("aria-expanded") === "true"; clear(); if (open) return only(every);
          b.setAttribute("aria-expanded", "true"); more.hidden = false;
          only(show);
          const to = [...marks, ...parts, ...gone].find((e) => !e.closest(".top"));
          to ? to.scrollIntoView({ block: "start", inline: "center", behavior: calm.matches ? "auto" : "smooth" }) : scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
        });
        li.append(b, more);
      }
      day.ul.append(li);
    });
    const set = (on, focus) => {
      side.hidden = !on; document.body.classList.toggle("tc", on); btn.setAttribute("aria-expanded", on); clear(); only(on ? every : []);
      if (!on) document.querySelector(".chat").open = false;
      dispatchEvent(new Event("resize")); // the carousel centers itself in the space that's left
      if (focus) (on ? title : btn).focus({ preventScroll: true });
      try { localStorage.setItem("history", on ? "1" : ""); } catch {}
    };
    btn.hidden = false;
    btn.addEventListener("click", () => set(side.hidden, true)); shut.addEventListener("click", () => set(false, true));
    side.addEventListener("keydown", (e) => { if (e.key === "Escape") set(false, true); });
    let was = ""; try { was = localStorage.getItem("history"); } catch {}
    if (location.search === "?history" || was) set(true);
  }
  // Legal note: Escape puts it away.
  document.querySelector(".legal")?.addEventListener("keydown", (e) => { if (e.key === "Escape") e.target.blur(); });
  // Chat: the unread 1 goes away once the card has been opened, until the next visit.
  const chat = document.querySelector(".chat");
  if (chat) {
    const top = chat.querySelector("summary"), read = () => { chat.classList.add("read"); top.setAttribute("aria-label", "Chat"); };
    try { if (sessionStorage.getItem("chat-read")) read(); } catch {}
    chat.addEventListener("toggle", () => { if (chat.open) { read(); try { sessionStorage.setItem("chat-read", "1"); } catch {} } });
    chat.addEventListener("keydown", (e) => { if (e.key === "Escape" && chat.open) { chat.open = false; top.focus(); } });
    document.addEventListener("click", (e) => { if (chat.open && (e.target === chat || !chat.contains(e.target))) chat.open = false; });
  }
  // Key code: a note lights up its lines, and a marked line picks its note.
  document.querySelectorAll("[data-walk]").forEach((box) => {
    const pre = box.querySelector("pre"), rows = [...box.querySelectorAll(".ln")], notes = [...box.querySelectorAll("ol button")];
    const pick = (b, move) => {
      notes.forEach((n) => n.setAttribute("aria-pressed", n === b));
      const hit = rows.filter((r) => { const on = +r.dataset.n >= +b.dataset.a && +r.dataset.n <= +b.dataset.z; r.classList.toggle("hit", on); return on; });
      if (move) pre.scrollTo({ top: hit[0].offsetTop - pre.offsetTop - 24, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    notes.forEach((b) => b.addEventListener("click", () => pick(b, true)));
    rows.forEach((r) => r.addEventListener("click", () => {
      if (String(getSelection())) return; // selecting text to copy
      const b = notes.find((n) => +r.dataset.n >= +n.dataset.a && +r.dataset.n <= +n.dataset.z);
      if (b) pick(b);
    }));
    pick(notes[0]);
  });
  // The rainbow: a mouse shows a name and a click opens it. A finger can slide along to read every name first.
  // Nothing opens until the name, or the color already chosen, is tapped.
  const bar = document.querySelector(".rainbow");
  if (bar) {
    const links = [...bar.children]; let on = null, before = null, slid = false, down = null, touch = false;
    const pick = (a) => { if (a === on) return; on?.classList.remove("on"); on = a; on?.classList.add("on"); };
    const under = (x) => { const r = bar.getBoundingClientRect(); return links[Math.max(0, Math.min(links.length - 1, Math.floor((x - r.left) / r.width * links.length)))]; };
    bar.addEventListener("pointerover", (e) => { if (e.pointerType === "mouse") { bar.classList.remove("touch"); pick(e.target.closest("a")); } });
    bar.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") pick(null); });
    bar.addEventListener("pointerdown", (e) => {
      touch = e.pointerType !== "mouse"; if (!touch) return;
      bar.classList.add("touch"); before = on; slid = false; down = null;
      if (e.target.closest("span")) return; // the name itself: a tap opens it
      down = e.clientX; bar.setPointerCapture(e.pointerId); pick(under(e.clientX));
    });
    bar.addEventListener("pointermove", (e) => { if (down === null || e.pointerType === "mouse") return; if (Math.abs(e.clientX - down) > 6) slid = true; pick(under(e.clientX)); });
    for (const t of ["pointerup", "pointercancel"]) bar.addEventListener(t, () => { down = null; });
    bar.addEventListener("click", (e) => { if (!touch || !e.detail || e.target.closest("span")) return; e.preventDefault(); if (!slid && on && on === before) location.href = on.href; });
    document.addEventListener("pointerdown", (e) => { if (!bar.contains(e.target)) pick(null); });
    addEventListener("pageshow", (e) => { if (e.persisted) pick(null); });
  }
  // The design and code switch: slide the knob, cover the page, then open the other version.
  // To code, black closes in from the top and bottom. To design, yellow opens out from the center. style.css has the moves.
  const flip = document.querySelector(".swap");
  if (flip) {
    const was = [flip.className, document.body.className];
    const fetchIt = () => { if (document.querySelector("link[rel=prefetch]")) return; const l = document.createElement("link"); l.rel = "prefetch"; l.href = flip.href; document.head.append(l); };
    for (const e of ["pointerenter", "focus"]) flip.addEventListener(e, fetchIt);
    let going = false;
    flip.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      e.preventDefault(); if (going) return; going = true;
      flip.classList.toggle("on-code");
      const to = document.body.classList.contains("code") ? "design" : "code";
      const shade = document.createElement("div"); shade.className = `shade to-${to}`; document.body.append(shade);
      setTimeout(() => { try { sessionStorage.setItem("lights", to); } catch {} location.href = flip.href; }, 180);
    });
    // Coming back with the browser's Back button shows this page as it was left, so put it right.
    addEventListener("pageshow", (e) => { if (e.persisted) { document.querySelector(".shade")?.remove(); document.documentElement.classList.remove("now-code", "now-design", "now-meet"); [flip.className, document.body.className] = was; going = false; } });
  }
}
