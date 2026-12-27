/**
 * The signing page, paperwingapp.com/sign: someone sent a PDF to sign (a
 * request made in Paperwing, or any PDF form), and it's filled in, signed
 * and sent back from here. Everything happens in the browser: the PDF is
 * never uploaded, and nothing is kept, not even the signature.
 */
import { icon } from '../acro/icons';
import { el } from '../acro/tools/dom';
import { signatureDialog } from '../acro/tools/custom/sign-pdf-dialog';
import type { SigKind } from '../acro/tools/custom/sign-pdf-ink';
import {
  calculated,
  groupOff,
  groupText,
  isAsked,
} from '../acro/sign-request/rules';
import { plainText, type Group } from '../acro/sign-request/request';
import { declineDialog } from './decline';
import {
  answersIn,
  called,
  initialsOf,
  nextLeft,
  repeatsOf,
  signedName,
  signFields,
  today,
  turnOf,
  type SignField,
  type Widget,
} from './fields';
import { Pages } from './pages';
import { CannotSign, openPdf, type OpenedPdf } from './pdf';
import { popover } from './popover';
import { signedPdf, type Placed } from './save';
import { sendBack } from './send';

/** PDF.js turns a picture into the PDF's own with this, in its worker */
const TAKES_PICTURES = typeof OffscreenCanvas !== 'undefined';
// (typed signatures only need a canvas to draw on: an ordinary one will do)
if (!TAKES_PICTURES)
  (globalThis as any).OffscreenCanvas = function (w: number, h: number) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    return canvas;
  };
// The app's dropdowns, where the browser can draw them
if (CSS.supports('appearance', 'base-select')) void import('../acro/dropdowns');

const main = document.getElementById('sp-main')!;
const docName = document.getElementById('sp-doc')!;
const other = document.getElementById('sp-other') as HTMLButtonElement;
const live = document.getElementById('sp-live')!;
const say = (text: string) => {
  live.textContent = text;
};

let signing: Signing | null = null;

// ---- choosing the PDF ----

const picker = el('input', {
  type: 'file',
  accept: 'application/pdf,.pdf',
  hidden: true,
  id: 'sp-file',
});
document.body.append(picker);
picker.addEventListener('change', () => {
  const file = picker.files?.[0];
  picker.value = '';
  if (file) void open(file);
});

/** A link that opens beside the page, which it can't see or change */
const away = (href: string, text: string) =>
  el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

function showStart(problem?: CannotSign) {
  signing?.close();
  signing = null;
  document.body.classList.remove('is-signing');
  docName.textContent = '';
  other.hidden = true;
  const choose = el(
    'button',
    {
      type: 'button',
      class: 'accent-btn sp-big',
      id: 'sp-choose',
      onClick: () => picker.click(),
    },
    problem ? 'Choose another PDF' : 'Choose the PDF'
  );
  main.replaceChildren(
    el(
      'div',
      { class: 'sp-start' },
      el(
        'div',
        { class: `sp-drop${problem ? ' is-problem' : ''}` },
        problem && icon('alert', 28),
        el('h1', {}, problem?.title ?? 'Sign a PDF someone sent you'),
        el(
          'p',
          { ...(problem ? { role: 'alert' } : {}) },
          problem?.message ??
            'Drop in the PDF that was attached to the email, or choose it.'
        ),
        choose
      ),
      el(
        'ol',
        { class: 'sp-steps' },
        el('li', {}, el('b', {}, 'Open'), ' the PDF from the email'),
        el('li', {}, el('b', {}, 'Fill in'), ' and sign the marked fields'),
        el('li', {}, el('b', {}, 'Email it back'), ' to the sender')
      ),
      el(
        'p',
        { class: 'sp-private' },
        icon('lock', 16),
        'Your PDF stays on this device. Nothing is uploaded or kept, and you never need an account.'
      ),
      el(
        'p',
        { class: 'sp-legal' },
        away('https://paperwingapp.com/privacy/', 'Privacy'),
        away(
          'https://github.com/rohanvijaykumar/paperwing',
          'Free and open source (AGPL)'
        ),
        away(`${import.meta.env.BASE_URL}licenses.txt`, 'Licenses')
      )
    )
  );
  if (problem) choose.focus();
}

