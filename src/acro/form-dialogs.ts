/**
 * Dialogs for preparing and filling in forms, in Paperwing's dialog style
 * (app.css .dlg): picking fields for a calculation ("Pick…"),
 * the calculation order, and Import data / Export data / Merge data files
 * into spreadsheet (form-data.ts), which both Prepare a form and the Form
 * fields panel offer.
 */
import './form-dialogs.css';
import { helpContext } from './help';
import { icon } from './icons';
import { showModal } from './modal';
import { el } from './tools/dom';
import {
  DATA_FORMATS,
  checkDataSize,
  mergeToCsv,
  parseData,
  readPdfData,
  writeData,
  type DataField,
  type DataFormat,
} from './form-data';

let uid = 0;

/** A dialog: its content, Cancel and OK. Resolves with what `ok` gives
 *  (undefined keeps it open), or null when cancelled. */
export function formDialog<T>(
  title: string,
  body: HTMLElement[],
  ok: () => T | undefined,
  okLabel = 'OK',
  wide = false
): Promise<T | null> {
  return new Promise((resolve) => {
    const id = `fd-${++uid}`;
    const heading = el('h2', { id: `${id}-title` }, title);
    const closeX = el(
      'button',
      {
        type: 'button',
        class: 'tb-btn',
        title: 'Close',
        'aria-label': 'Close',
      },
      icon('close')
    );
    const cancel = el(
      'button',
      { type: 'button', class: 'pill-btn' },
      'Cancel'
    );
    const okBtn = el(
      'button',
      { type: 'button', class: 'accent-btn' },
      okLabel
    );
    const box = el(
      'div',
      {
        class: `dlg fd-dialog${wide ? ' is-wide' : ''}`,
        role: 'dialog',
        'aria-labelledby': heading.id,
      },
      el('div', { class: 'dlg-head' }, heading, closeX),
      el(
        'div',
        { class: 'dlg-body' },
        ...body,
        el('div', { class: 'dlg-actions' }, cancel, okBtn)
      )
    );
    const backdrop = el('div', { class: 'dlg-backdrop' }, box);
    const finish = (v: T | null) => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      resolve(v);
    };
    const onKey = (e: KeyboardEvent) => {
      const all = document.querySelectorAll('.dlg-backdrop');
      if (all[all.length - 1] !== backdrop) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(null);
      } else if (
        e.key === 'Enter' &&
        !(e.target instanceof HTMLTextAreaElement) &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        okBtn.click();
      }
    };
    document.addEventListener('keydown', onKey, true);
    cancel.addEventListener('click', () => finish(null));
    closeX.addEventListener('click', () => finish(null));
    okBtn.addEventListener('click', () => {
      const v = ok();
      if (v !== undefined) finish(v);
    });
    helpContext('form-fields', backdrop);
    showModal(backdrop);
  });
}

/** "Pick…": the form's fields with checkboxes; the ones ticked,
 *  in the form's order (null: cancelled) */
export function pickFieldsDialog(
  names: string[],
  chosen: string[]
): Promise<string[] | null> {
  const boxes = names.map((name, i) => {
    const id = `fd-pick-${++uid}-${i}`;
    const box = el('input', { type: 'checkbox', id, value: name });
    box.checked = chosen.includes(name);
    return {
      name,
      box,
      row: el(
        'label',
        { class: 'fd-check', for: id },
        box,
        el('span', {}, name)
      ),
    };
  });
  const list = el(
    'div',
    { class: 'fd-list', role: 'group', 'aria-label': 'Fields' },
    ...(boxes.length
      ? boxes.map((b) => b.row)
      : [el('p', { class: 'muted' }, 'There are no other fields yet.')])
  );
  const all = el(
    'button',
    { type: 'button', class: 'quiet-btn' },
    'Select all'
  );
  const none = el('button', { type: 'button', class: 'quiet-btn' }, 'Clear');
  all.addEventListener('click', () =>
    boxes.forEach((b) => (b.box.checked = true))
  );
  none.addEventListener('click', () =>
    boxes.forEach((b) => (b.box.checked = false))
  );
  queueMicrotask(() => boxes[0]?.box.focus());
  return formDialog(
    'Field selection',
    [
      el('p', {}, 'Select the fields to calculate from.'),
      list,
      el('div', { class: 'fd-row' }, all, none),
    ],
    () => [
      // (names already chosen that aren't fields here stay, in front)
      ...chosen.filter((n) => !names.includes(n)),
      ...boxes.filter((b) => b.box.checked).map((b) => b.name),
    ]
  );
}

/** A list to put in order with Up and Down ("Calculated
 *  fields"); the new order, or null when cancelled */
