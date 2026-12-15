/**
 * Latimer's Jar — how the field guide behaves.
 *
 * A tap in Guide mode opens a card about whatever is under it. The card
 * follows its subject (an animal by its id), rebuilds "Right now" from the
 * live jar at most once a real second, and speaks only a change of state, at
 * most once every ten seconds. While it is open the subject is ringed on the
 * canvas and the jar slides clear of the card without being resized. Closing
 * puts focus back where the card was opened from.
 */
import { highlightBounds, type Highlight, type Rect } from '../render/jarCanvas';
import type { FaunaWorld } from '../render/fauna';
import { CategoryAnnouncer } from './announcer';
import type { JarTypeId } from '../simulation/jarTypes';
import {
  GUIDE_ORDERS,
  cardTitle,
  indexLabel,
  liveText,
  isSpringtail,
  modelNote,
  targetKey,
  whatItIs,
  type GuideSnapshot,
  type GuideTarget,
} from './entries';
import { highlightFor, hitTest, type GuideScene } from './hitTest';
import { createGuidePanel, type Choice } from './panel';

/** "Right now" is rebuilt at most this often (real milliseconds). */
export const REFRESH_MS = 1000;
/** Other things under a tap, offered as buttons under the card's title. */
export const MAX_ALSO = 3;
/** Room kept between the ringed subject and the card or the top controls (px). */
const PAN_MARGIN_PX = 12;
/** From this width the card is a side panel rather than a bottom sheet. */
export const PANEL_MIN_WIDTH_PX = 768;

export type CardOrigin = 'tap' | 'index';
export type CloseReason = 'button' | 'escape' | 'outside' | 'guide-off' | 'jar';

export interface Pan {
  readonly dx: number;
  readonly dy: number;
}
export const NO_PAN: Pan = Object.freeze({ dx: 0, dy: 0 });

export interface PanInput {
  /** A bottom sheet (phones) or a side panel on the left (from 768 px). */
  readonly mode: 'sheet' | 'panel';
  /** What must be seen (the ring's box), in page px before any slide. */
  readonly target: Rect;
  /** The whole jar: beside a side panel it is kept clear whenever it fits. */
  readonly jar: Rect;
  /** The card's box. */
  readonly card: Rect;
  /** The page: the stage, less the band the top controls keep (sheet). */
  readonly view: Rect;
}

/**
 * How far to move an interval [start, start + size] towards `lo` so that it
 * ends by `hi`. Something too big to fit stays put if half the window shows
 * it already; otherwise its near end is brought into view. Never positive.
 */
function clearEnd(start: number, size: number, lo: number, hi: number): number {
  const space = hi - lo;
  const end = start + size;
  if (space <= 0 || end <= hi) return 0;
  if (size <= space) return hi - end;
  const seen = Math.min(end, hi) - Math.max(start, lo);
  return seen >= space / 2 ? 0 : Math.min(0, lo - start);
}

/**
 * The slide that keeps a card's subject in sight: up from under a bottom
 * sheet, or right from behind a side panel. The jar never moves so far that
 * the page shows behind it outside the card.
 */
export function panToClear(input: PanInput): Pan {
  const { mode, target, jar, card, view } = input;
  const m = PAN_MARGIN_PX;
  if (mode === 'sheet') {
    const dy = clearEnd(target.y, target.h, view.y + m, card.y - m);
    return { dx: 0, dy: Math.round(Math.max(dy, card.y - (view.y + view.h))) };
  }
  const lo = card.x + card.w + m;
  const hi = view.x + view.w - m;
  const subject = jar.w <= hi - lo ? jar : target;
  // Mirrored, so the panel on the left is the far end.
  const dx = 0 - clearEnd(-(subject.x + subject.w), subject.w, -hi, -lo);
  return { dx: Math.round(Math.min(dx, card.x + card.w - view.x)), dy: 0 };
}

/** A card's "Also here" buttons: the rest of what was under the tap, in order, at most MAX_ALSO. Pure. */
export function alsoHere(nearby: readonly GuideTarget[], current: GuideTarget): GuideTarget[] {
  const key = targetKey(current);
  return nearby.filter((other) => targetKey(other) !== key).slice(0, MAX_ALSO);
}

