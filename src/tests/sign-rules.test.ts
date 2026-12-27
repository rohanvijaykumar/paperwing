/**
 * Request signature: what the sender can set for the people who sign (whose
 * a field is, what has to be typed in it, when it's asked for, how many
 * boxes to tick, totals), as the signing page and the check follow it.
 */
import { describe, expect, it } from 'vitest';
import {
  formatScripts,
  validateScript,
  type FieldFormat,
  type FieldValidate,
} from '../acro/tools/custom/form-creator-scripts';
import {
  newField,
  type FieldType,
  type PrepField,
} from '../acro/tools/custom/form-creator-model';
import {
  requestFields,
  requestGroups,
} from '../acro/tools/custom/request-signature';
import { requestEmail } from '../acro/sign-request/email';
import {
  parseRequest,
  requestText,
  type SignRequest,
} from '../acro/sign-request/request';
import { offTotals, summary, type State } from '../acro/sign-request/returned';
import {
  calculated,
  groupOff,
  groupText,
  isAsked,
  numberIn,
} from '../acro/sign-request/rules';
import { answer, dateIn, rulesOf } from '../sign/answers';
import {
  answersIn,
  declineEmail,
  nextEmail,
  replyEmail,
  signFields,
  turnOf,
  type Widget,
} from '../sign/fields';

const request = (over: Partial<SignRequest> = {}): SignRequest => ({
  id: 'abcd-1234',
  from: { name: 'Alex Morgan', email: 'alex@example.com' },
  signers: [
    { name: 'Sam Lee', email: 'sam@example.com' },
    { name: 'Priya Shah', email: 'priya@example.com' },
  ],
  fields: {
    Sam: { role: 'signature', signer: 0 },
    'Sam name': { role: 'name', signer: 0 },
    Priya: { role: 'signature', signer: 1 },
  },
  sent: '2026-12-26T10:00:00.000Z',
  ...over,
});
const widget = (
  name: string,
  y: number,
  over: Partial<Widget> = {}
): Widget => ({
  id: name,
  name,
  kind: 'text',
  page: 0,
  box: { x: 10, y, width: 100, height: 20 },
  required: false,
  readOnly: false,
  hidden: false,
  label: '',
  ...over,
});
const answers = (all: Record<string, string>) => (name: string) =>
  all[name] ?? '';

/** Typed in a field with this format, as the page keeps and shows it */
const typed = (
  text: string,
  format: FieldFormat = { kind: 'none' },
  validate: FieldValidate = { kind: 'none' }
) => {
  const { F, K } = formatScripts(format);
  const a = answer(
    text,
    rulesOf({
      Format: [F],
      Keystroke: [K],
      Validate: [validateScript(validate)],
    }),
    'other',
    new Date(2026, 11, 26, 15, 5)
  );
  return a.problem ?? `${a.value} → ${a.shown}`;
};

describe('what travels in the request', () => {
  it('is read back: people, message, day, copies, and each field’s settings', () => {
    const r = request({
      message: 'Hello,\nplease sign.',
      due: '2027-01-15',
      cc: ['pat@example.com'],
      groups: [{ fields: ['A', 'B'], min: 1, max: 2 }],
      fields: {
        A: { role: 'other', signer: 0, hint: 'As on your card' },
        B: { role: 'other', signer: 1, when: { field: 'A', is: 'filled' } },
        C: {
          role: 'other',
          signer: 0,
          when: { field: 'A', is: 'equals', value: 'Yes' },
        },
        D: { role: 'other', signer: 0, calc: { op: 'SUM', fields: ['A'] } },
      },
    });
    expect(JSON.parse(JSON.stringify(parseRequest(requestText(r))))).toEqual(r);
  });

  it('takes nothing that could do harm', () => {
    const r = parseRequest(
      JSON.stringify({
        v: 1,
        id: 'abcd-1234',
        due: 'soon',
        message: `a\u0000b${'x'.repeat(5000)}`,
        cc: ['a@b.com?bcc=x@y.com', 'ok@b.com', 7],
        groups: [{ fields: [], min: 0, max: 0 }, { fields: ['A'], min: 5 }, 3],
        fields: {
          A: { when: { field: 3 }, calc: { op: 'eval', fields: ['A'] } },
        },
      })
    )!;
    expect(r.due).toBeUndefined();
    expect(r.message).toHaveLength(2000);
    expect(r.cc).toEqual(['ok@b.com']);
    expect(r.groups).toEqual([{ fields: ['A'], min: 1, max: 1 }]);
    expect(r.fields.A).toEqual({ role: 'other', signer: 0 });
  });

  const made = (type: FieldType, over: Partial<PrepField>): PrepField => ({
    ...newField(String(over.name), type, 1, 0, 50, 50),
    ...over,
  });
  it('comes from the fields: whose, how, when, and totals that can’t be typed in', () => {
    const fields = [
      made('text', { name: 'Qty', signer: 1, hint: ' Whole boxes ' }),
      made('text', {
        name: 'Total',
        readOnly: true,
        calculate: { kind: 'simple', op: 'SUM', fields: ['Qty'] },
      }),
      made('text', { name: 'Why', when: { field: 'Qty', is: 'filled' } }),
      made('text', { name: 'Gone', when: { field: 'Deleted', is: 'filled' } }),
      made('text', { name: 'Fixed', readOnly: true }),
    ];
    expect({ ...requestFields(fields) }).toEqual({
      Qty: { role: 'other', signer: 1, hint: 'Whole boxes' },
      Total: {
        role: 'other',
        signer: 0,
        calc: { op: 'SUM', fields: ['Qty'] },
      },
      Why: { role: 'other', signer: 0, when: { field: 'Qty', is: 'filled' } },
      Gone: { role: 'other', signer: 0 },
    });
  });

  it('has the groups that still ask for something', () => {
    const box = (name: string, id: string, min: number, max: number) =>
      made('checkbox', { name, group: { id, min, max } });
    expect(
      requestGroups([
        box('A', 'g', 1, 3),
        box('B', 'g', 1, 3),
        box('C', 'h', 0, 1),
        box('D', 'i', 3, 3),
      ])
    ).toEqual([
      // (one of its three was deleted)
      { fields: ['A', 'B'], min: 1, max: 2 },
      { fields: ['D'], min: 1, max: 1 },
    ]);
  });
});

