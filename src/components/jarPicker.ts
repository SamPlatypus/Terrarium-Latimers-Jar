/**
 * Latimer's Jar — the "New jar" picker.
 *
 * A native modal dialog listing every jar type: its name, a one-line
 * description and a small drawing of it made from its definition (its strata,
 * its plant, its stone, its lid). The choices are native radio buttons, so
 * arrow keys move between them; Escape or Cancel closes the dialog and focus
 * goes back to where it was. If the running jar has progress that is not in a
 * save slot or an exported file, starting a new one asks first.
 */
import { JAR_TYPE_IDS, jarType, type JarType, type JarTypeId, type StratumName } from '../simulation/jarTypes';
import { el } from './dom';

export interface JarPicker {
  /** Offer the jar types, with the running jar's kind chosen. `unsaved`: ask before replacing it. */
  open(current: JarTypeId, unsaved: boolean): void;
  readonly isOpen: boolean;
}

export const PICKER_TEXT = Object.freeze({
  title: 'Start a new jar',
  intro: 'Choose what kind of jar to start. A jar keeps its kind for life.',
  start: 'Start new jar',
  cancel: 'Cancel',
  question: 'Replace the jar you have now?',
  warning: 'It has changes that aren’t in a save slot or an exported file, so they will be lost.',
  back: 'Go back',
  replace: 'Replace it',
});

const SVG = 'http://www.w3.org/2000/svg';

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}

/** Stratum colours for the drawings, close to the scene's. */
const STRATUM_FILL: Readonly<Record<StratumName, string>> = {
  drainage: '#b8693c',
  mesh: '#484a42',
  charcoal: '#29292b',
  soil: '#6e4e34',
  mineral: '#9c6c4a',
  sand: '#e2c896',
  gravel: '#a89c8a',
  grit: '#9d9a93',
  organic: '#4d3f33',
};
/** The alpine jar's gravel is a cooler grey than the desert jar's. */
const ALPINE_STRATUM_FILL: Partial<Readonly<Record<StratumName, string>>> = { gravel: '#868b90' };