async function open(file: File) {
  if (signing?.unsent && !confirm(LEAVING)) return;
  signing?.close();
  signing = null;
  main.replaceChildren(
    el(
      'p',
      { class: 'sp-busy', role: 'status' },
      `Opening ${plainText(file.name)}…`
    )
  );
  try {
    const doc = await openPdf(file);
    const { request } = doc;
    const many = (request?.signers.length ?? 0) > 1;
    const turn = request && many ? turnOf(doc.widgets, request) : 0;
    const name = request?.from.name;
    if (turn === null) {
      void doc.pdf.loadingTask.destroy();
      throw new CannotSign(
        'Everyone has signed this PDF',
        `There's nothing left to fill in. ${request!.from.email ? `Email it to ${name || 'the sender'} at ${request!.from.email}, if nobody has.` : ''}`
      );
    }
    const fields = signFields(doc.widgets, request, turn);
    if (!fields.some((f) => !f.locked)) {
      void doc.pdf.loadingTask.destroy();
      if (request && fields.some((f) => f.widgets.some((w) => w.signed)))
        throw new CannotSign(
          'This PDF is signed already',
          `Its fields are locked. ${request.from.email ? `If you haven't sent it back, email it to ${name || 'the sender'} at ${request.from.email}. ` : ''}To change something, open the PDF from the email again and sign that.`
        );
      throw new CannotSign(
        'There are no fields to sign in this PDF',
        `Check that it's the right file. If it is, ask ${name || 'the person who sent it'} to mark where you sign and send it again.`
      );
    }
    signing = new Signing(file, doc, fields, turn);
    await signing.show();
  } catch (err) {
    if (!(err instanceof CannotSign)) console.error(err);
    showStart(
      err instanceof CannotSign
        ? err
        : new CannotSign(
            "This PDF couldn't be opened",
            'Try again, or try another browser.'
          )
    );
  }
}

/** The same PDF again, as it came */
async function reopen(file: File, who: number) {
  signing?.close();
  signing = null;
  main.replaceChildren(
    el(
      'p',
      { class: 'sp-busy', role: 'status' },
      `Opening ${plainText(file.name)}…`
    )
  );
  try {
    const doc = await openPdf(file);
    signing = new Signing(
      file,
      doc,
      signFields(doc.widgets, doc.request, who),
      who
    );
    await signing.show();
  } catch (err) {
    console.error(err);
    showStart(
      err instanceof CannotSign
        ? err
        : new CannotSign(
            "This PDF couldn't be opened",
            'Try again, or try another browser.'
          )
    );
  }
}

const LEAVING =
  "Your signed PDF hasn't been sent back yet. Leave it and lose what you filled in?";

other.addEventListener('click', () => {
  if (signing?.unsent && !confirm(LEAVING)) return;
  showStart();
  document.getElementById('sp-choose')?.focus();
});

let dragging = 0;
const drags = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
window.addEventListener('dragenter', (e) => {
  if (!drags(e)) return;
  dragging++;
  document.body.classList.add('is-dragging');
});
window.addEventListener('dragleave', (e) => {
  if (!drags(e)) return;
  dragging = Math.max(0, dragging - 1);
  if (!dragging) document.body.classList.remove('is-dragging');
});
window.addEventListener('dragover', (e) => {
  if (drags(e)) e.preventDefault();
});
window.addEventListener('drop', (e) => {
  dragging = 0;
  document.body.classList.remove('is-dragging');
  if (!drags(e)) return;
  e.preventDefault();
  // (not while a dialog is open: a picture is dropped into that)
  if (document.querySelector('.dlg-backdrop')) return;
  const file = e.dataTransfer!.files[0];
  if (file) void open(file);
});
window.addEventListener('beforeunload', (e) => {
  if (signing?.unsent) e.preventDefault();
});

// ---- signing it ----

