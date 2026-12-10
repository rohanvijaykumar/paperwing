/**
 * Prepare a form: the Actions tab of a field's properties, as Acrobat's
 * Field Properties ▸ Actions has it. A trigger and an action are chosen
 * and added (each action's settings in a dialog of its own, as Acrobat
 * asks for them); the list shows every trigger's actions in the order
 * they run, to edit, delete or move up and down. Actions Paperwing can't
 * edit (play a sound…) stay in the list as they are, and the field's
 * other actions (a list box's scripts, page events) are listed under it.
 *
 * Each change is one step of Prepare a form's Undo (host.changed).
 */
import { icon } from '../../icons';
import { DATA_ACCEPT, formDialog, pickFiles } from '../../form-dialogs';
import { el } from '../dom';
import {
  ACTION_KINDS,
  MENU_ITEMS,
  SUBMIT_FORMATS,
  TRIGGERS,
  VIEW_FITS,
  bodyKey,
  describeAction,
  linkAddress,
  newAction,
  otherActions,
  type ActionKind,
  type FieldAction,
  type FieldSet,
  type SubmitFormat,
  type Trigger,
  type ViewFit,
} from './form-creator-actions';
import type { PrepField } from './form-creator-model';

export interface ActionsHost {
  /** Every field's name, in tab order (to show, hide, reset, submit) */
  fieldNames(): string[];
  pageCount(): number;
  /** The page shown, from 0 */
  currentPage(): number;
  /** A change was made (one Undo step) */
  changed(label: string): void;
}

type AddKind = Exclude<ActionKind, 'raw'>;

/** The trigger and action chosen last: kept for the next field, as
 *  Acrobat's Properties dialog keeps them */
let lastTrigger: Trigger = 'U';
let lastKind: AddKind = 'js';

let uid = 0;
const nextId = () => `ffa-${++uid}`;

function select<T extends string>(
  options: { value: T | string; label: string }[],
  value: string
): HTMLSelectElement {
  const s = el('select', { class: 'pref-select tp-control' });
  for (const o of options) s.append(el('option', { value: o.value }, o.label));
  s.value = value;
  return s;
}

function row(label: string, control: HTMLElement, hint?: string) {
  const id = control.id || nextId();
  control.id = id;
  return el(
    'div',
    { class: 'tp-field' },
    el('label', { class: 'tp-label', for: id }, label),
    control,
    hint ? el('small', { class: 'tp-hint' }, hint) : null
  );
}

/**
 * The Actions tab's rows for a field. The list is drawn again after each
 * change here; the whole tab is drawn again for another field, or Undo.
 */