describe('what’s typed in a field', () => {
  it('a number is kept plain and shown as the sender has it', () => {
    const money: FieldFormat = {
      kind: 'number',
      decimals: 2,
      sep: 0,
      neg: 2,
      currency: '$',
      place: 'before',
    };
    expect(typed('1200', money)).toBe('1200 → $1,200.00');
    expect(typed('$1,200.50', money)).toBe('1200.5 → $1,200.50');
    expect(typed('12,5', money)).toBe('12.5 → $12.50');
    expect(typed('(3)', money)).toBe('-3 → ($3.00)');
    expect(typed('twelve', money)).toBe('Enter a number');
    expect(typed('1.234,5', { ...money, sep: 2 })).toBe('1234.5 → $1.234,50');
    expect(typed('0.25', { kind: 'percent', decimals: 0, sep: 0 })).toBe(
      '0.25 → 25%'
    );
    expect(typed('25%', { kind: 'percent', decimals: 0, sep: 0 })).toBe(
      '0.25 → 25%'
    );
  });

  it('a number has to be in its range, with a format or without', () => {
    const adult: FieldValidate = { kind: 'range', min: 18, max: null };
    expect(typed('17', undefined, adult)).toBe('Enter 18 or more');
    expect(typed('18', undefined, adult)).toBe('18 → 18');
    expect(typed('x', undefined, adult)).toBe('Enter a number');
    expect(typed('11', undefined, { kind: 'range', min: 1, max: 10 })).toBe(
      'Enter a number from 1 to 10'
    );
    expect(typed('', undefined, adult)).toBe(' → ');
  });

  it('a date in any usual way, in the order the sender has', () => {
    const us: FieldFormat = { kind: 'date', pattern: 'mm/dd/yyyy' };
    const word: FieldFormat = { kind: 'date', pattern: 'mmm d, yyyy' };
    expect(typed('1/5/27', us)).toBe('01/05/2027 → 01/05/2027');
    expect(typed('2027-01-05', us)).toBe('01/05/2027 → 01/05/2027');
    expect(typed('5 january 2027', word)).toBe('Jan 5, 2027 → Jan 5, 2027');
    expect(typed('2/30/2027', us)).toBe('Enter a date, like 12/26/2026');
    expect(typed('soon', word)).toBe('Enter a date, like Dec 26, 2026');
    expect(dateIn('5.1.27', 'dd.mm.yyyy')?.getMonth()).toBe(0);
    expect(dateIn('13/13/2027', 'mm/dd/yyyy')).toBeNull();
  });

  it('times, phone numbers and the like are put right, or asked for', () => {
    expect(typed('3:05 pm', { kind: 'time', pattern: 'HH:MM' })).toBe(
      '15:05 → 15:05'
    );
    expect(typed('25:00', { kind: 'time', pattern: 'HH:MM' })).toMatch(
      /^Enter a time/
    );
    const special = (s: 'zip' | 'zip4' | 'phone' | 'ssn' | 'mask', mask = '') =>
      ({ kind: 'special', special: s, mask }) as FieldFormat;
    expect(typed('+1 555.123.4567', special('phone'))).toBe(
      '(555) 123-4567 → (555) 123-4567'
    );
    expect(typed('555', special('phone'))).toMatch(/^Enter a phone/);
    expect(typed('123456789', special('zip4'))).toContain('12345-6789');
    expect(typed('1234', special('zip'))).toMatch(/^Enter/);
    expect(typed('AB-12', special('mask', 'AA-99'))).toBe('AB-12 → AB-12');
    expect(typed('A1-12', special('mask', 'AA-99'))).toMatch(/^Enter/);
  });

  it('a date or a time PDF.js has taken out of the scripts', () => {
    const is = (format: string, t: string) => {
      const a = answer(t, rulesOf(null, format), 'other');
      return a.problem ? 'wrong' : a.value;
    };
    expect(is('mm/dd/yyyy', '15 january 2027')).toBe('01/15/2027');
    expect(is('mm/dd/yyyy', 'soon')).toBe('wrong');
    expect(is('h:MM tt', '15:05')).toBe('3:05 pm');
    expect(is('m/d/yy HH:MM', '1/5/27 9:00')).toBe('1/5/27 9:00');
  });

  it('an email address has to be one', () => {
    const none = rulesOf(null);
    expect(answer('sam@', none, 'email').problem).toBe(
      'Enter an email address'
    );
    expect(answer(' sam@example.com', none, 'email').value).toBe(
      'sam@example.com'
    );
  });
});

