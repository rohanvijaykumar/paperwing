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
  fieldsLeft,
  initialsOf,
  nextLeft,
  repeatsOf,
  signedName,
  signFields,
  today,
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
    el('p', { class: 'sp-busy', role: 'status' }, `Opening ${file.name}…`)
  );
  try {
    const doc = await openPdf(file);
    const fields = signFields(doc.widgets, doc.request);
    if (!fields.some((f) => !f.locked)) {
      void doc.pdf.loadingTask.destroy();
      const name = doc.request?.from.name;
      throw new CannotSign(
        'There are no fields to sign in this PDF',
        `Check that it's the right file. If it is, ask ${name || 'the person who sent it'} to mark where you sign and send it again.`
      );
    }
    signing = new Signing(file.name, doc, fields);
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
  private count = el('span', { class: 'sp-count' });
  private go = el('button', {
    type: 'button',
    class: 'accent-btn sp-big',
    id: 'sp-next',
  });

  constructor(
    private name: string,
    private doc: OpenedPdf,
    private fields: SignField[]
  ) {
    this.pages = new Pages(doc, fields, {
      sign: (f, w, button) => void this.sign(f, w, button),
      changed: (f) => this.changed(f),
      entered: (f) => this.enter(f),
    });
    this.go.addEventListener('click', () => this.next());
  }

  async show() {
    document.body.classList.add('is-signing');
    docName.textContent = this.name;
    docName.title = this.name;
    other.hidden = false;
    const from = this.doc.request?.from;
    const asked = from?.name || from?.email;
    main.replaceChildren(
      el(
        'p',
        { class: 'sp-asked' },
        asked && el('b', {}, asked),
        asked ? ' asks you to sign this. ' : '',
        el('span', {}, 'It stays on this device until you email it back.')
      ),
      this.pages.el,
      el('div', { class: 'sp-bar' }, this.count, this.go)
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
      `${this.name} is open. ${n === 1 ? '1 field' : `${n} fields`} to fill in.`
    );
  }

  close() {
    this.pages.close();
    void this.doc.pdf.loadingTask.destroy();
  }

  /** What's known already: the date, and who's asked to sign */
  private start() {
    const signers = this.doc.request?.signers ?? [];
    this.filling = true;
    for (const f of this.fields) {
      if (f.locked || f.kind !== 'text' || this.pages.value(f)) continue;
      const signer = signers[this.doc.request?.fields[f.name]?.signer ?? 0];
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

  private left = () => fieldsLeft(this.fields, this.filled);

  private get signer(): string {
    const f = this.fields.find((x) => x.role === 'name' && this.pages.value(x));
    return f
      ? this.pages.value(f)
      : (this.made.signature?.typed ??
          this.doc.request?.signers[0]?.name ??
          '');
  }

  private enter(f: SignField) {
    if (this.current === f) return;
    this.current = f;
    this.pages.mark(f);
    this.update();
  }

  private changed(f: SignField | null) {
    if (this.filling) return;
    this.unsent = true;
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

  private update() {
    const left = this.left();
    const n = left.length;
    const here = this.current && left.includes(this.current);
    const signHere = here && this.current!.kind === 'signature';
    this.count.replaceChildren(
      n
        ? el('b', {}, `${n} left`)
        : el(
            'span',
            {},
            el('b', {}, 'All filled in.'),
            el('span', { class: 'sp-unsent' }, ' Not sent yet.')
          )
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
                  : 'Next'
              ),
              icon(signHere ? 'sign' : 'arrowDown', 18),
            ]
          : [icon('send', 18), el('span', {}, 'Send back')])
    );
    this.go.classList.toggle('is-ready', !n);
    this.go.disabled = this.busy;
  }

  private next() {
    if (this.busy) return;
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
    say(n ? `${n} left` : 'All filled in. It still has to be sent back.');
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
    this.unsent = true;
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
        this.signer
      );
      if (signing !== this) return;
      sendBack({
        file: new File([bytes], signedName(this.name), {
          type: 'application/pdf',
        }),
        request: this.doc.request,
        signer: this.signer,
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