export function actionsRows(f: PrepField, host: ActionsHost): HTMLElement[] {
  /** The action picked in the list */
  let picked: { t: Trigger; i: number } | null = null;
  const listOf = (t: Trigger): FieldAction[] => f.actions?.[t] ?? [];
  const setList = (t: Trigger, list: FieldAction[]) => {
    const next = { ...(f.actions ?? {}) };
    if (list.length) next[t] = list;
    else delete next[t];
    f.actions = Object.keys(next).length ? next : undefined;
  };
  const flat = () =>
    TRIGGERS.flatMap(({ value: t }) => listOf(t).map((_, i) => ({ t, i })));

  const trigger = select(TRIGGERS, lastTrigger);
  trigger.addEventListener('change', () => {
    lastTrigger = trigger.value as Trigger;
  });
  const kind = select(ACTION_KINDS, lastKind);
  const kindId = (kind.id = nextId());
  kind.addEventListener('change', () => {
    lastKind = kind.value as AddKind;
  });
  const add = el(
    'button',
    { type: 'button', class: 'pill-btn ffa-add' },
    icon('plus', 16),
    'Add…'
  );

  const list = el('div', {
    class: 'ffa-list',
    role: 'listbox',
    tabindex: '0',
    'aria-label': 'Actions',
  });
  const btn = (
    name: 'chevronUp' | 'chevronDown' | 'pencil' | 'trash',
    label: string,
    text?: string
  ) =>
    el(
      'button',
      {
        type: 'button',
        class: 'tb-btn ffa-btn',
        title: label,
        'aria-label': label,
      },
      icon(name, 16),
      text ?? null
    );
  const up = btn('chevronUp', 'Move up');
  const down = btn('chevronDown', 'Move down');
  const edit = btn('pencil', 'Edit', 'Edit…');
  const del = btn('trash', 'Delete', 'Delete');

  const draw = () => {
    const groups = TRIGGERS.filter(({ value: t }) => listOf(t).length);
    if (picked && !listOf(picked.t)[picked.i]) picked = null;
    list.replaceChildren(
      ...(groups.length
        ? groups.map(({ value: t, label }) =>
            el(
              'div',
              { class: 'ffa-group', role: 'group', 'aria-label': label },
              el('div', { class: 'ffa-group-title' }, label),
              ...listOf(t).map((a, i) => {
                const { title, detail } = describeAction(a);
                const on = picked?.t === t && picked.i === i;
                const item = el(
                  'div',
                  {
                    class: `ffa-item${on ? ' is-on' : ''}${a.kind === 'raw' ? ' is-kept' : ''}`,
                    role: 'option',
                    id: `${list.id || (list.id = nextId())}-${t}-${i}`,
                    'aria-selected': String(on),
                    title: `${title}: ${detail}`,
                  },
                  el('span', { class: 'ffa-num' }, `${i + 1}.`),
                  el(
                    'span',
                    { class: 'ffa-text' },
                    el('span', { class: 'ffa-title' }, title),
                    el('span', { class: 'ffa-detail' }, detail)
                  )
                );
                item.dataset.trigger = t;
                item.dataset.index = String(i);
                item.addEventListener('click', () => pick({ t, i }));
                item.addEventListener('dblclick', () => {
                  pick({ t, i });
                  void editPicked();
                });
                return item;
              })
            )
          )
        : [
            el(
              'p',
              { class: 'ffa-empty' },
              'No actions yet. Select a trigger and an action, then Add.'
            ),
          ])
    );
    const on = list.querySelector<HTMLElement>('.ffa-item.is-on');
    if (on) list.setAttribute('aria-activedescendant', on.id);
    else list.removeAttribute('aria-activedescendant');
    on?.scrollIntoView({ block: 'nearest' });
    const at = picked ? listOf(picked.t) : [];
    up.disabled = !picked || picked.i <= 0;
    down.disabled = !picked || picked.i >= at.length - 1;
    edit.disabled = !picked || at[picked.i]?.kind === 'raw';
    del.disabled = !picked;
  };
  const pick = (p: { t: Trigger; i: number } | null) => {
    picked = p;
    if (p) {
      trigger.value = lastTrigger = p.t;
    }
    draw();
  };

  const addAction = async () => {
    const t = trigger.value as Trigger;
    const k = kind.value as AddKind;
    const made = await editAction(newAction(k, host.currentPage()), host);
    if (!made) return;
    setList(t, [...listOf(t), made]);
    picked = { t, i: listOf(t).length - 1 };
    draw();
    host.changed('Add an action');
  };
  const editPicked = async () => {
    if (!picked) return;
    const { t, i } = picked;
    const a = listOf(t)[i];
    if (!a || a.kind === 'raw') return;
    const made = await editAction(a, host);
    if (!made || bodyKey(made) === bodyKey(a)) return;
    setList(
      t,
      listOf(t).map((x, j) => (j === i ? made : x))
    );
    draw();
    host.changed('Edit an action');
  };
  const deletePicked = () => {
    if (!picked) return;
    const { t, i } = picked;
    const rest = listOf(t).filter((_, j) => j !== i);
    setList(t, rest);
    picked = rest.length ? { t, i: Math.min(i, rest.length - 1) } : null;
    draw();
    host.changed('Delete an action');
  };
  const move = (d: -1 | 1) => {
    if (!picked) return;
    const { t, i } = picked;
    const now = [...listOf(t)];
    const to = i + d;
    if (to < 0 || to >= now.length) return;
    [now[i], now[to]] = [now[to], now[i]];
    setList(t, now);
    picked = { t, i: to };
    draw();
    host.changed('Move an action');
  };

  add.addEventListener('click', () => void addAction());
  edit.addEventListener('click', () => void editPicked());
  del.addEventListener('click', deletePicked);
  up.addEventListener('click', () => move(-1));
  down.addEventListener('click', () => move(1));
  list.addEventListener('keydown', (e) => {
    const all = flat();
    const at = picked
      ? all.findIndex((x) => x.t === picked!.t && x.i === picked!.i)
      : -1;
    let used = true;
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const d = e.key === 'ArrowUp' ? -1 : 1;
      if (e.altKey) move(d);
      else if (all.length)
        pick(all[Math.max(0, Math.min(all.length - 1, at + d))] ?? all[0]);
    } else if (e.key === 'Home' && all.length) pick(all[0]);
    else if (e.key === 'End' && all.length) pick(all[all.length - 1]);
    else if (e.key === 'Enter') void editPicked();
    else if (e.key === 'Delete' || e.key === 'Backspace') deletePicked();
    else used = false;
    if (used) {
      e.preventDefault();
      e.stopPropagation();
    }
  });
  draw();

  const rows: HTMLElement[] = [
    row('Select trigger', trigger),
    el(
      'div',
      { class: 'tp-field' },
      el('label', { class: 'tp-label', for: kindId }, 'Select action'),
      el('div', { class: 'ffp-inline' }, kind, add)
    ),
    el(
      'div',
      { class: 'tp-field' },
      el('span', { class: 'tp-label', 'aria-hidden': 'true' }, 'Actions'),
      list,
      el('div', { class: 'ffa-buttons' }, up, down, edit, del)
    ),
  ];
  const others = otherActions(f);
  if (others.length)
    rows.push(
      el('hr', { class: 'ffp-rule' }),
      el(
        'div',
        { class: 'ffp-kept', role: 'group', 'aria-label': 'Other actions' },
        el('div', { class: 'ffp-kept-title' }, 'Other actions'),
        el('ul', {}, ...others.map((k) => el('li', {}, k))),
        el(
          'p',
          { class: 'tp-hint' },
          "Kept as they are. Paperwing can't edit these actions."
        )
      )
    );
  return rows;
}

