// From vista@03b1f18 src/ui/sheet.js; changes: provenance only.
// On a phone the sidebar is a sheet over the foot of the screen (BRAINSTORMING's U13): its tabs (with none, a grip
// alone) showing under the stage, pulled up to half the screen or nearly all of it by a drag of its top or a tap on a
// tab, and let down the same way, or by a tap on the tab already chosen. The stage gives way to it up to half the
// screen (the drawing fitted to what is left), and beyond that it is covered. On a wider screen it is the sidebar as
// before.
const PHONE = '(max-width: 760px)';
const SNAPS = { half: 0.5, full: 0.88 };  // of the window's height

export function bottomSheet(side, { signal } = {}) {
  const phone = matchMedia(PHONE);
  let head = side.querySelector(':scope > .side-tabs');
  if (!head) {  // (no pages: a head of its own, for the grip)
    head = Object.assign(document.createElement('div'), { className: 'side-tabs sheet-only' });
    side.prepend(head);
  }
  head.prepend(Object.assign(document.createElement('div'), { className: 'sheet-grip' }));
  const viewer = side.closest('.viewer');
  let state = 'peek';
  const heights = () => ({ peek: head.offsetHeight, half: Math.round(innerHeight * SNAPS.half), full: Math.round(innerHeight * SNAPS.full) });
  const room = height => viewer?.style.setProperty('--sheet-room', `${Math.min(height, heights().half)}px`);  // the stage's give
  function place() {
    if (!phone.matches) {
      side.style.removeProperty('height');
      viewer?.style.removeProperty('--sheet-room');
      delete side.dataset.sheet;
      return;
    }
    const h = heights();
    side.style.height = `${h[state]}px`;
    room(h[state]);
    side.dataset.sheet = state;
    if (state === 'peek') side.scrollTop = 0;
  }
  const set = next => { state = next; place(); };

  // A drag of the head: the sheet follows the finger, then settles at the nearest of its three heights (or the next
  // one along, after a flick).
  let drag = null, dragged = false;
  head.addEventListener('pointerdown', event => {
    if (!phone.matches || event.button > 0) return;
    drag = { y: event.clientY, height: side.offsetHeight, t: event.timeStamp, last: event.clientY, lastT: event.timeStamp, id: event.pointerId };
    dragged = false;
  }, { signal });
  head.addEventListener('pointermove', event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.y;
    if (!dragged && Math.abs(dy) < 6) return;
    if (!dragged) {
      dragged = true;
      side.classList.add('dragging');
      viewer?.classList.add('sheet-dragging');
      try { head.setPointerCapture(event.pointerId); } catch { /* (a pointer the page cannot capture) */ }
    }
    const h = heights();
    const height = Math.min(h.full, Math.max(h.peek, drag.height - dy));
    side.style.height = `${height}px`;
    room(height);
    side.dataset.sheet = 'moving';
    drag.velocity = (event.clientY - drag.last) / Math.max(1, event.timeStamp - drag.lastT);  // px per ms, + downward
    [drag.last, drag.lastT] = [event.clientY, event.timeStamp];
  }, { signal });
  const release = () => {
    if (!drag) return;
    const was = drag;
    drag = null;
    side.classList.remove('dragging');
    viewer?.classList.remove('sheet-dragging');
    if (!dragged) return;
    const h = heights(), now = side.offsetHeight;
    const order = ['peek', 'half', 'full'];
    let next = order.reduce((best, key) => (Math.abs(h[key] - now) < Math.abs(h[best] - now) ? key : best), 'peek');
    if (Math.abs(was.velocity ?? 0) > 0.5) {  // a flick: on to the next height that way
      const up = was.velocity < 0;
      next = up ? order.find(key => h[key] > now + 1) ?? 'full' : [...order].reverse().find(key => h[key] < now - 1) ?? 'peek';
    }
    set(next);
  };
  head.addEventListener('pointerup', release, { signal });
  head.addEventListener('pointercancel', release, { signal });
  // A tap: on a tab, the sheet up to half (from its peek) or down (on the tab already chosen); on the grip, up or down.
  head.addEventListener('click', event => {
    if (!phone.matches) return;
    if (dragged) {  // (the end of a drag is no tap)
      dragged = false;
      event.stopPropagation();
      event.preventDefault();
      return;
    }
    const tab = event.target.closest('[role="tab"]');
    if (state === 'peek') set('half');
    else if (!tab || tab.classList.contains('active')) set('peek');
  }, { capture: true, signal });

  phone.addEventListener('change', place, { signal });
  window.addEventListener('resize', place, { signal });
  requestAnimationFrame(place);
  place();
  return { set, get state() { return state; } };
}
