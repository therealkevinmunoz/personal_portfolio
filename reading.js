/* Reading highlight: marks the piece of text being read, such as a heading with its paragraph,
   and moves to the next one as the page scrolls. Pictures and their captions are skipped.
   Project pages only, and only while the highlighter button in the header is on. Nothing is added to the text itself: the browser paints the mark behind it. */
(() => {
  const btn = document.getElementById('read');
  if (!btn || !window.Highlight || !CSS.highlights) return; // older browsers simply show plain text
  btn.hidden = false;
  let on = false;

  const TEXT = 'h1,h2,h3,p,dt,dd,li,th,td', SKIP = 'pre,figure,.player,.embed,[hidden],.sr';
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

  let place = null, raf = 0, shown = -1;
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
  const go = () => { if (on && !raf) raf = requestAnimationFrame(step); };

  addEventListener('scroll', go, { passive: true });
  // Pictures, fonts and the clickable rounds change where the text is.
  new ResizeObserver(() => { if (!on) return; measure(); shown = -1; go(); }).observe(main);

  // Off until someone asks for it. The choice lasts for this visit, so it carries over to the next project.
  const set = (to) => {
    on = to;
    btn.setAttribute('aria-pressed', on);
    if (on) { measure(); shown = -1; place = null; go(); } else { cancelAnimationFrame(raf); raf = 0; now.clear(); }
    try { sessionStorage.setItem('reading', on ? '1' : ''); } catch {}
  };
  btn.addEventListener('click', () => set(!on));
  try { if (sessionStorage.getItem('reading')) set(true); } catch {}
})();