/* Each action's settings ----------------------------------------------------- */

/** A choice of a few, as radio buttons */
function radios<T extends string>(
  label: string,
  options: { value: T; label: string }[],
  value: T,
  onChange: (v: T) => void = () => {}
) {
  const name = nextId();
  let current = value;
  const group = el('div', {
    class: 'ffp-radios ffa-radios',
    role: 'radiogroup',
    'aria-label': label,
  });
  for (const o of options) {
    const id = nextId();
    const input = el('input', { type: 'radio', name, id, value: o.value });
    input.checked = o.value === value;
    input.addEventListener('change', () => {
      if (!input.checked) return;
      current = o.value;
      onChange(o.value);
    });
    group.append(
      el(
        'div',
        { class: 'ffp-radio' },
        el(
          'label',
          { class: 'tp-check', for: id },
          input,
          el('span', {}, o.label)
        )
      )
    );
  }
  return { el: group, value: () => current };
}

/** The form's fields with checkboxes (names chosen that aren't fields
 *  here stay, ticked, at the top) */
function fieldChecks(names: string[], chosen: string[], label: string) {
  const all = [...chosen.filter((n) => !names.includes(n)), ...names];
  const boxes = all.map((name) => {
    const id = nextId();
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
    { class: 'fd-list ffa-fields', role: 'group', 'aria-label': label },
    ...(boxes.length
      ? boxes.map((b) => b.row)
      : [el('p', { class: 'muted' }, 'There are no fields yet.')])
  );
  return {
    el: list,
    chosen: () => boxes.filter((b) => b.box.checked).map((b) => b.name),
    disable: (off: boolean) => {
      list.classList.toggle('is-off', off);
      for (const b of boxes) b.box.disabled = off;
    },
  };
}

const FIELD_SETS: { value: FieldSet; label: string }[] = [
  { value: 'all', label: 'All fields' },
  { value: 'only', label: 'Only these fields' },
  { value: 'except', label: 'All fields but these' },
];

/**
 * An action's settings, in a dialog (Acrobat asks for them as each is
 * added). The action as set, keeping what it was read as (null:
 * cancelled).
 */
export function editAction(
  a: FieldAction,
  host: Pick<ActionsHost, 'fieldNames' | 'pageCount'>
): Promise<FieldAction | null> {
  const title = describeAction(a).title;
  const error = el('p', { class: 'ffa-error', role: 'alert' });
  error.hidden = true;
  const fail = (message: string, focus?: HTMLElement): undefined => {
    error.textContent = message;
    error.hidden = false;
    focus?.focus();
    return undefined;
  };
  const text = (value: string, placeholder?: string) => {
    const input = el('input', {
      class: 'pref-select tp-control tp-text',
      type: 'text',
      spellcheck: 'false',
      autocomplete: 'off',
      placeholder,
    });
    input.value = value;
    return input;
  };
  let body: HTMLElement[] = [];
  let read: () => FieldAction | undefined = () => a;
  let first: HTMLElement | null = null;
  let wide = false;

  switch (a.kind) {
    case 'js': {
      const area = el('textarea', {
        class: 'pref-select tp-control tp-textarea ffp-code ffa-script',
        rows: '12',
        spellcheck: 'false',
      });
      area.value = a.script;
      first = area;
      wide = true;
      body = [
        row(
          'JavaScript',
          area,
          'Runs in Acrobat and other apps that run form scripts, Paperwing too.'
        ),
      ];
      read = () =>
        area.value.trim()
          ? { ...a, script: area.value }
          : fail('Type the script to run.', area);
      break;
    }
    case 'goto': {
      const pages = Math.max(1, host.pageCount());
      const page = el('input', {
        class: 'pref-select tp-control tp-number ffa-page',
        type: 'number',
        min: '1',
        max: String(pages),
        step: '1',
      });
      page.value = String(Math.min(pages, a.page + 1));
      const view = select(
        VIEW_FITS,
        a.view === 'XYZ' && a.zoom ? 'zoom' : a.view
      );
      const zoom = el('input', {
        class: 'pref-select tp-control tp-number',
        type: 'number',
        min: '1',
        max: '6400',
        step: '1',
      });
      zoom.value = String(a.view === 'XYZ' && a.zoom ? a.zoom : 100);
      const zoomRow = row('Zoom (%)', zoom);
      const showZoom = () => (zoomRow.hidden = view.value !== 'zoom');
      view.addEventListener('change', showZoom);
      showZoom();
      first = page;
      body = [
        row(
          'Page',
          el(
            'div',
            { class: 'tp-unit-row' },
            page,
            el('span', { class: 'tp-unit' }, `of ${pages}`)
          )
        ),
        row('View', view),
        zoomRow,
      ];
      read = () => {
        const n = Number(page.value);
        if (!Number.isInteger(n) || n < 1 || n > pages)
          return fail(`Type a page number from 1 to ${pages}.`, page);
        const fit = (view.value === 'zoom' ? 'XYZ' : view.value) as ViewFit;
        let z: number | null = null;
        if (view.value === 'zoom') {
          z = Number(zoom.value);
          if (!Number.isFinite(z) || z < 1 || z > 6400)
            return fail('Type a zoom from 1 to 6400%.', zoom);
        }
        // (where on the page it was, kept while the view stays)
        const same = fit === a.view;
        const out: FieldAction = {
          ...a,
          page: n - 1,
          view: fit,
          left: same ? a.left : undefined,
          top: same ? a.top : undefined,
          zoom: fit === 'XYZ' ? z : undefined,
        };
        for (const k of ['left', 'top', 'zoom'] as const)
          if ((out as Record<string, unknown>)[k] === undefined)
            delete (out as Record<string, unknown>)[k];
        return out;
      };
      break;
    }
    case 'uri': {
      const input = text(a.url, 'https://example.com');
      first = input;
      body = [
        row(
          'Web address',
          input,
          'A web page, or mailto: and an email address.'
        ),
      ];
      read = () => {
        const v = input.value.trim();
        if (!v) return fail('Type a web address.', input);
        return { ...a, url: v === a.url ? a.url : linkAddress(v) };
      };
      break;
    }
    case 'submit': {
      const url = text(a.url, 'https://example.com/submit');
      const format = select(SUBMIT_FORMATS, a.format);
      const checks = fieldChecks(host.fieldNames(), a.fields, 'Fields');
      const set = radios('Fields', FIELD_SETS, a.fieldSet, () => enable());
      const empty = el('input', { type: 'checkbox', id: nextId() });
      empty.checked = a.empty;
      const emptyRow = el(
        'label',
        { class: 'tp-field tp-check', for: empty.id },
        empty,
        el(
          'span',
          {},
          el('span', { class: 'tp-label' }, 'Include empty fields')
        )
      );
      const enable = () => {
        const pdf = format.value === 'PDF';
        set.el
          .querySelectorAll('input')
          .forEach((i) => ((i as HTMLInputElement).disabled = pdf));
        checks.disable(pdf || set.value() === 'all');
        empty.disabled = pdf;
      };
      format.addEventListener('change', enable);
      enable();
      first = url;
      body = [
        row('Web address (URL)', url, 'Where the form is sent.'),
        row('Export format', format),
        el(
          'div',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'Field selection'),
          set.el,
          checks.el
        ),
        emptyRow,
      ];
      read = () => {
        const v = url.value.trim();
        if (!v) return fail('Type the address to send the form to.', url);
        const fs = set.value();
        const fields = fs === 'all' ? [] : checks.chosen();
        if (fs !== 'all' && format.value !== 'PDF' && !fields.length)
          return fail('Select at least one field.');
        return {
          ...a,
          url: v === a.url ? a.url : linkAddress(v),
          format: format.value as SubmitFormat,
          fieldSet: fields.length ? fs : 'all',
          fields,
          empty: empty.checked,
        };
      };
      break;
    }
    case 'reset': {
      const checks = fieldChecks(host.fieldNames(), a.fields, 'Fields');
      const set = radios('Fields', FIELD_SETS, a.fieldSet, () =>
        checks.disable(set.value() === 'all')
      );
      checks.disable(a.fieldSet === 'all');
      body = [
        el(
          'div',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'Fields to reset'),
          set.el,
          checks.el
        ),
      ];
      read = () => {
        const fs = set.value();
        const fields = fs === 'all' ? [] : checks.chosen();
        if (fs !== 'all' && !fields.length)
          return fail('Select at least one field.');
        return { ...a, fieldSet: fields.length ? fs : 'all', fields };
      };
      break;
    }
    case 'hide': {
      const how = radios(
        'Show or hide',
        [
          { value: 'hide', label: 'Hide' },
          { value: 'show', label: 'Show' },
        ],
        a.hide ? 'hide' : 'show'
      );
      const checks = fieldChecks(host.fieldNames(), a.fields, 'Fields');
      body = [
        el(
          'div',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'Show or hide'),
          how.el
        ),
        el(
          'div',
          { class: 'tp-field' },
          el('span', { class: 'tp-label' }, 'Fields'),
          checks.el
        ),
      ];
      read = () => {
        const fields = checks.chosen();
        if (!fields.length) return fail('Select at least one field.');
        return { ...a, fields, hide: how.value() === 'hide' };
      };
      break;
    }
    case 'named': {
      const known = MENU_ITEMS.some((m) => m.value === a.name);
      const item = select(
        known ? MENU_ITEMS : [...MENU_ITEMS, { value: a.name, label: a.name }],
        a.name
      );
      first = item;
      body = [row('Menu item', item)];
      read = () => ({ ...a, name: item.value });
      break;
    }
    case 'import': {
      const file = text(a.file, 'data.fdf');
      const browse = el(
        'button',
        { type: 'button', class: 'pill-btn ffp-pick' },
        'Browse…'
      );
      browse.addEventListener('click', async () => {
        const [picked] = await pickFiles(DATA_ACCEPT);
        if (picked) file.value = picked.name;
      });
      file.id = nextId();
      first = file;
      body = [
        el(
          'div',
          { class: 'tp-field' },
          el('label', { class: 'tp-label', for: file.id }, 'Data file'),
          el('div', { class: 'ffp-inline' }, file, browse),
          el(
            'small',
            { class: 'tp-hint' },
            'Acrobat looks for it in the folder the PDF is in.'
          )
        ),
      ];
      read = () => {
        const v = file.value.trim();
        if (!v) return fail('Type the data file’s name.', file);
        return { ...a, file: v };
      };
      break;
    }
    case 'raw':
      return Promise.resolve(null);
  }
  if (first) {
    const f = first;
    queueMicrotask(() => f.focus());
  }
  return formDialog<FieldAction>(
    title,
    [el('div', { class: 'ffa-dialog' }, ...body, error)],
    () => read(),
    'OK',
    wide
  );
}
