import { defineTool, type Field, type Group, type Values } from '../spec';

/** The page's rule cards have no ids: each is reached by its place in
 *  `#label-rules` (header, pages, style + prefix, start + continue) */
const card = (n: number, rest: string) =>
  `@#label-rules > div:nth-child(${n}) > div:nth-child(${rest})`;

/** How many rules are on: rule 1 always, then each "Add a rule" switch */
const rulesOn = (v: Values) =>
  1 +
  (v.rule2 ? 1 : 0) +
  (v.rule3 && v.rule2 ? 1 : 0) +
  (v.rule4 && v.rule3 && v.rule2 ? 1 : 0);

const STYLES = [
  { value: 'DecimalArabic', label: '1, 2, 3' },
  { value: 'LowercaseRoman', label: 'i, ii, iii' },
  { value: 'UppercaseRoman', label: 'I, II, III' },
  { value: 'LowercaseLetters', label: 'a, b, c' },
  { value: 'UppercaseLetters', label: 'A, B, C' },
  { value: 'NoLabelPrefixOnly', label: 'Prefix only' },
];

/** One rule card's fields */
function rule(n: number): Field[] {
  const on = (v: Values) => rulesOn(v) >= n;
  return [
    {
      kind: 'pages',
      key: `pages${n}`,
      label: 'Pages',
      hint: 'Blank is every page. Also odd, even and end.',
      default: '',
      bento: card(n, '2) > input'),
      when: on,
    },
    {
      kind: 'select',
      key: `style${n}`,
      label: 'Style',
      default: 'DecimalArabic',
      options: STYLES,
      bento: card(n, '3) select'),
      when: on,
    },
    {
      kind: 'text',
      key: `prefix${n}`,
      label: 'Prefix',
      default: '',
      placeholder: 'Optional, e.g. A-',
      bento: card(n, '3) input[type="text"]'),
      when: on,
    },
    {
      kind: 'number',
      key: `start${n}`,
      label: 'Start at',
      default: 1,
      min: 0,
      step: 1,
      bento: card(n, '4) input[type="number"]'),
      when: on,
    },
    {
      kind: 'checkbox',
      key: `continue${n}`,
      label: 'Continue numbering across separate ranges',
      default: false,
      bento: card(n, '4) input[type="checkbox"]'),
      when: on,
    },
  ];
}

/** "Add a rule" switches: each presses the page's Add rule once */
function addRule(n: number, label: string): Field {
  return {
    kind: 'checkbox',
    key: `rule${n}`,
    label,
    default: false,
    bento: (v) => (v ? { '#add-rule-btn': true } : {}),
    when: (v) => rulesOn(v) >= n - 1 && (n === 2 || !!v[`rule${n - 1}`]),
  };
}

const groups: Group[] = [
  {
    fields: [
      {
        kind: 'note',
        key: 'how',
        label:
          'Each rule labels a set of pages. Where rules overlap, the later one wins.',
        default: '',
      },
    ],
  },
  { title: 'Rule 1', fields: rule(1) },
  { title: 'Rule 2', fields: [addRule(2, 'Add a second rule'), ...rule(2)] },
  { title: 'Rule 3', fields: [addRule(3, 'Add a third rule'), ...rule(3)] },
  { title: 'Rule 4', fields: [addRule(4, 'Add a fourth rule'), ...rule(4)] },
  {
    fields: [
      {
        kind: 'note',
        key: 'examples',
        label:
          'Examples: 1-4 as i, ii, iii for front matter; 15-20 with prefix A- from 0.',
        default: '',
      },
      {
        kind: 'checkbox',
        key: 'removeExisting',
        label: 'Remove existing labels first',
        default: true,
        bento: '#remove-existing-labels',
      },
    ],
  },
];

/** Add page labels (src/pages/add-page-labels.html,
 *  logic/add-page-labels-page.ts). BentoPDF allows any number of rules; the
 *  format has no repeatable group, so this offers four (spec-notes-A.md). */
export default defineTool({
  id: 'add-page-labels',
  groups,
  action: {
    label: 'Add page labels',
    busy: 'Applying labels…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Added page labels',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
  // (each Add rule redraws the cards: pressed one at a time, before the
  // rules' values)
  sequence: ['rule2', 'rule3', 'rule4'],
});