class Signing {
  /** Something was filled in, and it hasn't gone back */
  unsent = false;
  private pages: Pages;
  private placed = new Map<string, Placed>();
  /** The signature and initials made here, for the other fields */
  private made: Partial<Record<SigKind, Omit<Placed, 'widget'>>> = {};
  private current: SignField | null = null;
  /** What was last put in for each kind of answer */
  private before = new Map<string, string>();
  private filling = false;
  private busy = false;
  private dates: { field: SignField; put: string }[] = [];
  /** Something was done: the first button says Start until then */
  private begun = false;
  private count = el('div', { class: 'sp-count' });
  private about = el('div', { class: 'sp-about', id: 'sp-about' });
  private filledTo = el('i', {});
  private go = el('button', {
    type: 'button',
    class: 'accent-btn sp-big',
    id: 'sp-next',
  });

  private name: string;

  constructor(
    private file: File,
    private doc: OpenedPdf,
    private fields: SignField[],
    /** Which of the request's signers this is */
    private me: number
  ) {
    this.name = plainText(file.name);
    for (const f of fields) this.named.set(f.name, f);
    this.pages = new Pages(doc, fields, {
      sign: (f, w, button) => void this.sign(f, w, button),
      changed: (f) => this.changed(f),
      entered: (f) => this.enter(f),
      left: () => this.update(),
      owner: (f) =>
        this.request?.fields[f.name]?.calc
          ? f.label
          : this.many && f.signer !== this.me
            ? `${called(this.request!.signers[f.signer], f.signer)} ${f.kind === 'signature' ? 'signs here' : 'fills this in'}`
            : '',
    });
    this.go.addEventListener('click', () => this.next());
  }

  private get request() {
    return this.doc.request;
  }
  private get many() {
    return (this.request?.signers.length ?? 0) > 1;
  }

  /** What's over the document: who asks, what they write, by when */
  private asks(): HTMLElement {
    const r = this.request;
    const who = r?.from.name || r?.from.email;
    const due = r?.due ? new Date(`${r.due}T00:00`) : null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    const by =
      due &&
      new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(due);
    const quiet = (label: string, id: string, run: () => void) =>
      el(
        'button',
        { type: 'button', class: 'quiet-btn', id, onClick: run },
        label
      );
    const as = el('select', {
      class: 'pref-select',
      id: 'sp-as',
      'aria-label': 'Who you are',
    });
    for (const [i, p] of (r?.signers ?? []).entries())
      as.append(el('option', { value: String(i) }, called(p, i)));
    as.value = String(this.me);
    as.addEventListener('change', () => void this.become(Number(as.value)));
    return el(
      'section',
      { class: 'sp-asked', 'aria-label': 'What you’re asked' },
      el(
        'p',
        {},
        who && el('b', {}, who),
        // (anyone can write any name in a PDF: the address says more, and
        // it's where the signed PDF goes)
        r?.from.name && r.from.email && ` (${r.from.email})`,
        who ? ' asks you to sign this' : 'Fill in the marked fields and sign',
        by ? (due! < now ? ` (it was due by ${by}). ` : ` by ${by}. `) : '. ',
        el('span', {}, 'It stays on this device until you email it.')
      ),
      r?.message && el('blockquote', { class: 'sp-message' }, r.message),
      el(
        'div',
        { class: 'sp-tools' },
        this.many &&
          el('label', { class: 'sp-as' }, el('span', {}, 'You are'), as),
        quiet('Start over', 'sp-over', () => this.startOver()),
        r && quiet('I won’t sign…', 'sp-decline', () => this.decline())
      )
    );
  }

  /** (someone signs out of turn, or it was taken for another's turn) */
  private async become(who: number) {
    if (who === this.me) return;
    const fields = signFields(this.doc.widgets, this.request, who);
    if (
      !fields.some((f) => !f.locked) ||
      (this.unsent && !confirm('Leave what you filled in?'))
    ) {
      (document.getElementById('sp-as') as HTMLSelectElement).value = String(
        this.me
      );
      return;
    }
    await reopen(this.file, who);
  }

