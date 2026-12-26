/**
 * Request signature: what's typed in the panel (who signs, who asks, what
 * goes with it), and the settings of a field that the signer notices, over
 * its properties in Form fields.
 */
import './request-signature.css';
import { icon, type IconName } from '../../icons';
import {
  emailAddress,
  MAX_CC,
  MAX_MESSAGE,
  type Person,
  type SignRequest,
  type When,
} from '../../sign-request/request';
import { keepSender, sender } from '../../sign-request/sender';
import { el } from '../dom';
import type { PrepField } from './form-creator-model';

/** What a request is sent with, checked */
export type Request = Pick<
  SignRequest,
  'signers' | 'from' | 'message' | 'due' | 'cc'
>;

const COLOURS = [
  '#3b63fb',
  '#0b7a5c',
  '#b4450b',
  '#8b3fc4',
  '#b3286e',
  '#4e6b16',
];
export const signerColour = (i: number) => COLOURS[i % COLOURS.length];

const MAX_PEOPLE = 10;
let uid = 0;

type Input = HTMLInputElement | HTMLTextAreaElement;

function row(label: string, control: HTMLElement, hint?: string) {
  const id = (control.id ||= `rqf-${++uid}`);
  const said = el('small', {
    class: 'tp-hint rq-wrong',
    id: `${id}-wrong`,
    role: 'alert',
  });
  said.hidden = true;
  return el(
    'div',
    { class: 'tp-field' },
    el('label', { class: 'tp-label', for: id }, label),
    control,
    hint && el('small', { class: 'tp-hint' }, hint),
    said
  );
}

const input = (value: string, more: Record<string, string> = {}) => {
  const e = el('input', {
    type: 'text',
    class: 'pref-select tp-control tp-text',
    spellcheck: 'false',
    autocomplete: 'off',
    ...more,
  });
  e.value = value;
  return e;
};

/** Says what's wrong under a box ('': nothing is) */
function wrong(box: Input, text: string) {
  const said = box.parentElement?.querySelector<HTMLElement>('.rq-wrong');
  box.classList.toggle('is-invalid', !!text);
  box.setAttribute('aria-invalid', String(!!text));
  if (!said) return;
  said.textContent = text;
  said.hidden = !text;
}

const small = (name: IconName, title: string, onClick: () => void) =>
  el(
    'button',
    { type: 'button', class: 'tb-btn', title, 'aria-label': title, onClick },
    icon(name, 16)
  );

interface FormHost {
  /** People, or something said about them, changed */
  changed(): void;
  removed(i: number): void;
  moved(a: number, b: number): void;
  fieldsOf(i: number): number;
}

export class RequestForm {
  signers: Person[] = [{ name: '', email: '' }];
  /** Whose the next fields are */
  current = 0;
  readonly people = el('div', { class: 'tp-group rq-people' });
  readonly from = el('div', { class: 'tp-group rq-from' });
  readonly assign = el('div', { class: 'tp-field rq-assign' });
  readonly more = el('div', { class: 'tp-group rq-more' });
  private message = el('textarea', {
    class: 'pref-select tp-control tp-textarea',
    id: 'rq-message',
    rows: '3',
    maxlength: String(MAX_MESSAGE),
    placeholder: 'Optional',
  });
  private due = input('', { type: 'date', id: 'rq-due' });
  private cc = input('', {
    id: 'rq-cc',
    placeholder: 'Optional',
    inputmode: 'email',
  });

  constructor(private host: FormHost) {
    this.due.classList.add('tp-datetime');
    const empty = () => this.due.classList.toggle('is-empty', !this.due.value);
    empty();
    this.due.addEventListener('input', () => {
      empty();
      wrong(this.due, '');
    });
    this.cc.addEventListener('input', () => wrong(this.cc, ''));
    this.more.append(
      el('h3', { class: 'tp-group-title' }, 'With the request'),
      row(
        'Message',
        this.message,
        'In the email, and on the page they sign on.'
      ),
      row(
        'Sign by',
        this.due,
        'A date they see. Paperwing doesn’t remind them.'
      ),
      row(
        'Copies to',
        this.cc,
        'Email addresses that get the signed PDF when you do, with commas between them.'
      )
    );
    this.drawPeople();
    this.drawFrom();
  }