/** The Guide index for a kind of jar: each pill bug or woodlouse, the springtails, then every part of the jar. */
export function indexItems(world: FaunaWorld, jar: JarTypeId = 'classic'): Choice[] {
  const items: Choice[] = [];
  for (const entry of GUIDE_ORDERS[jar]) {
    if (entry === 'pillbug' || entry === 'woodlouse') {
      for (const iso of world.isopods) {
        const target: GuideTarget = { entry, id: iso.id };
        items.push({ target, label: indexLabel(target, world) });
      }
    } else if (entry === 'springtail' || entry === 'alpineSpringtail') {
      const first = world.springtails[0];
      if (first) {
        const target: GuideTarget = { entry, id: first.id };
        items.push({ target, label: indexLabel(target, world) });
      }
    } else {
      const target: GuideTarget = { entry };
      items.push({ target, label: indexLabel(target, world) });
    }
  }
  return items;
}

/** A button label for something else under the tap. */
function choiceLabel(target: GuideTarget, world: FaunaWorld): string {
  return isSpringtail(target) ? cardTitle(target) : indexLabel(target, world);
}

const toRect = (box: DOMRect): Rect => ({ x: box.left, y: box.top, w: box.width, h: box.height });

export interface GuideHost {
  readonly app: HTMLElement;
  /** The index, the card and its live region go straight after this element. */
  readonly anchor: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  /** The canvas's box before it slides (it fills this element). */
  readonly stage: HTMLElement;
  readonly reducedMotion: boolean;
  /** The jar as drawn: for hit-testing and the ring. */
  scene(): GuideScene;
  /** The live jar: for "Right now". */
  snapshot(): GuideSnapshot;
  /** The band kept by the floating top controls (page px). */
  topZone(): number;
  /** The moving layer needs repainting: the ring appeared, moved or went. */
  redraw(): void;
  focusToggle(): void;
}

export interface GuideController {
  readonly active: boolean;
  /** What the open card is about, or null. */
  readonly current: GuideTarget | null;
  readonly pan: Pan;
  setActive(on: boolean): void;
  /** A tap in Guide mode, at canvas CSS px. */
  tap(x: number, y: number): void;
  open(target: GuideTarget, origin: CardOrigin): void;
  close(reason: CloseReason): void;
  /** A jar was loaded, imported or reset: the card closes and the index is rebuilt. */
  jarChanged(): void;
  /** Call every frame. */
  tick(nowMs: number): void;
  /** The ring for the open card's subject, where it is drawn now. */
  highlight(): Highlight | null;
  /** The page was resized. */
  relayout(): void;
}