  private startOver() {
    if (this.unsent && !confirm('Clear everything you filled in?')) return;
    void reopen(this.file, this.me);
  }

  private decline() {
    declineDialog(this.request, this.name, this.signer, () => {
      this.unsent = false;
    });
  }

  async show() {
    document.body.classList.add('is-signing');
    docName.textContent = this.name;
    docName.title = this.name;
    other.hidden = false;
    main.replaceChildren(
      this.asks(),
      this.pages.el,
      el(
        'div',
        { class: 'sp-bar' },
        el(
          'div',
          { class: 'sp-progress', 'aria-hidden': 'true' },
          this.filledTo
        ),
        this.count,
        this.about,
        this.go
      )
    );
    await this.pages.show();
    this.start();
    this.pages.el.addEventListener('keydown', (e) => {
      // Enter in a one-line field goes on to the next
      const t = e.target as HTMLElement;
      if (e.key !== 'Enter' || e.isComposing || !t.matches('input')) return;
      e.preventDefault();
      this.next();
    });
    this.update();
    window.scrollTo(0, 0);
    main.focus({ preventScroll: true });
    const n = this.left().length;
    say(
      `${this.name} is open. ${n === 1 ? '1 field has' : `${n} fields have`} to be filled in.`
    );
  }

  close() {
    this.pages.close();
    void this.doc.pdf.loadingTask.destroy();
  }

  /** What's known already: the date, and who's asked to sign */
  private start() {
    const signer = this.request?.signers[this.me];
    this.filling = true;
    for (const f of this.fields) {
      if (f.locked || f.kind !== 'text' || this.pages.value(f)) continue;
      if (f.role === 'date') {
        const put = today(f);
        this.pages.setText(f, put);
        this.dates.push({ field: f, put });
      } else if (f.role === 'name' && signer?.name)
        this.pages.setText(f, signer.name);
      else if (f.role === 'email' && signer?.email)
        this.pages.setText(f, signer.email);
    }
    this.filling = false;
    for (const f of this.fields)
      if (f.kind === 'text' && !this.before.get(f.role))
        this.before.set(f.role, this.pages.value(f));
  }

  private filled = (f: SignField) =>
    f.kind === 'signature'
      ? f.widgets.every((w) => w.signed || this.placed.has(w.id))
      : !!this.pages.value(f);

  private named = new Map<string, SignField>();
  /** A field's answer, as the request's rules see it */
  private answers = (name: string): string => {
    const f = this.named.get(name);
    if (!f) return '';
    if (f.kind === 'signature') return this.filled(f) ? 'signed' : '';
    return this.pages.answer(f).value;
  };

  private asked = (f: SignField) =>
    isAsked(this.request?.fields ?? {}, f.name, this.answers);

  private problem = (f: SignField): string =>
    f.kind === 'text' && !f.locked && !this.pages.typing(f)
      ? (this.pages.answer(f).problem ?? '')
      : '';

  /** The group of checkboxes a field is in, if too few or many are ticked */
  private offGroup(f: SignField): Group | undefined {
    return this.request?.groups?.find(
      (g) =>
        g.fields.includes(f.name) &&
        groupOff(
          {
            ...g,
            // (ones that aren't asked for now don't count)
            min: Math.min(
              g.min,
              g.fields.filter((n) =>
                isAsked(this.request!.fields, n, this.answers)
              ).length
            ),
          },
          this.answers
        )
    );
  }

  /** What has to be filled in or put right before it goes back: of a group
   *  of checkboxes, the first */
  private left(): SignField[] {
    const groups = new Set<Group>();
    return this.fields.filter((f) => {
      if (f.locked || !this.asked(f)) return false;
      const group = this.offGroup(f);
      if (group) return groups.size < groups.add(group).size;
      return (f.needed && !this.filled(f)) || !!this.problem(f);
    });
  }

  /** What may be left empty, and is */
  private optional = () =>
    this.fields.filter(
      (f) =>
        !f.locked &&
        !f.needed &&
        f.kind !== 'checkbox' &&
        this.asked(f) &&
        !this.filled(f)
    );

