/**
 * Latimer's Jar — the field guide's card and index (plain DOM).
 *
 * The card is a non-modal dialog laid over the jar without resizing it: a
 * bottom sheet on phones (at most 45 % of the viewport, scrolling inside) and
 * a side panel from 768 px. The index lists every entry as a button that
 * opens the same card; it stays out of sight until it holds keyboard focus,
 * so it costs pointer users nothing. All wording comes from entries.ts, and
 * all of it is set as text, never as markup.
 */
import { el, icon, setText } from '../components/dom';
import { GUIDE_UI, targetKey, type GuideTarget } from './entries';

export interface Choice {
  readonly target: GuideTarget;
  readonly label: string;
}

export interface CardView {
  readonly title: string;
  readonly what: readonly string[];
  readonly now: string;
  readonly model: readonly string[];
  /** Other things under the tap, offered as buttons that switch the card. */
  readonly also: readonly Choice[];
}

export interface GuidePanelCallbacks {
  onPick(target: GuideTarget, from: 'index' | 'also'): void;
  onClose(): void;
}

export interface GuidePanel {
  readonly card: HTMLElement;
  readonly index: HTMLElement;
  /** Fill the card and show it; with `focus`, focus moves to its heading. */
  show(view: CardView, focus: boolean): void;
  hide(): void;
  /** Refresh the parts that follow the jar, leaving focus where it is. */
  update(now: string, model: readonly string[]): void;
  setIndex(items: readonly Choice[]): void;
  indexButton(key: string): HTMLButtonElement | null;
  /** Speak through the card's polite live region. */
  announce(text: string): void;
}

const CLOSE_ICON = '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>';

/**
 * Build the card, the index and the card's live region, and put them straight
 * after `anchor` (the top controls), so the index follows the Guide toggle in
 * the tab order. `app` carries the `guide-card-open` class while a card shows.
 */
export function createGuidePanel(app: HTMLElement, anchor: HTMLElement, callbacks: GuidePanelCallbacks): GuidePanel {
  const title = el('h2', { class: 'drawer-title guide-title', id: 'guide-title', tabindex: -1 });
  const close = el(
    'button',
    { type: 'button', class: 'drawer-close', id: 'guide-close', 'aria-label': GUIDE_UI.close, title: GUIDE_UI.close },
    icon(CLOSE_ICON, 'btn-icon'),
  );
  close.addEventListener('click', () => callbacks.onClose());
  const alsoLabel = el('span', { class: 'guide-also-label', id: 'guide-also-label' }, GUIDE_UI.also);
  const alsoList = el('span', { class: 'guide-also-list' });
  const also = el('div', { class: 'guide-also', role: 'group', 'aria-labelledby': 'guide-also-label', hidden: true }, alsoLabel, alsoList);
  const what = el('p', { class: 'guide-text', id: 'guide-what' });
  const now = el('p', { class: 'guide-text', id: 'guide-now' });
  const model = el('p', { class: 'guide-text', id: 'guide-model' });
  const section = (heading: string, body: HTMLElement): HTMLElement =>
    el('section', { class: 'guide-section' }, el('h3', { class: 'guide-heading' }, heading), body);
  const body = el('div', { class: 'guide-body' }, also, section(GUIDE_UI.what, what), section(GUIDE_UI.now, now), section(GUIDE_UI.model, model));
  const card = el(
    'section',
    { class: 'guide-card', id: 'guide-card', role: 'dialog', 'aria-labelledby': 'guide-title', hidden: true },
    el('div', { class: 'drawer-head' }, title, close),
    body,
  );
  const live = el('p', { class: 'visually-hidden', 'aria-live': 'polite', id: 'guide-live' });

  const list = el('ul', { class: 'guide-index-list' });
  const index = el(
    'nav',
    { class: 'guide-index', id: 'guide-index', 'aria-labelledby': 'guide-index-title', hidden: true },
    el('h2', { class: 'drawer-title', id: 'guide-index-title' }, GUIDE_UI.index),
    el('p', { class: 'guide-index-hint' }, GUIDE_UI.indexHint),
    list,
  );
  anchor.after(index, card, live);

  let indexKeys = '';
  const buttons = new Map<string, HTMLButtonElement>();

  function choiceButton(choice: Choice, from: 'index' | 'also'): HTMLButtonElement {
    const button = el('button', { type: 'button', class: from === 'index' ? 'guide-index-item' : 'guide-chip' }, choice.label);
    button.addEventListener('click', () => callbacks.onPick(choice.target, from));
    return button;
  }

  return {
    card,
    index,

    show(view, focus) {
      setText(title, view.title);
      setText(what, view.what.join(' '));
      setText(now, view.now);
      setText(model, view.model.join(' '));
      alsoList.replaceChildren(...view.also.map((choice) => choiceButton(choice, 'also')));
      also.hidden = view.also.length === 0;
      card.hidden = false;
      body.scrollTop = 0;
      app.classList.add('guide-card-open');
      if (focus) title.focus({ preventScroll: true });
    },

    hide() {
      card.hidden = true;
      app.classList.remove('guide-card-open');
    },

    update(nowText, modelText) {
      setText(now, nowText);
      setText(model, modelText.join(' '));
    },

    setIndex(items) {
      const keys = items.map((item) => `${targetKey(item.target)}=${item.label}`).join('|');
      if (keys === indexKeys) return;
      indexKeys = keys;
      // Keep the focused item's element, so focus is not lost when a label changes.
      for (const item of items) {
        const key = targetKey(item.target);
        const existing = buttons.get(key);
        if (existing) {
          setText(existing, item.label);
          continue;
        }
        buttons.set(key, choiceButton(item, 'index'));
      }
      list.replaceChildren(...items.map((item) => el('li', {}, buttons.get(targetKey(item.target))!)));
    },

    indexButton(key) {
      return buttons.get(key) ?? null;
    },

    announce(text) {
      // Clear first so a repeated message is still spoken.
      live.textContent = '';
      requestAnimationFrame(() => {
        live.textContent = text;
      });
    },
  };
}