  reset() {
    this.signers = [{ name: '', email: '' }];
    this.current = 0;
    this.message.value = this.due.value = this.cc.value = '';
    this.due.classList.add('is-empty');
    this.drawPeople();
    this.drawFrom();
  }

  /** As the document was last sent (nothing typed over) */
  take(r: SignRequest) {
    if (this.signers.some((p) => p.name || p.email) || this.signers.length > 1)
      return;
    this.signers = r.signers.map((p) => ({ ...p }));
    this.message.value ||= r.message ?? '';
    this.cc.value ||= (r.cc ?? []).join(', ');
    this.current = 0;
    this.drawPeople();
  }

  called = (i: number): string =>
    this.signers[i]?.name.trim() ||
    this.signers[i]?.email.trim() ||
    `Signer ${i + 1}`;

  // ---- who signs ----

  private drawPeople() {
    const many = this.signers.length > 1;
    const box = (i: number, key: keyof Person, label: string) => {
      const e = input(this.signers[i][key], {
        id: `rq-${key}-${i}`,
        placeholder: 'Optional',
        ...(key === 'email' ? { inputmode: 'email' } : {}),
      });
      e.addEventListener('input', () => {
        this.signers[i][key] = e.value;
        wrong(e, '');
        this.drawAssign();
        if (many) this.host.changed();
      });
      return row(label, e);
    };
    this.people.replaceChildren(
      el('h3', { class: 'tp-group-title' }, 'Who signs'),
      ...this.signers.map((_, i) => {
        const swap = (to: number) => {
          [this.signers[i], this.signers[to]] = [
            this.signers[to],
            this.signers[i],
          ];
          this.host.moved(i, to);
          this.drawPeople();
          this.people.querySelector<HTMLElement>(`#rq-name-${to}`)?.focus();
        };
        const up = small('chevronUp', 'Signs earlier', () => swap(i - 1));
        const down = small('chevronDown', 'Signs later', () => swap(i + 1));
        up.disabled = !i;
        down.disabled = i === this.signers.length - 1;
        const dot = el('i', { class: 'rq-dot', 'aria-hidden': 'true' });
        dot.style.background = signerColour(i);
        return el(
          'div',
          {
            class: 'rq-person',
            role: 'group',
            'aria-label': `Signer ${i + 1}`,
          },
          many &&
            el(
              'div',
              { class: 'rq-person-head' },
              dot,
              el('b', {}, `Signer ${i + 1}`),
              up,
              down,
              small('trash', `Remove signer ${i + 1}`, () => {
                this.signers.splice(i, 1);
                this.current = Math.min(
                  this.current > i ? this.current - 1 : this.current,
                  this.signers.length - 1
                );
                this.host.removed(i);
                this.drawPeople();
                this.host.changed();
              })
            ),
          box(i, 'name', 'Name'),
          box(i, 'email', 'Email')
        );
      }),
      many
        ? el(
            'small',
            { class: 'tp-hint' },
            'They sign in this order. Each emails it to the next from the signing page, and the last one emails it back to you.'
          )
        : '',
      el(
        'button',
        {
          type: 'button',
          class: 'quiet-btn rq-add',
          id: 'rq-add',
          disabled: this.signers.length >= MAX_PEOPLE,
          onClick: () => {
            this.signers.push({ name: '', email: '' });
            this.current = this.signers.length - 1;
            this.drawPeople();
            this.host.changed();
            this.people
              .querySelector<HTMLElement>(`#rq-name-${this.current}`)
              ?.focus();
          },
        },
        icon('plus', 16),
        'Add another signer'
      )
    );
    this.drawAssign();
  }

  /** Whose the next fields are */
  private drawAssign() {
    this.assign.hidden = this.signers.length < 2;
    const choose = el('select', {
      class: 'pref-select tp-control',
      id: 'rq-for',
    });
    this.signers.forEach((_, i) =>
      choose.append(el('option', { value: String(i) }, this.called(i)))
    );
    choose.value = String(this.current);
    choose.addEventListener('change', () => {
      this.current = Number(choose.value);
    });
    this.assign.replaceChildren(
      el('label', { class: 'tp-label', for: 'rq-for' }, 'Fields for'),
      choose
    );
  }