  private get signer(): string {
    const f = this.fields.find(
      (x) => x.role === 'name' && x.signer === this.me && this.pages.value(x)
    );
    return f
      ? this.pages.value(f)
      : (this.made.signature?.typed ??
          this.request?.signers[this.me]?.name ??
          '');
  }

  private enter(f: SignField) {
    this.begun = true;
    if (this.current !== f) {
      this.current = f;
      this.pages.mark(f);
    }
    this.update();
  }

  private changed(f: SignField | null) {
    if (this.filling) return;
    this.unsent = this.begun = true;
    if (f?.kind === 'text') {
      const value = this.pages.value(f);
      this.repeat(f, value);
    }
    this.update();
  }

  /** The same answer in the other fields for it */
  private repeat(f: SignField, value: string) {
    const others = repeatsOf(
      this.fields,
      f,
      this.before.get(f.role) ?? '',
      (x) => this.pages.value(x)
    );
    this.filling = true;
    for (const o of others) this.pages.setText(o, value);
    this.filling = false;
    this.before.set(f.role, value);
  }

  /** Totals, and the fields only asked for now and then: each may change
   *  what the next one goes by */
  private follow() {
    const asked = this.request?.fields;
    if (!asked) return;
    this.filling = true;
    for (let i = 0; i < 6; i++) {
      let again = false;
      for (const f of this.fields) {
        const { calc, when } = asked[f.name] ?? {};
        if (calc) {
          const total = calculated(calc, this.answers);
          if (total !== this.pages.answer(f).value) {
            this.pages.setText(f, total);
            again = true;
          }
        }
        if (!when) continue;
        const on = this.asked(f);
        this.pages.setAsked(f, on);
        if (on || f.locked || !this.filled(f)) continue;
        // (what isn't asked for any more isn't sent either)
        if (f.kind === 'signature')
          for (const w of f.widgets) {
            this.placed.delete(w.id);
            this.pages.drawSignature(f, w, null);
          }
        else this.pages.clear(f);
        again = true;
      }
      if (!again) break;
    }
    this.filling = false;
  }

  /** What the bar says about the field the signer is on */
  private describe(f: SignField | null): (Node | string)[] {
    if (!f || f.locked || !this.asked(f)) return [];
    const group = this.request?.groups?.find((g) => g.fields.includes(f.name));
    const wrong = this.problem(f);
    if (group)
      return [
        el(
          'span',
          this.unsent && this.offGroup(f) ? { class: 'sp-wrong' } : {},
          `${groupText(group)} of these ${group.fields.length}`
        ),
        f.hint ? `. ${f.hint}` : '',
      ];
    const more = wrong || f.hint;
    return [
      el('b', {}, f.label),
      f.needed ? '' : ' (optional)',
      ...(more
        ? [
            ': ',
            el('span', wrong ? { class: 'sp-wrong', role: 'alert' } : {}, more),
          ]
        : []),
    ];
  }