export function orderDialog(
  title: string,
  intro: string,
  items: string[]
): Promise<string[] | null> {
  const order = [...items];
  let at = order.length ? 0 : -1;
  const list = el('ul', {
    class: 'fd-order',
    role: 'listbox',
    tabindex: '0',
    'aria-label': title,
  });
  const up = el(
    'button',
    { type: 'button', class: 'pill-btn fd-move' },
    icon('chevronUp', 16),
    'Up'
  );
  const down = el(
    'button',
    { type: 'button', class: 'pill-btn fd-move' },
    icon('chevronDown', 16),
    'Down'
  );
  const draw = () => {
    list.replaceChildren(
      ...order.map((name, i) => {
        const li = el(
          'li',
          {
            role: 'option',
            id: `fd-order-${i}`,
            class: i === at ? 'is-on' : undefined,
            'aria-selected': String(i === at),
          },
          el('span', { class: 'fd-num' }, String(i + 1)),
          el('span', {}, name)
        );
        li.addEventListener('click', () => {
          at = i;
          draw();
        });
        return li;
      })
    );
    if (at >= 0) list.setAttribute('aria-activedescendant', `fd-order-${at}`);
    up.disabled = at <= 0;
    down.disabled = at < 0 || at >= order.length - 1;
    list.querySelector('.is-on')?.scrollIntoView({ block: 'nearest' });
  };
  const move = (d: number) => {
    const to = at + d;
    if (at < 0 || to < 0 || to >= order.length) return;
    [order[at], order[to]] = [order[to], order[at]];
    at = to;
    draw();
  };
  up.addEventListener('click', () => move(-1));
  down.addEventListener('click', () => move(1));
  list.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k !== 'ArrowUp' && k !== 'ArrowDown') return;
    e.preventDefault();
    if (e.altKey) move(k === 'ArrowUp' ? -1 : 1);
    else {
      at = Math.max(
        0,
        Math.min(order.length - 1, at + (k === 'ArrowUp' ? -1 : 1))
      );
      draw();
    }
  });
  draw();
  queueMicrotask(() => list.focus());
  return formDialog(
    title,
    [
      el('p', {}, intro),
      order.length
        ? list
        : el('p', { class: 'muted' }, 'No field is calculated yet.'),
      el('div', { class: 'fd-row' }, up, down),
    ],
    () => order
  );
}

/** One choice from a list (a file format, a row of a text file) */
export function chooseDialog<T extends string>(
  title: string,
  intro: string,
  label: string,
  options: { value: T; label: string }[],
  okLabel: string
): Promise<T | null> {
  const id = `fd-choose-${++uid}`;
  const select = el('select', { class: 'pref-select fd-select', id });
  for (const o of options)
    select.append(el('option', { value: o.value }, o.label));
  queueMicrotask(() => select.focus());
  return formDialog(
    title,
    [
      el('p', {}, intro),
      el('label', { class: 'tp-label', for: id }, label),
      select,
    ],
    () => select.value as T,
    okLabel
  );
}

/* Import data / Export data / Merge -------------------------------------- */

/** Files picked in the system's dialog ([] when cancelled) */
export function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', accept, hidden: true });
    input.multiple = multiple;
    input.className = 'fd-file-input';
    let done = false;
    const finish = (files: File[]) => {
      if (done) return;
      done = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish([...(input.files ?? [])]));
    input.addEventListener('cancel', () => finish([]));
    document.body.append(input);
    input.click();
  });
}

export const DATA_ACCEPT = '.fdf,.xfdf,.xml,.txt,.csv';

const baseName = (doc: string) => doc.replace(/\.pdf$/i, '') || 'Form';

/** Export data: the format asked, then the file saved ("Form_data.fdf");
 *  false when cancelled */
export async function exportFormData(
  fields: DataField[],
  docName: string,
  save: (blob: Blob, name: string) => void
): Promise<boolean> {
  const format = await chooseDialog<DataFormat>(
    'Export data',
    `Save the values of this form's ${fields.length} field${fields.length === 1 ? '' : 's'} in a file of their own.`,
    'Format',
    DATA_FORMATS.map((f) => ({ value: f.value, label: f.label })),
    'Export'
  );
  if (!format) return false;
  const ext = DATA_FORMATS.find((f) => f.value === format)!.ext;
  save(writeData(format, fields, docName), `${baseName(docName)}_data.${ext}`);
  return true;
}

/**
 * Import data: a data file picked, and (a text file with several rows)
 * the row asked. The fields to fill in, or null when cancelled. Throws
 * when the file can't be read.
 */
export async function pickFormData(): Promise<{
  fields: DataField[];
  file: string;
} | null> {
  const [file] = await pickFiles(DATA_ACCEPT);
  if (!file) return null;
  // (before it's read in)
  checkDataSize({ length: file.size });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { records } = parseData(bytes, file.name);
  if (records.length <= 1) return { fields: records[0] ?? [], file: file.name };
  const describe = (r: DataField[]) =>
    r
      .slice(0, 3)
      .map((f) => (Array.isArray(f.value) ? f.value.join(', ') : f.value))
      .filter(Boolean)
      .join(' · ')
      .slice(0, 60) || '(empty)';
  const row = await chooseDialog(
    'Select a row',
    `${file.name} holds ${records.length} rows of values. Which one should fill in the form?`,
    'Row',
    records.map((r, i) => ({
      value: String(i),
      label: `Row ${i + 1}: ${describe(r)}`,
    })),
    'Import'
  );
  if (row === null) return null;
  return { fields: records[Number(row)], file: file.name };
}

/** Merge data files into spreadsheet: data files (or filled-in PDFs)
 *  picked, one row each in a CSV file. The number of files merged (0:
 *  cancelled); throws when one can't be read. */
export async function mergeFormData(
  save: (blob: Blob, name: string) => void
): Promise<number> {
  const files = await pickFiles(`${DATA_ACCEPT},.pdf`, true);
  if (!files.length) return 0;
  const records: DataField[][] = [];
  for (const f of files) {
    try {
      // (before it's read in: a PDF's limit, the larger; each reader
      // checks its own)
      checkDataSize({ length: f.size }, true);
      const bytes = new Uint8Array(await f.arrayBuffer());
      if (
        /\.pdf$/i.test(f.name) ||
        String.fromCharCode(...bytes.subarray(0, 5)) === '%PDF-'
      )
        records.push(await readPdfData(bytes));
      else records.push(...parseData(bytes, f.name).records);
    } catch (err) {
      throw new Error(`${f.name}: ${(err as Error).message ?? err}`, {
        cause: err,
      });
    }
  }
  save(
    new Blob([mergeToCsv(records)], { type: 'text/csv;charset=utf-8' }),
    'Merged form data.csv'
  );
  return files.length;
}