describe('rules between fields', () => {
  it('one field is asked for as another is filled in, and so on down', () => {
    const fields: SignRequest['fields'] = {
      Plan: { role: 'other', signer: 0 },
      Other: {
        role: 'other',
        signer: 0,
        when: { field: 'Plan', is: 'equals', value: 'Other' },
      },
      Why: { role: 'other', signer: 0, when: { field: 'Other', is: 'filled' } },
      Loop: { role: 'other', signer: 0, when: { field: 'Loop', is: 'empty' } },
    };
    const on = (name: string, a: Record<string, string>) =>
      isAsked(fields, name, answers(a));
    expect(on('Other', {})).toBe(false);
    expect(on('Other', { Plan: ' other' })).toBe(true);
    expect(on('Why', { Plan: 'Other', Other: 'x' })).toBe(true);
    expect(on('Why', { Plan: 'Basic', Other: 'x' })).toBe(false);
    expect(on('Loop', {})).toBe(true);
    // (made to hang the page)
    const chain: SignRequest['fields'] = Object.fromEntries(
      Array.from({ length: 5000 }, (_, i) => [
        `x${i}`,
        {
          role: 'other' as const,
          signer: 0,
          when: { field: `x${i + 1}`, is: 'empty' as const },
        },
      ])
    );
    let asked = 0;
    isAsked(chain, 'x0', () => {
      asked++;
      return '';
    });
    expect(asked).toBeLessThan(25);
  });

  it('so many boxes of a group', () => {
    const g = { fields: ['A', 'B', 'C'], min: 1, max: 2 };
    expect(groupOff(g, answers({}))).toBe(true);
    expect(groupOff(g, answers({ A: 'on' }))).toBe(false);
    expect(groupOff(g, answers({ A: 'on', B: 'on', C: 'on' }))).toBe(true);
    expect(groupText(g)).toBe('Choose 1 or 2');
    expect(groupText({ ...g, max: 3 })).toBe('Choose at least 1');
    expect(groupText({ ...g, min: 0 })).toBe('Choose up to 2');
    expect(groupText({ ...g, min: 2 })).toBe('Choose 2');
  });

  it('totals, from numbers however they’re written', () => {
    const sum = (op: 'SUM' | 'AVG' | 'MAX', a: Record<string, string>) =>
      calculated({ op, fields: ['A', 'B'] }, answers(a));
    expect(sum('SUM', {})).toBe('');
    expect(sum('SUM', { A: '0.1', B: '0.2' })).toBe('0.3');
    expect(sum('SUM', { A: '1,200', B: '$3.50' })).toBe('1203.5');
    expect(sum('AVG', { A: '4' })).toBe('2');
    expect(sum('MAX', { A: '-4', B: '-9' })).toBe('-4');
    expect(numberIn('1.234,50')).toBe(1234.5);
    expect(numberIn('1,234')).toBe(1234);
    expect(numberIn('no')).toBeNaN();
  });
});