  private update() {
    if (this.filling) return;
    this.follow();
    const left = this.left();
    const n = left.length;
    const here = this.current && left.includes(this.current);
    const signHere = here && this.current!.kind === 'signature';
    this.pages.states(
      this.filled,
      (f) => !!this.problem(f) || (this.unsent && !!this.offGroup(f))
    );

    // How far along
    const all = this.fields.filter((f) => f.needed && this.asked(f)).length;
    const done = Math.max(0, all - n);
    this.filledTo.style.width = `${all ? Math.min(100, (100 * done) / all) : n ? 0 : 100}%`;
    const empty = this.optional();
    this.count.replaceChildren(
      ...(n
        ? [el('b', {}, `${n} required left`)]
        : [
            el('b', {}, empty.length ? 'Ready to send.' : 'All filled in.'),
            el('span', { class: 'sp-unsent' }, ' Not sent yet.'),
          ])
    );
    const about = this.describe(this.current);
    if (!n && empty.length && (!this.current || !empty.includes(this.current)))
      about.splice(
        0,
        about.length,
        el(
          'button',
          {
            type: 'button',
            class: 'quiet-btn',
            id: 'sp-optional',
            onClick: () => this.pages.goTo(empty[0]),
          },
          empty.length === 1
            ? `${empty[0].label} is still empty (optional)`
            : `${empty.length} optional fields are still empty`
        )
      );
    // (left as it is when it says the same: a button that's replaced while
    // it's pressed isn't clicked)
    const said = el('div', {}, ...about);
    if (said.innerHTML !== this.about.innerHTML)
      this.about.replaceChildren(...said.childNodes);

    // Where to go: the pointer beside it, and the button. (It stays by a
    // field while it's typed in.)
    const typing =
      this.current && this.pages.typing(this.current) ? this.current : null;
    const to =
      typing ?? nextLeft(this.fields, left, here ? null : this.current);
    const target = here ? this.current! : to;
    const spot = target?.widgets.find(
      (w) => !w.signed && !this.placed.has(w.id)
    );
    if (!target || !spot || (typing && !left.length && !here))
      this.pages.point(null);
    else
      this.pages.point(
        spot,
        !this.begun
          ? 'Start'
          : target.kind === 'signature'
            ? target.role === 'initials'
              ? 'Initial here'
              : 'Sign here'
            : target.kind === 'text'
              ? 'Fill in'
              : 'Choose',
        () => {
          if (target.kind === 'signature' && this.begun)
            void this.sign(target, spot, this.go);
          else this.pages.goTo(target, spot);
        }
      );
    this.go.replaceChildren(
      ...(this.busy
        ? [el('span', {}, 'Getting it ready…')]
        : n
          ? [
              el(
                'span',
                {},
                signHere
                  ? this.current!.role === 'initials'
                    ? 'Add initials'
                    : 'Sign here'
                  : this.begun
                    ? 'Next'
                    : 'Start'
              ),
              icon(signHere ? 'sign' : 'arrowDown', 18),
            ]
          : [
              icon('send', 18),
              el(
                'span',
                {},
                this.nextSigner() === null ? 'Send back' : 'Send on'
              ),
            ])
    );
    this.go.classList.toggle('is-ready', !n);
    this.go.disabled = this.busy;
  }

  /** Who signs after this one (null: nobody, it goes back) */
  private nextSigner(): number | null {
    if (!this.many) return null;
    const was = answersIn(this.doc.widgets);
    const mine = new Set(
      this.fields.filter((f) => f.signer === this.me).map((f) => f.name)
    );
    return turnOf(this.doc.widgets, this.request!, (name) =>
      mine.has(name) ? this.answers(name) || 'none' : was(name)
    );
  }

  private next() {
    if (this.busy) return;
    this.begun = true;
    // (what's typed is held to its rules once it's left)
    if (this.current && this.pages.typing(this.current))
      (document.activeElement as HTMLElement).blur();
    const left = this.left();
    if (!left.length) {
      void this.send();
      return;
    }
    const f = this.current;
    if (f?.kind === 'signature' && left.includes(f)) {
      const w = f.widgets.find((x) => !x.signed && !this.placed.has(x.id))!;
      void this.sign(f, w, this.go);
      return;
    }
    // (an empty field the signer is on isn't passed over)
    const to = nextLeft(this.fields, left, f);
    if (to)
      this.pages.goTo(
        to,
        to.widgets.find((w) => !w.signed && !this.placed.has(w.id))
      );
    this.tellLeft();
  }

  private tellLeft() {
    const n = this.left().length;
    say(
      n
        ? `${n} required left`
        : 'Everything required is filled in. It still has to be sent.'
    );
  }

  // ---- signatures ----

  private async sign(f: SignField, w: Widget, button: HTMLElement) {
    const kind: SigKind = f.role === 'initials' ? 'initials' : 'signature';
    const has = this.placed.has(w.id);
    // The same signature goes in the next field with one press
    const again = this.made[kind];
    if (again && !has) {
      this.place(f, w, again);
      return;
    }
    if (has && button !== this.go) {
      this.signedMenu(f, w, kind, button);
      return;
    }
    await this.make(f, w, kind);
  }

