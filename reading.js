/* Reading highlight: marks the piece of text being read, such as a heading with its paragraph,
   and moves to the next one as the page scrolls. Pictures and their captions are skipped.
   Project pages only, and only while the spotlight button in the header is on. The headphones are on every page. Nothing is added to the text itself: the browser paints the mark behind it.
   The headphones tell the page's story aloud, marking each word or picture as it goes. */
(() => {
  const btn = document.getElementById('read');
  if (!window.Highlight || !CSS.highlights) return; // older browsers simply show plain text
  if (btn) btn.hidden = false;
  let on = false;

  const TEXT = 'h1,h2,h3,p,dt,dd,li,th,td', SKIP = '.pager,pre,figure,.player,.embed,[hidden],.sr';
  // Text inside one of these is read, and marked, together.
  const SET = '.words,.case > div,dl > div,.steps li > div,.compare > div,tr,li,.walk';
  const main = document.querySelector('main'), root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const now = new Highlight();
  CSS.highlights.set('reading', now);

  // Every piece of text, in reading order, with the stretch of the page it covers.
  // Columns share the same height, so the first column takes the first part of that stretch, and so on.
  let blocks = [];
  const measure = () => {
    const sets = new Map();
    for (const el of main.querySelectorAll(TEXT)) {
      if (el.closest(SKIP) || el.querySelector(TEXT)) continue;
      const r = el.getBoundingClientRect(), key = el.closest(SET) || el;
      if (r.height <= 8) continue;
      const b = sets.get(key) || sets.set(key, { els: [], top: Infinity, bottom: 0 }).get(key);
      b.els.push(el); b.top = Math.min(b.top, r.top + scrollY); b.bottom = Math.max(b.bottom, r.bottom + scrollY);
    }
    const found = [...sets.values()];
    for (const b of found) b.size = b.bottom - b.top;
    blocks = [];
    for (let i = 0; i < found.length;) {
      let end = found[i].bottom, j = i + 1;
      while (j < found.length && found[j].top < end - 2 && found[j].top >= found[i].top - 2) end = Math.max(end, found[j++].bottom);
      const group = found.slice(i, j), total = group.reduce((n, b) => n + b.size, 0), start = found[i].top;
      let at = start;
      for (const b of group) { const to = at + b.size / total * (end - start); blocks.push({ els: b.els, from: at, to }); at = to; }
      i = j;
    }
  };

  // Where the eyes are: a little above the middle, moving to the very top and bottom at the ends of the page.
  const eyes = () => {
    const h = innerHeight, left = root.scrollHeight - h - scrollY;
    return scrollY + Math.min(h * .4, scrollY) + Math.max(0, h * .6 - left);
  };

  let place = null, raf = 0, shown = -1, voice = null;
  const paint = () => {
    let i = blocks.findIndex(b => place < b.to);
    if (i < 0) i = blocks.length - 1;
    // Beside a picture, stay with whichever text is closer.
    if (i > 0 && place < blocks[i].from && place - blocks[i - 1].to < blocks[i].from - place) i--;
    if (i < 0 || i === shown) return;
    shown = i;
    now.clear();
    for (const el of blocks[i].els) { const r = document.createRange(); r.selectNodeContents(el); now.add(r); }
  };
  const step = () => {
    raf = 0;
    const to = eyes();
    if (place === null) place = to;
    const far = to - place;
    place = calm.matches || Math.abs(far) < 1 ? to : place + far * .16; // a quick scroll still runs through the text
    paint();
    if (place !== to) raf = requestAnimationFrame(step);
  };
  const go = () => { if (on && !voice && !raf) raf = requestAnimationFrame(step); };

  addEventListener('scroll', go, { passive: true });
  // Pictures, fonts and the clickable rounds change where the text is.
  new ResizeObserver(() => { if (!on || voice) return; measure(); shown = -1; go(); }).observe(main);

  // The story, told with the browser's own voice: the opening, then only the parts with something to look at.
  // Each word is marked as it's said, and the picture, demo or code it describes gets a frame.
  const listen = document.getElementById('listen'), speech = window.speechSynthesis;
  const word = new Highlight(); word.priority = 1; CSS.highlights.set('word', word);
  const seen = (e) => e && e.getClientRects().length > 0;
  const LOOK = 'figure,.steps img,.embed iframe,[data-walk]';

  // One step of the story: the text to say, what to look at, and anything to press first.
  const story = () => {
    const boxes = document.getElementById('boxes');
    if (boxes) { // The home page: who I am, each card in turn, then how I work
      const cards = [...boxes.querySelectorAll('.box:not([inert])')], art = (b) => b.querySelector('.art img');
      return [{ el: document.querySelector('.top .name'), look: art(cards[0]), card: 0 },
        ...cards.flatMap((b, card) => [...b.querySelectorAll('h2,.kind')].map(el => ({ el, look: art(b), card }))),
        ...[...main.querySelectorAll('section:not(.hero) :is(h2,p)')].filter(el => seen(el) && !el.closest('.removed')).map(el => ({ el }))];
    }
    const steps = [], cover = main.querySelector('.cover img'), add = (el, look, press) => { if (el && (press || seen(el))) steps.push({ el, look, press }); };
    const parts = [...main.querySelectorAll('section')].filter(seen);
    let begun = false; // once the pictures start, parts without one are left out
    for (const s of parts) {
      const words = [...s.querySelectorAll(':scope > .words > :is(h2,p):not(.area)')];
      if (s.matches('.case')) { add(s.querySelector('h1'), cover); add(s.querySelector('.lead'), cover); continue; }
      const looks = [...s.querySelectorAll(LOOK)].filter(e => seen(e) && !e.closest('.uses'));
      if (!looks.length) { if (!begun && s.children.length === 1) words.forEach(w => add(w, cover)); continue; }
      begun = true;
      const code = s.querySelector(':scope > figure.src'), demo = s.querySelector('.embed iframe');
      const first = looks[0].matches('[data-walk]') ? looks[0].querySelector('figure') : looks[0];
      words.forEach(w => add(w, code || demo || first.querySelector(':scope:not(.src) img') || first));
      if (code) { s.querySelectorAll(':scope > dl :is(dt,dd)').forEach(d => add(d, code)); continue; }
      for (const e of s.querySelectorAll('.player,.steps li,figure,[data-walk],.panel p')) {
        if (e.matches('.player')) {
          const cap = e.querySelector('.caption'), figs = e.querySelectorAll('figure');
          e.querySelectorAll('.rail button').forEach((b, i) => { add(b, figs[i], b); add(cap, figs[i], b); });
        } else if (e.matches('[data-walk]')) {
          const pre = e.querySelector('figure');
          e.querySelectorAll(':scope > :is(h3,p)').forEach(x => add(x, pre));
          e.querySelectorAll('ol button').forEach(b => { add(b, pre, b); b.parentElement.querySelectorAll('p').forEach(x => add(x, pre, b)); });
        } else if (e.closest('.player,[data-walk]')) continue;
        else if (e.matches('.steps li')) { const img = e.querySelector('img'); if (img) e.querySelectorAll('h3,p').forEach(x => add(x, img)); }
        else if (e.matches('figure')) { if (!e.closest('.steps')) add(e.querySelector('figcaption') || e, e.querySelector('img') || e); }
        else if (!e.closest('.steps,figure')) add(e, e.closest('.panel').querySelector('iframe'));
      }
    }
    // A page with no pictures to describe is simply read.
    if (!begun) { measure(); const me = main.querySelector('.vcard img'); return blocks.flatMap(b => b.els).map(el => ({ el, look: seen(me) ? me : null })); }
    return steps;
  };

  // The words of an element, with a way back from a position in the text to its place on the page.
  const textOf = (el) => {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), at = []; let s = '';
    for (let n; (n = w.nextNode());) {
      if (n.parentElement.closest('.sr,svg,[hidden],del,.removed')) continue;
      if (/[\p{L}\p{N}]$/u.test(s) && /^[\p{L}\p{N}]/u.test(n.data)) s += ' ';
      at.push([s.length, n]); s += n.data;
    }
    const spot = (i) => { let k = at.length - 1; while (k > 0 && at[k][0] > i) k--; return [at[k][1], Math.min(Math.max(i - at[k][0], 0), at[k][1].length)]; };
    const range = (a, z) => { const r = document.createRange(), [n, i] = spot(a), [m, j] = spot(z - 1); r.setStart(n, i); r.setEnd(m, Math.min(j + 1, m.length)); return r; };
    if (!s.trim()) return { s: el.querySelector('img')?.alt || '' }; // a picture without a caption: its description
    return { s, range };
  };

  let framed = null;
  const frame = (e) => { if (framed === e) return; framed?.classList.remove('told'); framed = e || null; framed?.classList.add('told'); };
  // There is always something to look at. When the picture can't share the screen with the words, a small copy stays in the corner.
  const dock = document.createElement('div'); dock.id = 'aid'; dock.hidden = true; dock.setAttribute('aria-hidden', 'true'); document.body.append(dock);
  let docked = false;
  const keep = (look = null) => {
    if (docked === look) return;
    if (!look && seen(main.querySelector('[data-locked]'))) return undock(); // nothing to show yet
    docked = look; dock.replaceChildren(); dock.hidden = false;
    const code = look?.querySelector('pre');
    if (code) {
      const c = code.cloneNode(true); c.removeAttribute('tabindex'); dock.append(c);
      const hit = c.querySelector('.hit'); if (hit) c.scrollTop = hit.offsetTop - c.offsetTop - 12;
    } else {
      const i = new Image(); i.alt = ''; i.src = look?.matches('img') ? look.currentSrc || look.src : listen.dataset.aid; dock.append(i);
    }
  };
  const undock = () => { docked = false; dock.hidden = true; dock.replaceChildren(); };
  const bring = (el, look) => {
    const how = calm.matches ? 'instant' : 'smooth';
    for (const x of look ? [look, el] : [el]) for (let p = x.parentElement; p && p !== main && p.id !== 'boxes'; p = p.parentElement) { // rows that swipe sideways on a phone
      if (p.scrollWidth > p.clientWidth + 4 && /auto|scroll/.test(getComputedStyle(p).overflowX)) { const a = x.getBoundingClientRect(), b = p.getBoundingClientRect(); p.scrollTo({ left: p.scrollLeft + (a.left + a.right - b.left - b.right) / 2, behavior: how }); break; }
    }
    const h = document.body.classList.contains('tc') && innerWidth <= 900 ? Math.max(120, innerHeight * (1 - (parseFloat(document.body.style.getPropertyValue('--rise')) || 55) / 100) - 84) : innerHeight - (innerWidth < 1200 ? 100 : 0), // History covers the lower part of a phone
      t = el.getBoundingClientRect(), v = look ? look.getBoundingClientRect() : t;
    const top = Math.min(t.top, v.top), bottom = Math.max(t.bottom, v.bottom);
    let by = 0;
    if (bottom - top <= h * .88) { if (top < h * .04 || bottom > h * .96) by = (top + bottom - h) / 2; } // both fit
    else by = v.top < t.top ? t.bottom - h * .9 : t.top - h * .1; // too tall: keep the text, and as much of the picture as fits
    by = Math.max(-scrollY, Math.min(by, root.scrollHeight - innerHeight - scrollY));
    // How much of the picture will be in view once the page has moved.
    const part = look ? Math.min(v.bottom - by, h) - Math.max(v.top - by, 0) : 0;
    if (part >= v.height * .6 || part >= h * .4) undock();
    else {
      keep(look);
      if (t.top - by > h * .5 || t.bottom - by > h * .6 || t.top - by < h * .05) by = t.top - h * .1; // leave the lower part to the copy
    }
    // At the end of a page the words can't move up, so the copy goes to the top instead.
    by = Math.max(-scrollY, Math.min(by, root.scrollHeight - innerHeight - scrollY));
    dock.classList.toggle('up', t.bottom - by - (innerHeight * .62) > Math.max(0, innerHeight * .38 - (t.top - by)));
    if (Math.abs(by) > 2) scrollTo({ top: scrollY + by, behavior: how });
  };

  const label = (s) => { listen.setAttribute('aria-pressed', !!voice); listen.setAttribute('aria-label', s); listen.title = s; };
  const quiet = () => {
    if (!voice) return;
    clearTimeout(voice.wait); voice = null; speech.cancel(); label('Listen to the story');
    word.clear(); frame(null); undock(); measure();
    place = null; shown = -1; go();
  };
  // Long text is spoken a sentence at a time, because some browsers stop partway through a long one.
  const tell = (steps, i, mine) => {
    if (voice !== mine) return;
    if (i >= steps.length) return quiet();
    const { el, look, press, card } = steps[i];
    if (card >= 0) document.getElementById('boxes').dispatchEvent(new CustomEvent('front', { detail: card }));
    if (press && press.getAttribute('aria-pressed') !== 'true') press.click();
    word.clear(); frame(look); bring(el, look);
    const { s, range } = textOf(el), lines = [...s.matchAll(/\S[^]*?(?:[.!?]["”’)]*(?=\s|$)|$)/g)].filter(m => /[\p{L}\p{N}]/u.test(m[0]));
    const next = () => {
      if (voice !== mine) return;
      clearTimeout(mine.wait); word.clear();
      const m = lines.shift();
      if (!m) return tell(steps, i + 1, mine);
      const u = mine.now = new SpeechSynthesisUtterance(m[0]), show = (a, z) => { if (voice === mine && range) { word.clear(); word.add(range(a, z)); } };
      u.lang = root.lang || 'en';
      // Some voices don't report each word. Then the whole sentence is marked.
      mine.wait = setTimeout(show, 700, m.index, m.index + m[0].length);
      u.onboundary = (e) => {
        if (e.name && e.name !== 'word') return;
        const w = /^\s*(\S+)/.exec(m[0].slice(e.charIndex)); if (!w) return;
        clearTimeout(mine.wait);
        const z = m.index + e.charIndex + w[0].length; show(z - w[1].length, z);
      };
      u.onend = next;
      u.onerror = () => { if (voice === mine) quiet(); };
      speech.speak(u);
    };
    next();
  };
  if (listen && speech) {
    listen.hidden = false; document.body.classList.add('can-listen');
    // On a phone the headphones are a small tab on the left edge of the screen. Drag it up, down or to the other side.
    // The arrow, or a drag into the edge, tucks it away. style.css leaves the big round button on wider screens.
    const ear = document.createElement('div'), tuck = document.createElement('button'), small = matchMedia('(max-width:900px)');
    ear.id = 'ear'; tuck.id = 'tuck'; tuck.type = 'button';
    tuck.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
    listen.before(ear); ear.append(listen, tuck);
    let at = { left: true, y: null, away: false }, from = null, dragged = false;
    try { at = { ...at, ...JSON.parse(localStorage.getItem('headphones')) }; } catch {}
    const place = (save) => {
      ear.classList.toggle('left', at.left); ear.classList.toggle('away', at.away); document.body.classList.toggle('ear-left', at.left);
      if (at.y === null) ear.style.removeProperty('--y'); else ear.style.setProperty('--y', at.y);
      ear.classList.toggle('moved', at.y !== null);
      const s = at.away ? 'Show the headphones' : 'Tuck the headphones away'; tuck.setAttribute('aria-label', s); tuck.title = s;
      if (save) try { localStorage.setItem('headphones', JSON.stringify(at)); } catch {}
    };
    const height = (y) => Math.max(.1, Math.min(.94, y / innerHeight));
    place();
    tuck.addEventListener('click', () => { at.away = !at.away; place(true); });
    ear.addEventListener('pointerdown', (e) => { dragged = false; if (small.matches && !e.button) { const r = ear.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, r }; } });
    addEventListener('pointermove', (e) => {
      if (!from) return; const x = e.clientX - from.x, y = e.clientY - from.y;
      if (!dragged && Math.hypot(x, y) < 8) return;
      if (!dragged) { dragged = true; ear.classList.add('held'); try { ear.setPointerCapture(e.pointerId); } catch {} }
      ear.style.translate = `${x}px ${y}px`;
    });
    const drop = (e) => {
      if (!from) return; const { r, y } = from; from = null; if (!dragged) return;
      ear.classList.remove('held'); ear.style.translate = '';
      if (e.type === 'pointerup') { at = { left: e.clientX < innerWidth / 2, y: height(r.top + r.height / 2 + e.clientY - y), away: Math.min(e.clientX, innerWidth - e.clientX) < 14 }; place(true); }
    };
    addEventListener('pointerup', drop); addEventListener('pointercancel', drop);
    ear.addEventListener('click', (e) => { if (dragged) { e.preventDefault(); e.stopPropagation(); dragged = false; } }, true);
    // The same moves with the arrow keys.
    ear.addEventListener('keydown', (e) => {
      if (!small.matches || !/^Arrow/.test(e.key)) return; e.preventDefault();
      const r = ear.getBoundingClientRect(), y = r.top + r.height / 2;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') at.left = e.key === 'ArrowLeft'; else at.y = height(y + (e.key === 'ArrowUp' ? -48 : 48));
      place(true);
    });
    listen.addEventListener('click', () => {
      if (voice) return quiet();
      cancelAnimationFrame(raf); raf = 0; now.clear();
      const steps = story(), from = scrollY < 40 ? 0 : steps.findIndex(s => seen(s.el) && s.el.getBoundingClientRect().bottom > innerHeight * .12); // start with what's on screen
      speech.cancel(); voice = {}; label('Stop the story');
      tell(steps, Math.max(from, 0), voice);
    });
    addEventListener('pagehide', quiet);
  }

  // Off until someone asks for it. The choice lasts for this visit, so it carries over to the next project.
  const set = (to) => {
    on = to;
    btn.setAttribute('aria-pressed', on);
    if (on) { measure(); shown = -1; place = null; go(); } else { cancelAnimationFrame(raf); raf = 0; now.clear(); }
    try { sessionStorage.setItem('reading', on ? '1' : ''); } catch {}
  };
  if (!btn) return;
  btn.addEventListener('click', () => set(!on));
  try { if (sessionStorage.getItem('reading')) set(true); } catch {}
})();
