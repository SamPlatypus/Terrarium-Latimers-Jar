/**
 * Latimer's Jar — the Saves section of the drawer (the jar's name, three save
 * slots, export and import) and the one-time notice shown when the autosave
 * could not be opened.
 *
 * The panel owns no saves: it shows the slots it is given and reports intent.
 * Overwriting, loading over the running jar and deleting each ask first, in
 * place, in the slot's own row. Jar names are only ever set as text, never as
 * markup.
 */
import { DEFAULT_JAR_NAME, JAR_FILE_ACCEPT, NAME_MAX_LENGTH, sanitizeName } from '../save/jarFile';
import { SLOT_NUMBERS, type SlotInfo, type SlotNumber } from '../save/storage';
import { el, icon, setAttr, setText } from './dom';

export interface SavesCallbacks {
  onRename(name: string): void;
  onSaveSlot(slot: SlotNumber): void;
  onLoadSlot(slot: SlotNumber): void;
  onDeleteSlot(slot: SlotNumber): void;
  onExport(): void;
  onImport(file: File): void;
}

export type StatusTone = 'done' | 'problem';

export interface SavesPanel {
  readonly root: HTMLElement;
  setName(name: string): void;
  /** Show the slots as they are stored now; null when the browser refuses storage. */
  showSlots(slots: readonly SlotInfo[] | null): void;
  /** What just happened, or why it didn't. */
  setStatus(text: string, tone?: StatusTone): void;
  /** The line about autosave. */
  setAutosaveNote(text: string, tone?: StatusTone): void;
}

const ICONS = {
  info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 10.5v6.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="7.2" r="1.35"/>',
  exportFile:
    '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 13.5v6h15v-6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
  importFile:
    '<path d="M12 3.5V15M7.5 10.5 12 15l4.5-4.5" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 13.5v6h15v-6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>',
};

const savedAtFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "6 Dec, 10:42" in the reader's own locale. */
export function formatSavedAt(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? savedAtFormat.format(new Date(ms)) : '';
}

/** “Kitchen jar”, for questions about a slot. */
const quoted = (name: string): string => `“${name}”`;

type Pending = 'overwrite' | 'load' | 'delete';

interface SlotRow {
  readonly root: HTMLLIElement;
  render(info: SlotInfo | null): void;
  /** Close a question left open; returns whether one was. */
  cancel(refocus: boolean): boolean;
}