  // ---- who asks ----

  private drawFrom(edit = !sender()) {
    const me = sender();
    const title = el('h3', { class: 'tp-group-title' }, 'From you');
    if (me && !edit) {
      this.from.replaceChildren(
        title,
        el(
          'div',
          { class: 'rq-me' },
          el(
            'span',
            {},
            el('b', {}, me.name),
            el('small', { title: me.email }, me.email)
          ),
          el(
            'button',
            {
              type: 'button',
              class: 'quiet-btn',
              id: 'rq-change',
              onClick: () => {
                this.drawFrom(true);
                this.from.querySelector('input')?.focus();
              },
            },
            'Change'
          )
        ),
        el(
          'small',
          { class: 'tp-hint' },
          'The signed PDF is emailed back here.'
        )
      );
      return;
    }
    const name = input(me?.name ?? '', {
      id: 'rq-my-name',
      autocomplete: 'name',
    });
    const email = input(me?.email ?? '', {
      id: 'rq-my-email',
      autocomplete: 'email',
      inputmode: 'email',
    });
    for (const e of [name, email])
      e.addEventListener('input', () => wrong(e, ''));
    this.from.replaceChildren(
      title,
      row('Your name', name, 'They see who asks.'),
      row('Your email', email, 'The signed PDF is emailed back here.')
    );
  }

  private readFrom():
    | { person: Person }
    | { bad: HTMLInputElement; why: string } {
    const name = this.from.querySelector<HTMLInputElement>('#rq-my-name');
    const email = this.from.querySelector<HTMLInputElement>('#rq-my-email');
    if (!name || !email) return { person: sender()! };
    if (!name.value.trim()) return { bad: name, why: 'Enter your name' };
    if (!email.value.trim())
      return { bad: email, why: 'Enter your email address' };
    const address = emailAddress(email.value);
    return address
      ? { person: { name: name.value.trim().slice(0, 200), email: address } }
      : { bad: email, why: 'This isn’t an email address' };
  }

  // ---- sending it ----

  /** All of it, checked; null when something has to be put right first
   *  (said beside it, and the cursor put there) */
  check(): Request | null {
    const stop = (box: Input, why: string): null => {
      wrong(box, why);
      box.scrollIntoView({ block: 'center' });
      box.focus();
      return null;
    };
    for (const [i, p] of this.signers.entries())
      if (p.email.trim() && !emailAddress(p.email))
        return stop(
          this.people.querySelector<HTMLInputElement>(`#rq-email-${i}`)!,
          /[,;]/.test(p.email)
            ? 'One address only. Add another signer below.'
            : 'This isn’t an email address'
        );
    const from = this.readFrom();
    if ('bad' in from) return stop(from.bad, from.why);
    const given = this.cc.value
      .split(/[,;\n]/)
      .map((x) => x.trim())
      .filter(Boolean);
    const bad = given.find((x) => !emailAddress(x));
    if (bad) return stop(this.cc, `“${bad}” isn’t an email address`);
    if (given.length > MAX_CC)
      return stop(this.cc, `Up to ${MAX_CC} addresses`);
    const { value: due } = this.due;
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (due && due < today) return stop(this.due, 'That day has passed');
    keepSender(from.person);
    this.drawFrom();
    const message = this.message.value.trim();
    return {
      signers: this.signers.map((p) => ({
        name: p.name.trim(),
        email: emailAddress(p.email),
      })),
      from: from.person,
      ...(message ? { message } : {}),
      ...(due ? { due } : {}),
      ...(given.length ? { cc: given } : {}),
    };
  }
}

// ---- a field's settings ----

interface Settings {
  /** The fields selected */
  fields: PrepField[];
  all: PrepField[];
  signers: string[];
  /** `redraw`: how it looks in the list and on the page changes too */
  changed(redraw: boolean, label?: string): void;
  /** The settings drawn again (one shows or hides others) */
  redraw(): void;
}