/** A small side view of a jar type, drawn from its definition. Decorative: the name and description say it in words. */
export function jarPreview(jar: JarType): SVGSVGElement {
  const root = svg('svg', { viewBox: '0 0 60 80', width: 60, height: 80, 'aria-hidden': 'true', focusable: 'false', class: 'picker-preview' });
  const left = 8;
  const right = 52;
  const top = 10;
  const bottom = 76;
  // The substrate is drawn deeper than life, so its layers read at this size.
  const surface = 52;
  root.append(svg('rect', { x: left, y: top, width: right - left, height: bottom - top, rx: 6, fill: '#eef4f1', stroke: '#7d958b', 'stroke-width': 1.5 }));
  const clip = svg('clipPath', { id: `preview-clip-${jar.id}` });
  clip.append(svg('rect', { x: left + 1, y: top + 1, width: right - left - 2, height: bottom - top - 2, rx: 5 }));
  root.append(clip);
  const inside = svg('g', { 'clip-path': `url(#preview-clip-${jar.id})` });
  root.append(inside);

  let y = bottom;
  const depth = jar.strata.reduce((sum, s) => sum + s.thicknessCm, 0);
  for (const stratum of jar.strata) {
    const h = ((bottom - surface) * stratum.thicknessCm) / depth;
    y -= h;
    const fill = (jar.id === 'alpine' ? ALPINE_STRATUM_FILL[stratum.name] : undefined) ?? STRATUM_FILL[stratum.name];
    inside.append(svg('rect', { x: left, y, width: right - left, height: h + 0.5, fill }));
  }

  if (jar.plant.kind === 'cushion') {
    // A low dome of tiny rosettes.
    const cx = left + ((right - left) * jar.plant.xCm) / 9.5;
    const half = ((right - left) * jar.plant.widthCm) / 9.5 / 2;
    inside.append(
      svg('path', { d: `M${cx - half} ${surface + 0.5} Q${cx - half * 0.9} ${surface - 9} ${cx} ${surface - 9} Q${cx + half * 0.9} ${surface - 9} ${cx + half} ${surface + 0.5}Z`, fill: '#5f8f4e' }),
    );
    for (const [dx, dy] of [
      [-0.55, -4.5],
      [-0.15, -7],
      [0.3, -6],
      [0.6, -3.5],
    ] as const) {
      inside.append(svg('circle', { cx: cx + dx * half, cy: surface + dy, r: 1.4, fill: '#8cb56f' }));
    }
  } else if (jar.plant.kind === 'moss') {
    // A carpet of cushions.
    let d = `M${left} ${surface}`;
    for (let x = left; x < right; x += 6) d += ` q3 -7 6 0`;
    inside.append(svg('path', { d: `${d} L${right} ${surface + 1} L${left} ${surface + 1}Z`, fill: '#4f8a3a' }));
  } else {
    // A rosette of fleshy leaves.
    const cx = left + ((right - left) * jar.plant.xCm) / 9.5;
    for (const [lean, length] of [
      [-1.2, 10],
      [1.2, 10],
      [-0.7, 11],
      [0.7, 11],
      [-0.25, 12],
      [0.25, 12],
      [0, 9],
    ] as const) {
      const tx = cx + Math.sin(lean) * length;
      const ty = surface - Math.cos(lean) * length;
      const nx = Math.cos(lean) * 2.4;
      const ny = Math.sin(lean) * 2.4;
      const mx = cx + Math.sin(lean) * length * 0.45;
      const my = surface - Math.cos(lean) * length * 0.45;
      inside.append(
        svg('path', {
          d: `M${cx} ${surface} Q${mx - nx} ${my - ny} ${tx} ${ty} Q${mx + nx} ${my + ny} ${cx} ${surface}Z`,
          fill: Math.abs(lean) > 1 ? '#4f8778' : '#78ad98',
        }),
      );
    }
  }
  if (jar.shelter) {
    // The flat stone, and the burrow beneath its edge.
    const x0 = left + ((right - left) * jar.shelter.stoneX0) / 9.5;
    const x1 = left + ((right - left) * jar.shelter.stoneX1) / 9.5;
    const b0 = left + ((right - left) * jar.shelter.burrowX0) / 9.5;
    const b1 = left + ((right - left) * jar.shelter.burrowX1) / 9.5;
    inside.append(svg('path', { d: `M${b0} ${surface} Q${b0 + 2} ${surface + 4} ${b0 + 5} ${surface + 4} L${b1} ${surface + 4} Q${b1 + 1.5} ${surface + 2} ${b1} ${surface}Z`, fill: '#3a2c20' }));
    inside.append(svg('rect', { x: x0, y: surface - 4, width: x1 - x0, height: 4.5, rx: 2, fill: '#968c80' }));
  }
  if (jar.lichenStone) {
    // A rounded stone, crusted with lichen.
    const x0 = left + ((right - left) * jar.lichenStone.x0) / 9.5;
    const x1 = left + ((right - left) * jar.lichenStone.x1) / 9.5;
    const h = 7;
    inside.append(svg('path', { d: `M${x0} ${surface + 0.5} Q${x0} ${surface - h} ${(x0 + x1) / 2} ${surface - h} Q${x1} ${surface - h} ${x1} ${surface + 0.5}Z`, fill: '#8e9196' }));
    inside.append(svg('circle', { cx: x0 + (x1 - x0) * 0.35, cy: surface - h * 0.62, r: 1.6, fill: '#c9c26a' }));
    inside.append(svg('circle', { cx: x0 + (x1 - x0) * 0.66, cy: surface - h * 0.45, r: 1.2, fill: '#d99a4e' }));
  }
  if (jar.start.sealed) {
    root.append(svg('rect', { x: left + 2, y: 3, width: right - left - 4, height: 9, rx: 2, fill: '#b98c58' }));
  }
  return root;
}