export function createGuide(host: GuideHost): GuideController {
  let active = false;
  let current: GuideTarget | null = null;
  /** The index item the card was opened from (null when it came from a tap). */
  let fromIndex: string | null = null;
  /** Everything under the tap that opened the card, most important first. */
  let nearby: GuideTarget[] = [];
  let lastRefresh = Number.NEGATIVE_INFINITY;
  let pan: Pan = NO_PAN;
  const announcer = new CategoryAnnouncer();
  const panelLayout = window.matchMedia(`(min-width: ${PANEL_MIN_WIDTH_PX}px)`);

  const panel = createGuidePanel(host.app, host.anchor, {
    onPick(target, from) {
      if (from === 'index') open(target, 'index');
      else show(target); // another thing under the same tap: the card keeps its origin
    },
    onClose: () => close('button'),
  });

  function refreshIndex(): void {
    const snap = host.snapshot();
    panel.setIndex(indexItems(snap.world, snap.state.jarType));
  }

  function setPan(next: Pan, animate: boolean): void {
    pan = next;
    const style = host.canvas.style;
    style.transition = animate && !host.reducedMotion ? 'transform 260ms cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
    style.transform = next.dx !== 0 || next.dy !== 0 ? `translate(${next.dx}px, ${next.dy}px)` : '';
  }

  /** Slide the jar so the ringed subject is not under the card. */
  function placeJar(animate: boolean): void {
    if (!current) return;
    const scene = host.scene();
    const ring = highlightFor(scene, current);
    if (!ring) {
      setPan(NO_PAN, animate);
      return;
    }
    const L = scene.layout;
    const stage = host.stage.getBoundingClientRect();
    const shift = (r: Rect): Rect => ({ x: r.x + stage.left, y: r.y + stage.top, w: r.w, h: r.h });
    const sheet = !panelLayout.matches;
    const top = sheet ? Math.max(stage.top, host.topZone()) : stage.top;
    setPan(
      panToClear({
        mode: sheet ? 'sheet' : 'panel',
        target: shift(highlightBounds(ring)),
        jar: shift({ x: L.innerLeft - L.wall, y: L.corkTop, w: L.innerRight - L.innerLeft + 2 * L.wall, h: L.shelfY - L.corkTop }),
        card: toRect(panel.card.getBoundingClientRect()),
        view: { x: stage.left, y: top, w: stage.width, h: stage.bottom - top },
      }),
      animate,
    );
  }

  /** Fill the card for `target` and show it, moving focus to its title. */
  function show(target: GuideTarget): void {
    const snap = host.snapshot();
    const live = liveText(target, snap);
    const key = targetKey(target);
    current = target;
    panel.show(
      {
        title: cardTitle(target),
        what: whatItIs(target.entry, snap.state.jarType),
        now: live.text,
        model: modelNote(target, snap.world, snap.state.jarType).sentences,
        also: alsoHere(nearby, target).map((other) => ({ target: other, label: choiceLabel(other, snap.world) })),
      },
      true,
    );
    announcer.reset(key, live.category);
    lastRefresh = performance.now();
    placeJar(true);
    host.redraw();
  }

  function open(target: GuideTarget, origin: CardOrigin): void {
    if (!active) return;
    fromIndex = origin === 'index' ? targetKey(target) : null;
    if (origin === 'index') nearby = [];
    show(target);
  }

  function close(reason: CloseReason): void {
    if (!current) return;
    const focusWasInCard = panel.card.contains(document.activeElement);
    current = null;
    nearby = [];
    panel.hide();
    setPan(NO_PAN, false);
    host.redraw();
    const item = fromIndex !== null && active ? panel.indexButton(fromIndex) : null;
    fromIndex = null;
    // A jar loaded from the drawer, or the loupe taking over, leaves focus
    // where the person is working unless it was in the card.
    if ((reason === 'jar' || reason === 'guide-off') && !focusWasInCard) return;
    if (item) item.focus({ preventScroll: true });
    else host.focusToggle();
  }

  return {
    get active() {
      return active;
    },
    get current() {
      return current;
    },
    get pan() {
      return pan;
    },

    setActive(on) {
      if (on === active) return;
      active = on;
      if (on) refreshIndex();
      else close('guide-off');
      // The index goes with the guide: focus inside it moves to the toggle rather than to nothing.
      const focusInIndex = !on && panel.index.contains(document.activeElement);
      panel.index.hidden = !on;
      if (focusInIndex) host.focusToggle();
    },

    tap(x, y) {
      if (!active) return;
      const hit = hitTest(host.scene(), x, y);
      const first = hit.targets[0];
      if (!hit.inside || !first) {
        close('outside');
        return;
      }
      fromIndex = null;
      nearby = [...hit.targets];
      show(first);
    },

    open,
    close,

    jarChanged() {
      close('jar');
      if (active) refreshIndex();
    },

    tick(nowMs) {
      if (!active || nowMs - lastRefresh < REFRESH_MS) return;
      lastRefresh = nowMs;
      refreshIndex();
      if (!current) return;
      // Always rebuilt from the live jar, never from text kept from before.
      const snap = host.snapshot();
      const live = liveText(current, snap);
      panel.update(live.text, modelNote(current, snap.world, snap.state.jarType).sentences);
      const spoken = announcer.observe(targetKey(current), live.category, live.announcement, nowMs);
      if (spoken) panel.announce(spoken);
    },

    highlight() {
      return current ? highlightFor(host.scene(), current) : null;
    },

    relayout() {
      placeJar(false);
    },
  };
}