let groups = 0;

/** What's set for the person who signs: whose it is, whether it has to be
 *  filled in, what it's called and how to fill it in, and when it's asked
 *  for; for several checkboxes, how many to tick */
export function signerSettings(s: Settings): HTMLElement[] {
  const { fields, signers } = s;
  const one = fields.length === 1 ? fields[0] : null;
  const out: (HTMLElement | false | null)[] = [];
  const select = (
    label: string,
    options: [string, string][],
    value: string,
    put: (v: string) => void,
    id: string
  ) => {
    const e = el('select', { class: 'pref-select tp-control', id });
    for (const [v, text] of options) e.append(el('option', { value: v }, text));
    e.value = value;
    e.addEventListener('change', () => put(e.value));
    return row(label, e);
  };

  if (signers.length > 1) {
    const own = fields[0].signer ?? 0;
    const same = fields.every((f) => (f.signer ?? 0) === own);
    out.push(
      select(
        'Filled in by',
        [
          ...(same ? [] : ([['', 'Different people']] as [string, string][])),
          ...signers.map((n, i): [string, string] => [String(i), n]),
        ],
        same ? String(own) : '',
        (v) => {
          if (v === '') return;
          for (const f of fields) f.signer = Number(v);
          s.changed(true, 'Change who fills it in');
        },
        'rqs-signer'
      )
    );
  }

  const box = el('input', { type: 'checkbox', id: 'rqs-required' });
  const typed = fields.filter(
    (f) => !f.calculate || f.calculate.kind === 'none' || !f.readOnly
  );
  const on = typed.filter((f) => f.required).length;
  box.checked = on === typed.length && on > 0;
  box.indeterminate = on > 0 && on < typed.length;
  box.addEventListener('change', () => {
    for (const f of typed) f.required = box.checked;
    s.changed(true, box.checked ? 'Make required' : 'Make optional');
  });
  out.push(
    typed.length > 0 &&
      el(
        'label',
        { class: 'tp-field tp-check', for: 'rqs-required' },
        box,
        el(
          'span',
          {},
          el('span', { class: 'tp-label' }, 'Required'),
          el(
            'small',
            { class: 'tp-hint' },
            one
              ? 'It can’t be sent back without it.'
              : 'They can’t be left empty.'
          )
        )
      )
  );

  if (one) {
    const label = input(one.tooltip, {
      id: 'rqs-label',
      placeholder: one.name,
    });
    label.addEventListener('input', () => {
      one.tooltip = label.value;
      s.changed(false, 'Change a label');
    });
    const hint = input(one.hint ?? '', {
      id: 'rqs-hint',
      placeholder: 'Optional',
      maxlength: '300',
    });
    hint.addEventListener('input', () => {
      one.hint = hint.value || undefined;
      s.changed(false, 'Change instructions');
    });
    out.push(
      row(
        'Label',
        label,
        ['checkbox', 'radio'].includes(one.type)
          ? 'Shown when they get to it.'
          : 'Shown in the empty field.'
      ),
      row('Instructions', hint, 'Shown while they fill it in.'),
      ...whenRows(one, s)
    );
  }

  if (fields.length > 1 && fields.every((f) => f.type === 'checkbox'))
    out.push(...groupRows(s));
  const shown = out.filter((x): x is HTMLElement => !!x);
  return [
    el(
      'div',
      { class: 'rq-settings' },
      el('h4', {}, 'For the signer'),
      ...shown
    ),
  ];

  function whenRows(f: PrepField, s: Settings): HTMLElement[] {
    const others = [
      ...new Map(
        s.all
          .filter(
            (x) =>
              x.name !== f.name &&
              !['button', 'image', 'barcode'].includes(x.type) &&
              // (what it hangs on can't hang on it in turn)
              x.when?.field !== f.name
          )
          .map((x) => [x.name, x])
      ).values(),
    ];
    const gone = !!f.when && !others.some((x) => x.name === f.when!.field);
    if (!others.length && !f.when) return [];
    const put = (when: When | undefined) => {
      f.when = when;
      s.changed(false, 'Change when it’s asked for');
      s.redraw();
    };
    const rows = [
      select(
        'Ask for it',
        [
          ['', 'Always'],
          ...others.map((x): [string, string] => [
            x.name,
            `Depending on ${x.tooltip || x.name}`,
          ]),
          ...(gone
            ? ([[f.when!.field, `Depending on ${f.when!.field} (deleted)`]] as [
                string,
                string,
              ][])
            : []),
        ],
        f.when?.field ?? '',
        (v) => put(v ? { field: v, is: 'filled' } : undefined),
        'rqs-when'
      ),
    ];
    if (!f.when) return rows;
    const on = others.find((x) => x.name === f.when!.field);
    const ticked = on?.type === 'checkbox';
    const choices = on?.options?.length
      ? on.options.map((o, i): [string, string] => [
          on.optionValues?.[i] || o,
          o,
        ])
      : on?.type === 'radio'
        ? s.all
            .filter((x) => x.name === on.name)
            .map((x): [string, string] => [
              x.exportValue ?? '',
              x.tooltip && x.tooltip !== on.tooltip
                ? x.tooltip
                : (x.exportValue ?? ''),
            ])
        : null;
    rows.push(
      select(
        'When',
        [
          ['filled', ticked ? 'It’s ticked' : 'It’s filled in'],
          ['empty', ticked ? 'It isn’t ticked' : 'It’s left empty'],
          ...(ticked || on?.type === 'signature'
            ? []
            : ([['equals', 'The answer is…']] as [string, string][])),
        ],
        f.when.is,
        (v) =>
          put({
            field: f.when!.field,
            is: v as When['is'],
            ...(v === 'equals' ? { value: choices?.[0]?.[0] ?? '' } : {}),
          }),
        'rqs-is'
      )
    );
    if (f.when.is === 'equals') {
      const value = f.when.value ?? '';
      if (choices)
        rows.push(
          select(
            'Answer',
            choices,
            value,
            (v) => put({ ...f.when!, value: v }),
            'rqs-value'
          )
        );
      else {
        const e = input(value, { id: 'rqs-value' });
        e.addEventListener('input', () => {
          f.when = { ...f.when!, value: e.value };
          s.changed(false, 'Change when it’s asked for');
        });
        rows.push(row('Answer', e));
      }
    }
    return rows;
  }

  function groupRows(s: Settings): HTMLElement[] {
    const n = new Set(s.fields.map((f) => f.name)).size;
    const had = s.fields[0].group;
    const together =
      had && s.fields.every((f) => f.group?.id === had.id) ? had : null;
    const number = (value: number, id: string) => {
      const e = input(String(value), {
        type: 'number',
        id,
        min: '0',
        max: String(n),
        step: '1',
      });
      e.classList.add('tp-number');
      return e;
    };
    const min = number(together?.min ?? 0, 'rqs-min');
    const max = number(Math.min(n, together?.max ?? n), 'rqs-max');
    const put = () => {
      const a = Math.round(Number(min.value));
      const b = Math.round(Number(max.value));
      const bad = !(a >= 0 && b <= n && b >= 1 && a <= b);
      min.classList.toggle('is-invalid', bad);
      max.classList.toggle('is-invalid', bad);
      if (bad) return;
      const group =
        a === 0 && b === n
          ? undefined
          : {
              id: together?.id ?? `new-${++groups}-${Date.now()}`,
              min: a,
              max: b,
            };
      for (const f of s.fields) {
        f.group = group && { ...group };
        // (the number says what has to be ticked)
        if (group) f.required = false;
      }
      s.changed(false, 'Change how many to tick');
    };
    min.addEventListener('change', put);
    max.addEventListener('change', put);
    return [
      el(
        'div',
        {
          class: 'tp-field',
          role: 'group',
          'aria-label': 'How many they tick',
        },
        el('span', { class: 'tp-label' }, 'How many they tick'),
        el(
          'div',
          { class: 'rq-range' },
          el('label', { for: 'rqs-min' }, 'At least'),
          min,
          el('label', { for: 'rqs-max' }, 'at most'),
          max
        )
      ),
    ];
  }
}
