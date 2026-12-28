/* Selection cursor: a crosshair that outlines whatever can be clicked.
   The rainbow and the design and code switch grow on their own, so they get the crosshair only.
   Add before </body>:  <script src="selection-cursor.js" defer></script>
   Leave something out with data-cursor="off". Add something with data-cursor="on". */
(() => {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return; // touch keeps its default

  const COLOR = '#fdbb16', EDGE = '#10171e';
  const GAP = 6, GAP_PRESSED = 3;
  const CLICKABLE = 'a[href],button,summary,label[for],select,[role=button],[role=link],[role=tab],[role=switch],input[type=checkbox],input[type=radio],input[type=submit],input[type=button],[data-cursor=on]';
  const OWN_OUTLINE = '.rainbow a,.swap';
  const TYPING = 'textarea,[contenteditable]:not([contenteditable=false]),input:not([type=checkbox]):not([type=radio]):not([type=submit]):not([type=button]):not([type=range]):not([type=color]):not([type=file])';
  // Places that keep the browser's own cursor.
  const NATIVE = `${TYPING},iframe,select,[data-cursor=off],[data-cursor=off] *`;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const style = document.createElement('style');
  style.textContent = `
    html.sel-on, html.sel-on * { cursor: none !important; }
    #sel-cursor { all: initial; position: fixed; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; background: none; overflow: hidden; pointer-events: none; z-index: 2147483647; visibility: hidden; }
    .sel-on #sel-cursor { visibility: visible; }
    #sel-cursor svg { position: absolute; left: -12px; top: -12px; width: 24px; height: 24px; }
    #sel-cursor div { position: absolute; left: 0; top: 0; box-sizing: border-box; border: 2px solid ${COLOR}; outline: 1px solid ${EDGE}; opacity: 0; transition: opacity .12s; }
    #sel-cursor div.show { opacity: 1; }
    #sel-cursor i { position: absolute; box-sizing: border-box; width: 8px; height: 8px; background: ${EDGE}; border: 2px solid ${COLOR}; }
    @media print { #sel-cursor { display: none; } }`;
  document.head.append(style);

  const d = 'M12 1V8M12 16V23M1 12H8M16 12H23';
  const layer = document.createElement('div');
  layer.id = 'sel-cursor';
  layer.setAttribute('aria-hidden', 'true');
  layer.innerHTML = `<div>${['left:-5px;top:-5px', 'right:-5px;top:-5px', 'left:-5px;bottom:-5px', 'right:-5px;bottom:-5px'].map(s => `<i style="${s}"></i>`).join('')}</div>
    <svg viewBox="0 0 24 24"><path d="${d}" stroke="${EDGE}" stroke-width="5"/><path d="${d}" stroke="${COLOR}" stroke-width="2.5"/></svg>`;
  document.body.append(layer);
  const box = layer.firstElementChild, cross = layer.querySelector('svg');
  const root = document.documentElement;

  // Open dialogs sit above every z-index, so the cursor joins the same top layer.
  const canLift = 'showPopover' in layer;
  if (canLift) { layer.popover = 'manual'; layer.showPopover(); }
  let dialogs = 0;
  const lift = () => {
    if (!canLift) return;
    const n = document.querySelectorAll('dialog[open],[popover]:popover-open').length;
    if (n !== dialogs) { dialogs = n; layer.hidePopover(); layer.showPopover(); }
  };

  let x = 0, y = 0, target = null, on = false, pressed = false, raf = 0;
  const now = { l: 0, t: 0, w: 0, h: 0 };

  // Carousel cards are drawn inside their link, and the ones behind are smaller than it.
  const shapeOf = el => el.querySelector('.face-card') || el;
  const frontOf = el => {
    if (!el.matches('.boxes .box')) return null;
    const all = [...el.parentElement.querySelectorAll('.face-card')];
    const off = c => { const r = c.getBoundingClientRect(); return Math.abs((r.left + r.right) / 2 - el.parentElement.getBoundingClientRect().left - el.parentElement.clientWidth / 2); };
    const front = all.reduce((a, b) => (off(b) < off(a) ? b : a));
    return el.contains(front) ? null : front;
  };

  const look = el => {
    const native = !el || !el.closest || el.closest(NATIVE);
    on = !native;
    root.classList.toggle('sel-on', on);
    let next = native || el.closest(OWN_OUTLINE) ? null : el.closest(CLICKABLE);
    if (next && (next.disabled || next.getAttribute('aria-disabled') === 'true')) next = null;
    if (next && !target) { // grow from the pointer, not from the last target
      const r = shapeOf(next).getBoundingClientRect();
      Object.assign(now, { l: r.left + r.width * .06, t: r.top + r.height * .06, w: r.width * .88, h: r.height * .88 });
    }
    target = next;
    lift();
    if (on && !raf) raf = requestAnimationFrame(draw);
  };

  const draw = () => {
    raf = 0;
    if (target && !target.getClientRects().length) look(document.elementFromPoint(x, y));
    cross.style.transform = `translate(${x}px,${y}px)`; // the point never lags
    box.classList.toggle('show', !!target);
    if (target) {
      const r = shapeOf(target).getBoundingClientRect(), g = pressed ? GAP_PRESSED : GAP, e = calm.matches ? 1 : .35;
      let left = Math.max(r.left - g, 6), right = Math.min(r.right + g, root.clientWidth - 6); // stay on screen
      const front = frontOf(target);
      if (front) { // a card behind: frame only the part that shows
        const f = front.getBoundingClientRect();
        if (r.right > f.right) left = Math.max(left, f.right + g); else right = Math.min(right, f.left - g);
      }
      const to = { l: left, t: r.top - g, w: right - left, h: r.height + 2 * g };
      for (const k in now) now[k] += (to[k] - now[k]) * e;
      box.style.transform = `translate(${now.l}px,${now.t}px)`;
      box.style.width = now.w + 'px';
      box.style.height = now.h + 'px';
    }
    if (on && !raf) raf = requestAnimationFrame(draw);
  };

  const hide = () => { on = false; target = null; pressed = false; root.classList.remove('sel-on'); };
  addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return hide();
    x = e.clientX; y = e.clientY;
    look(e.target);
  }, { passive: true });
  addEventListener('scroll', () => { if (on) look(document.elementFromPoint(x, y)); }, { passive: true, capture: true });
  addEventListener('pointerdown', () => { pressed = true; }, true);
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => { pressed = false; }, true);
  root.addEventListener('pointerleave', hide);
  addEventListener('blur', hide);
})();