describe('more than one signer', () => {
  const both = [
    widget('Sam', 10, { kind: 'signature', required: true }),
    widget('Sam name', 40, { required: true }),
    widget('Priya', 70, { kind: 'signature' }),
  ];
  it('each fills in their own fields', () => {
    const own = (me: number) =>
      signFields(both, request(), me)
        .filter((f) => !f.locked)
        .map((f) => `${f.name}${f.needed ? '*' : ''}`);
    expect(own(0)).toEqual(['Sam*', 'Sam name*']);
    // (nothing of Priya's is marked as required: her signature is)
    expect(own(1)).toEqual(['Priya*']);
  });

  it('takes turns: the first with something left', () => {
    expect(turnOf(both, request())).toBe(0);
    const signed = (names: string[]) =>
      both.map((w) =>
        names.includes(w.name)
          ? w.kind === 'signature'
            ? { ...w, signed: true }
            : { ...w, value: 'x' }
          : w
      );
    expect(turnOf(signed(['Sam']), request())).toBe(0);
    expect(turnOf(signed(['Sam', 'Sam name']), request())).toBe(1);
    expect(turnOf(signed(['Sam', 'Sam name', 'Priya']), request())).toBeNull();
    expect(answersIn(signed(['Sam']))('Sam')).toBe('signed');
  });

  it('goes on to the next by email, then back, with copies', () => {
    const r = request({ cc: ['pat@example.com', 'jo@example.com'] });
    const on = nextEmail(r, r.signers[1], 'Lease signed.pdf', 'Sam Lee');
    expect(on.url).toMatch(/^mailto:priya@example\.com\?subject=Please%20sign/);
    expect(on.body).toContain('Alex Morgan asks you to sign');
    expect(on.body).toContain('https://paperwingapp.com/sign');
    expect(on.cc).toEqual([]);
    expect(replyEmail(r, 'Lease signed.pdf', 'Priya').url).toMatch(
      /^mailto:alex@example\.com\?cc=pat@example\.com,jo@example\.com&subject=/
    );
    expect(declineEmail(r, 'Lease.pdf', 'Sam Lee', 'Wrong price').body).toBe(
      "Hi Alex,\r\n\r\nI'm not signing Lease.pdf.\r\n\r\nWrong price\r\n\r\nSam Lee"
    );
  });

  it('the first email says when, why, and where it goes from there', () => {
    const { body } = requestEmail(
      'Lease.pdf',
      { name: 'Sam', email: '' },
      { name: 'Alex', email: 'a@b.com' },
      { message: 'See page 2.', due: '2027-01-15', passedOn: true }
    );
    expect(body).toContain(
      'Hi Sam,\n\nSee page 2.\n\nPlease sign the attached PDF by January 15, 2027:'
    );
    expect(body).toContain('email it to the next person');
    const long = requestEmail(
      'Lease.pdf',
      { name: '', email: '' },
      { name: 'Alex', email: 'a@b.com' },
      { message: 'é'.repeat(900) }
    ).body;
    expect(long).not.toContain('éé');
    expect(long).toContain('a message from me on the page');
  });
});

describe('the check follows the same rules', () => {
  const state = (
    name: string,
    is: string,
    over: Partial<State['f']> = {}
  ): State => ({
    f: {
      name,
      label: name,
      type: 'Tx',
      flags: 2,
      asked: { role: 'other', signer: 0 },
      ...over,
    },
    full: !!is,
    was: '',
    is,
  });
  const one = request({ signers: [{ name: 'Sam', email: '' }] });

  it('a field that wasn’t asked for isn’t missing', () => {
    const r = {
      ...one,
      fields: {
        Plan: { role: 'other', signer: 0 },
        Other: {
          role: 'other',
          signer: 0,
          when: { field: 'Plan', is: 'equals', value: 'Other' },
        },
      },
    } as SignRequest;
    const of = (plan: string) =>
      summary(
        [
          state('Plan', plan, { asked: r.fields.Plan }),
          state('Other', '', { asked: r.fields.Other }),
        ],
        r
      ).missing;
    expect(of('Basic')).toEqual([]);
    expect(of('Other')).toEqual(['Other']);
  });

  it('too few boxes ticked are missing', () => {
    const r = { ...one, groups: [{ fields: ['A', 'B'], min: 1, max: 2 }] };
    const of = (a: string) =>
      summary(
        [
          state('Name', 'x'),
          state('A', a, { type: 'Btn', flags: 0 }),
          state('B', '', { type: 'Btn', flags: 0 }),
        ],
        r
      ).missing;
    expect(of('')).toEqual(['A', 'B']);
    expect(of('Yes')).toEqual([]);
  });

  it('a total that isn’t the sum is noticed', () => {
    const calc = { op: 'SUM' as const, fields: ['A'] };
    const total = (is: string) => [
      state('A', '1200'),
      state('Total', is, { asked: { role: 'other', signer: 0, calc } }),
    ];
    expect(offTotals(total('1200'))).toBe(false);
    expect(offTotals(total(''))).toBe(false);
    expect(offTotals(total('9'))).toBe(true);
    expect(summary(total(''), one).missing).toEqual([]);
  });
});