function slotRow(slot: SlotNumber, callbacks: SavesCallbacks, onAsk: (slot: SlotNumber) => void): SlotRow {
  const id = `slot-${slot}`;
  const name = el('span', { class: 'slot-name', id: `${id}-name` });
  const meta = el('span', { class: 'slot-meta', id: `${id}-meta` });
  const save = el('button', { type: 'button', id: `${id}-save`, class: 'btn slot-btn' }, 'Save');
  const load = el('button', { type: 'button', id: `${id}-load`, class: 'btn slot-btn' }, 'Load');
  const remove = el('button', { type: 'button', id: `${id}-delete`, class: 'btn slot-btn btn-quiet' }, 'Delete');
  const actions = el('div', { class: 'slot-actions' }, save, load, remove);

  const question = el('p', { class: 'slot-question', id: `${id}-question` });
  const cancelButton = el('button', { type: 'button', id: `${id}-cancel`, class: 'btn slot-btn', 'aria-describedby': `${id}-question` }, 'Cancel');
  const confirmButton = el('button', { type: 'button', id: `${id}-confirm`, class: 'btn slot-btn btn-strong', 'aria-describedby': `${id}-question` });
  const confirm = el(
    'div',
    { class: 'slot-confirm', role: 'group', 'aria-labelledby': `${id}-question`, hidden: true },
    question,
    el('div', { class: 'slot-actions' }, cancelButton, confirmButton),
  );

  const root = el(
    'li',
    { class: 'slot', id, 'data-kind': 'empty' },
    el('div', { class: 'slot-info' }, el('span', { class: 'slot-number', 'aria-hidden': 'true' }, String(slot)), el('span', { class: 'slot-text' }, name, meta)),
    actions,
    confirm,
  );

  let info: SlotInfo | null = null;
  let pending: Pending | null = null;
  let opener: HTMLButtonElement | null = null;

  const savedName = (): string => (info?.kind === 'saved' ? info.name : '');

  function ask(kind: Pending, from: HTMLButtonElement): void {
    onAsk(slot);
    pending = kind;
    opener = from;
    const current = savedName();
    switch (kind) {
      case 'overwrite':
        question.textContent = info?.kind === 'saved' ? `Replace ${quoted(current)} in slot ${slot} with this jar?` : `Replace the damaged save in slot ${slot}?`;
        confirmButton.textContent = 'Replace';
        break;
      case 'load':
        question.textContent = `Load ${quoted(current)}? It will replace the jar you have now.`;
        confirmButton.textContent = 'Load';
        break;
      case 'delete':
        question.textContent = info?.kind === 'saved' ? `Delete ${quoted(current)} from slot ${slot}? This can’t be undone.` : `Delete the damaged save in slot ${slot}?`;
        confirmButton.textContent = 'Delete';
        break;
    }
    root.dataset.asking = kind;
    actions.hidden = true;
    confirm.hidden = false;
    // The safe choice takes the focus; the question is read with it.
    cancelButton.focus({ preventScroll: true });
    confirm.scrollIntoView({ block: 'nearest' });
  }

  function cancel(refocus: boolean): boolean {
    if (pending === null) return false;
    pending = null;
    delete root.dataset.asking;
    confirm.hidden = true;
    actions.hidden = false;
    if (refocus && opener && !opener.disabled) opener.focus({ preventScroll: true });
    opener = null;
    return true;
  }

  save.addEventListener('click', () => {
    if (info?.kind === 'empty') callbacks.onSaveSlot(slot);
    else if (info) ask('overwrite', save);
  });
  load.addEventListener('click', () => {
    if (info?.kind === 'saved') ask('load', load);
  });
  remove.addEventListener('click', () => {
    if (info && info.kind !== 'empty') ask('delete', remove);
  });
  cancelButton.addEventListener('click', () => cancel(true));
  confirmButton.addEventListener('click', () => {
    const kind = pending;
    const from = opener;
    cancel(false);
    if (kind === 'overwrite') callbacks.onSaveSlot(slot);
    else if (kind === 'load') callbacks.onLoadSlot(slot);
    else if (kind === 'delete') callbacks.onDeleteSlot(slot);
    // Keep the keyboard in the row: on the button that asked, or on Save once that one is gone.
    (from && !from.disabled ? from : save).focus({ preventScroll: true });
  });
  root.addEventListener('keydown', (event) => {
    // Escape answers "no" here, rather than closing the whole drawer.
    if (event.key === 'Escape' && cancel(true)) {
      event.preventDefault();
      event.stopPropagation();
    }
  });

  return {
    root,
    cancel,
    render(next) {
      cancel(false);
      info = next;
      const kind = next ? next.kind : 'unavailable';
      root.dataset.kind = kind;
      const label = `Slot ${slot}`;
      if (next?.kind === 'saved') {
        setText(name, next.name);
        meta.replaceChildren(`Day ${next.day} · saved `, el('time', { datetime: next.savedAt }, formatSavedAt(next.savedAt)));
        setAttr(save, 'aria-label', `Save this jar to slot ${slot}, replacing ${quoted(next.name)}`);
        setAttr(load, 'aria-label', `Load slot ${slot}: ${quoted(next.name)}`);
        setAttr(remove, 'aria-label', `Delete slot ${slot}: ${quoted(next.name)}`);
      } else if (next?.kind === 'damaged') {
        setText(name, label);
        meta.replaceChildren('This save is damaged and can’t be opened.');
        setAttr(save, 'aria-label', `Save this jar to slot ${slot}, replacing the damaged save`);
        setAttr(load, 'aria-label', `Load slot ${slot}`);
        setAttr(remove, 'aria-label', `Delete the damaged save in slot ${slot}`);
      } else {
        setText(name, label);
        meta.replaceChildren(next ? 'Empty' : 'Not available in this browser');
        setAttr(save, 'aria-label', `Save this jar to slot ${slot}`);
        setAttr(load, 'aria-label', `Load slot ${slot}`);
        setAttr(remove, 'aria-label', `Delete slot ${slot}`);
      }
      save.disabled = next === null;
      load.disabled = next?.kind !== 'saved';
      remove.disabled = next === null || next.kind === 'empty';
    },
  };
}