  private async make(f: SignField, w: Widget, kind: SigKind) {
    const name = this.signer;
    const choice = await signatureDialog(kind, popover, {
      text: kind === 'initials' ? initialsOf(name) : name,
      images: TAKES_PICTURES,
    });
    if (!choice || signing !== this) return;
    const made = {
      ink: choice.ink,
      color: choice.color,
      ...(choice.text ? { typed: choice.text } : {}),
    };
    this.made[kind] = made;
    // (changed: changed everywhere it's been put)
    for (const x of this.fields)
      for (const other of x.widgets)
        if (
          other !== w &&
          this.placed.has(other.id) &&
          (x.role === 'initials') === (kind === 'initials')
        )
          this.place(x, other, made, false);
    this.place(f, w, made);
    if (kind === 'signature' && choice.text) {
      const empty = this.fields.find(
        (x) =>
          x.role === 'name' &&
          x.kind === 'text' &&
          !x.locked &&
          !this.pages.value(x)
      );
      if (empty) {
        this.pages.setText(empty, choice.text);
        this.update();
      }
    }
  }

  private place(
    f: SignField,
    w: Widget,
    made: Omit<Placed, 'widget'>,
    tell = true
  ) {
    this.placed.set(w.id, { ...made, widget: w });
    this.pages.drawSignature(f, w, made);
    this.unsent = this.begun = true;
    this.update();
    if (tell) this.tellLeft();
  }

  private signedMenu(
    f: SignField,
    w: Widget,
    kind: SigKind,
    button: HTMLElement
  ) {
    const item = (label: string, run: () => void) =>
      el(
        'button',
        {
          type: 'button',
          class: 'menu-item',
          role: 'menuitem',
          onClick: () => {
            close();
            run();
          },
        },
        el('span', { class: 'mi-label' }, label)
      );
    const close = popover(
      button,
      el(
        'div',
        { role: 'menu', 'aria-label': f.label },
        item(
          kind === 'initials' ? 'Change initials…' : 'Change signature…',
          () => void this.make(f, w, kind)
        ),
        item('Remove', () => {
          this.placed.delete(w.id);
          this.pages.drawSignature(f, w, null);
          this.update();
          button.focus();
        })
      )
    );
  }

  // ---- sending it back ----

  private async send() {
    this.busy = true;
    this.update();
    say('Getting your signed PDF ready');
    try {
      // (open since yesterday: signed today)
      this.filling = true;
      for (const d of this.dates) {
        const now = today(d.field);
        if (now !== d.put && this.pages.value(d.field) === d.put) {
          this.pages.setText(d.field, now);
          d.put = now;
        }
      }
      this.filling = false;
      // (pages still being drawn would hold it up)
      this.pages.pause(true);
      const bytes = await signedPdf(
        this.doc,
        [...this.placed.values()],
        this.signer,
        // (a request's: another form may be filled in further elsewhere)
        this.request
          ? this.fields.filter((f) => !f.locked).map((f) => f.name)
          : []
      );
      if (signing !== this) return;
      const next = this.nextSigner();
      sendBack({
        file: new File([bytes], signedName(this.name), {
          type: 'application/pdf',
        }),
        request: this.request,
        signer: this.signer,
        next: next === null ? null : this.request!.signers[next],
        onSent: () => {
          this.unsent = false;
        },
      });
    } catch (err) {
      console.error(err);
      showProblem();
    } finally {
      this.filling = false;
      this.busy = false;
      this.pages.pause(false);
      this.update();
    }
  }
}

function showProblem() {
  const note = el(
    'p',
    { class: 'sp-problem', role: 'alert' },
    icon('alert', 18),
    "Your signed PDF couldn't be made, so nothing was saved. Try again, or try another browser."
  );
  document.querySelector('.sp-problem')?.remove();
  document.querySelector('.sp-bar')?.prepend(note);
  setTimeout(() => note.remove(), 12000);
}

showStart();