export function createJarPicker(host: HTMLElement, onStart: (id: JarTypeId) => void): JarPicker {
  let opener: HTMLElement | null = null;
  let unsavedNow = false;

  const options = JAR_TYPE_IDS.map((id) => {
    const jar = jarType(id);
    const input = el('input', { type: 'radio', name: 'jar-type', value: id, id: `jar-type-${id}`, class: 'picker-radio' });
    const label = el(
      'label',
      { class: 'picker-option', for: `jar-type-${id}` },
      input,
      jarPreview(jar),
      el('span', { class: 'picker-text' }, el('span', { class: 'picker-name' }, jar.name), el('span', { class: 'picker-description' }, jar.description)),
    );
    return { id, input, label };
  });

  const startButton = el('button', { type: 'button', class: 'btn btn-strong', id: 'jar-picker-start' }, PICKER_TEXT.start);
  const cancelButton = el('button', { type: 'button', class: 'btn', id: 'jar-picker-cancel' }, PICKER_TEXT.cancel);
  const actions = el('div', { class: 'picker-actions' }, cancelButton, startButton);

  const backButton = el('button', { type: 'button', class: 'btn', id: 'jar-picker-back' }, PICKER_TEXT.back);
  const replaceButton = el('button', { type: 'button', class: 'btn btn-danger', id: 'jar-picker-replace' }, PICKER_TEXT.replace);
  const confirm = el(
    'div',
    { class: 'picker-confirm', id: 'jar-picker-confirm', role: 'group', 'aria-labelledby': 'jar-picker-question', hidden: true },
    el('p', { class: 'picker-question', id: 'jar-picker-question' }, PICKER_TEXT.question),
    el('p', { class: 'picker-warning' }, PICKER_TEXT.warning),
    el('div', { class: 'picker-actions' }, backButton, replaceButton),
  );

  const fieldset = el(
    'fieldset',
    { class: 'picker-options' },
    el('legend', { class: 'visually-hidden' }, 'Kind of jar'),
    ...options.map((o) => o.label),
  );
  const dialog = el(
    'dialog',
    { class: 'picker', id: 'jar-picker', 'aria-labelledby': 'jar-picker-title', 'aria-describedby': 'jar-picker-intro' },
    el('h2', { class: 'picker-title', id: 'jar-picker-title' }, PICKER_TEXT.title),
    el('p', { class: 'picker-intro', id: 'jar-picker-intro' }, PICKER_TEXT.intro),
    fieldset,
    actions,
    confirm,
  );
  host.append(dialog);

  const chosen = (): JarTypeId => options.find((o) => o.input.checked)?.id ?? 'classic';

  function showConfirm(on: boolean): void {
    confirm.hidden = !on;
    actions.hidden = on;
    fieldset.disabled = on;
    (on ? backButton : startButton).focus();
  }

  function start(): void {
    const id = chosen();
    dialog.close();
    onStart(id);
  }

  startButton.addEventListener('click', () => {
    if (unsavedNow) showConfirm(true);
    else start();
  });
  cancelButton.addEventListener('click', () => dialog.close());
  backButton.addEventListener('click', () => showConfirm(false));
  replaceButton.addEventListener('click', start);
  // Escape closes the dialog natively ('cancel', then 'close').
  dialog.addEventListener('close', () => {
    confirm.hidden = true;
    actions.hidden = false;
    fieldset.disabled = false;
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  });

  return {
    get isOpen() {
      return dialog.open;
    },
    open(current, unsaved) {
      if (dialog.open) return;
      unsavedNow = unsaved;
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      for (const o of options) o.input.checked = o.id === current;
      confirm.hidden = true;
      actions.hidden = false;
      fieldset.disabled = false;
      dialog.showModal();
      options.find((o) => o.id === current)?.input.focus();
    },
  };
}