export function createSavesPanel(callbacks: SavesCallbacks): SavesPanel {
  const nameInput = el('input', {
    type: 'text',
    id: 'jar-name',
    class: 'field-input',
    maxlength: NAME_MAX_LENGTH,
    autocomplete: 'off',
    spellcheck: 'false',
    autocapitalize: 'sentences',
    enterkeyhint: 'done',
    placeholder: DEFAULT_JAR_NAME,
  });
  nameInput.addEventListener('input', () => callbacks.onRename(sanitizeName(nameInput.value) || DEFAULT_JAR_NAME));
  nameInput.addEventListener('change', () => {
    const name = sanitizeName(nameInput.value) || DEFAULT_JAR_NAME;
    nameInput.value = name;
    callbacks.onRename(name);
  });
  nameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') nameInput.blur();
  });

  const rows = new Map<SlotNumber, SlotRow>();
  const closeOthers = (asking: SlotNumber): void => {
    for (const [slot, row] of rows) if (slot !== asking) row.cancel(false);
  };
  for (const slot of SLOT_NUMBERS) rows.set(slot, slotRow(slot, callbacks, closeOthers));
  const list = el('ul', { class: 'slot-list', 'aria-label': 'Save slots' }, ...Array.from(rows.values(), (row) => row.root));
  const storageNote = el('p', { class: 'control-note', id: 'storage-note', hidden: true });

  const exportButton = el(
    'button',
    { type: 'button', id: 'export-jar', class: 'btn', title: 'Save this jar as a .jar.json file' },
    icon(ICONS.exportFile, 'btn-icon'),
    el('span', { class: 'btn-label' }, 'Export'),
  );
  exportButton.addEventListener('click', () => callbacks.onExport());
  const fileInput = el('input', {
    type: 'file',
    id: 'import-file',
    accept: JAR_FILE_ACCEPT,
    class: 'visually-hidden',
    tabindex: -1,
    'aria-hidden': 'true',
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    // Cleared so that choosing the same file again still counts.
    fileInput.value = '';
    if (file) callbacks.onImport(file);
  });
  const importButton = el(
    'button',
    { type: 'button', id: 'import-jar', class: 'btn', title: 'Open a .jar.json file' },
    icon(ICONS.importFile, 'btn-icon'),
    el('span', { class: 'btn-label' }, 'Import'),
  );
  importButton.addEventListener('click', () => fileInput.click());

  const status = el('p', { class: 'save-status', id: 'save-status', role: 'status', 'aria-live': 'polite' });
  const autosaveNote = el('p', { class: 'control-note', id: 'autosave-note' });

  const root = el(
    'section',
    { class: 'log-group saves', id: 'saves', 'aria-labelledby': 'saves-heading' },
    el('h2', { class: 'log-heading', id: 'saves-heading' }, 'Saves'),
    el('div', { class: 'field' }, el('label', { class: 'field-label', for: 'jar-name' }, 'Jar name'), nameInput),
    list,
    storageNote,
    el('div', { class: 'control-row' }, exportButton, importButton, fileInput),
    status,
    autosaveNote,
  );

  return {
    root,

    setName(name) {
      if (document.activeElement !== nameInput && nameInput.value !== name) nameInput.value = name;
    },

    showSlots(slots) {
      for (const slot of SLOT_NUMBERS) {
        const empty: SlotInfo = { slot, kind: 'empty' };
        rows.get(slot)?.render(slots ? (slots.find((info) => info.slot === slot) ?? empty) : null);
      }
      storageNote.hidden = slots !== null;
      if (!slots) setText(storageNote, 'This browser isn’t letting the app save here. Use Export to keep a copy of your jar.');
    },

    setStatus(text, tone = 'done') {
      status.dataset.tone = tone;
      // Cleared first, and set a frame later, so the same message twice is still announced.
      status.textContent = '';
      requestAnimationFrame(() => {
        status.textContent = text;
      });
    },

    setAutosaveNote(text, tone = 'done') {
      autosaveNote.dataset.tone = tone;
      setText(autosaveNote, text);
    },
  };
}

// ─── The notice ──────────────────────────────────────────────────────────────

/**
 * A small card under the top controls, shown once at launch when the autosave
 * could not be opened. It stays until dismissed.
 */
export function showSaveNotice(app: HTMLElement, text: string, onDismiss: () => void = () => {}): HTMLElement {
  const dismiss = el('button', { type: 'button', id: 'save-notice-dismiss', class: 'btn' }, 'OK');
  const notice = el(
    'div',
    { class: 'save-notice', id: 'save-notice', role: 'alert' },
    icon(ICONS.info, 'save-notice-icon'),
    el('p', { class: 'save-notice-text' }, text),
    dismiss,
  );
  dismiss.addEventListener('click', () => {
    notice.remove();
    onDismiss();
  });
  app.append(notice);
  return notice;
}
