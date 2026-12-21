// From vista@03b1f18 src/ui/panes.js; changes: provenance only.
// The sidebar's panes and its width (the user's: the Selection pushed everything under it down whenever it changed).
// A page with a Selection section (marked side-selecting) is split: the selection in a pane of its own at the top, a
// share of the page's height whatever it holds, and the page's other sections in a pane under it, each pane scrolling
// on its own, with a handle between them to move the line. A handle in the gap at the sidebar's left sets its width.
// Both are kept on the document's root (every panel, the structure's and the zone's, alike) while the page is open; a
// handle double-clicked puts its own back, and the arrow keys move a handle that has the focus. Above a phone's width
// only (style.css): a phone's sidebar is a sheet. And each area that scrolls (a pane, a sidebar that scrolls itself) is
// marked while there is more of it below what shows: style.css fades its foot to white (the user's: more told than by
// a scroll bar alone; at the foot only, the top a title's).
const SHARE = [0.15, 0.85];  // the selection's share of the page's height
const WIDTH = [260, 720];  // px, the sidebar's width, and never more than three fifths of its panel's
const root = document.documentElement;
const property = name => parseFloat(getComputedStyle(root).getPropertyValue(name));

function handle(className, label, orientation) {
  const element = Object.assign(document.createElement('div'), { className, tabIndex: 0 });
  element.setAttribute('role', 'separator');
  element.setAttribute('aria-orientation', orientation);
  element.setAttribute('aria-label', label);
  return element;
}

// A handle dragged: begin() at the press (what it moves, as it is then), and move(dx, dy, begun) for each move of the
// pointer while it is held, by how far it has gone since (so that the handle does not jump to the pointer).
function dragging(element, begin, move) {
  element.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    element.classList.add('dragging');
    const [x, y, begun] = [event.clientX, event.clientY, begin()];
    const moved = next => move(next.clientX - x, next.clientY - y, begun);
    const end = () => {
      element.classList.remove('dragging');
      element.removeEventListener('pointermove', moved);
      element.removeEventListener('pointerup', end);
      element.removeEventListener('pointercancel', end);
    };
    element.addEventListener('pointermove', moved);
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
  });
}

export function fadeBelow(element) {
  const check = () => element.toggleAttribute('data-more-below', element.scrollHeight - element.scrollTop - element.clientHeight > 2);
  const sizes = new ResizeObserver(check);
  const watch = () => { sizes.disconnect(); sizes.observe(element); for (const child of element.children) sizes.observe(child); check(); };
  element.addEventListener('scroll', check, { passive: true });
  new MutationObserver(watch).observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] });
  watch();
}

export function splitPage(page) {
  const selecting = page.querySelector(':scope > .side-section.side-selecting');
  if (!selecting || page.classList.contains('split')) return;
  const pane = name => Object.assign(document.createElement('div'), { className: `side-pane side-pane-${name}` });
  const top = pane('top'), rest = pane('rest'), line = handle('side-split', 'The selection\'s height', 'horizontal');
  top.append(selecting);
  rest.append(...page.childNodes);
  page.append(top, line, rest);
  page.classList.add('split');
  fadeBelow(top);
  fadeBelow(rest);
  const share = value => root.style.setProperty('--selection-share', String(Math.min(SHARE[1], Math.max(SHARE[0], value))));
  dragging(line, () => top.getBoundingClientRect().height, (dx, dy, height) => share((height + dy) / page.getBoundingClientRect().height));
  line.addEventListener('dblclick', () => root.style.removeProperty('--selection-share'));
  line.addEventListener('keydown', event => {
    const step = { ArrowUp: -0.05, ArrowDown: 0.05 }[event.key];
    if (!step) return;
    event.preventDefault();
    share(property('--selection-share') + step);
  });
}

export function sideHandle(panel) {
  const side = panel.querySelector(':scope > .viewer-side');
  if (!side) return;
  const line = handle('side-width', 'The sidebar\'s width', 'vertical');
  panel.append(line);
  fadeBelow(side);  // (a page that is not split: the sidebar scrolls itself)
  const width = value => {
    const most = Math.min(WIDTH[1], 0.6 * panel.getBoundingClientRect().width);
    root.style.setProperty('--side-width', `${Math.round(Math.min(most, Math.max(WIDTH[0], value)))}px`);
  };
  dragging(line, () => side.getBoundingClientRect().width, (dx, dy, begun) => width(begun - dx));
  line.addEventListener('dblclick', () => root.style.removeProperty('--side-width'));
  line.addEventListener('keydown', event => {
    const step = { ArrowLeft: 16, ArrowRight: -16 }[event.key];
    if (!step) return;
    event.preventDefault();
    width(side.getBoundingClientRect().width + step);
  });
}
