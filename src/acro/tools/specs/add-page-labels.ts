import { defineTool, type Values } from '../spec';

/** A rule card's control: the page's cards have no ids, so each is reached
 *  by its place in `#label-rules` (header, pages, style + prefix, start +
 *  continue) */
const card = (n: number, rest: string) =>
  `@#label-rules > div:nth-child(${n}) > div:nth-child(${rest}`;

const STYLES = [
  { value: 'DecimalArabic', label: '1, 2, 3' },
  { value: 'LowercaseRoman', label: 'i, ii, iii' },
  { value: 'UppercaseRoman', label: 'I, II, III' },
  { value: 'LowercaseLetters', label: 'a, b, c' },
  { value: 'UppercaseLetters', label: 'A, B, C' },
  { value: 'NoLabelPrefixOnly', label: 'Prefix only' },
];

/** A new rule, as the page's createLabelRule makes it */
const RULE: Values = {
  pages: '',
  style: 'DecimalArabic',
  prefix: '',
  start: 1,
  continue: false,
};

/** Add page labels (src/pages/add-page-labels.html,
 *  logic/add-page-labels-page.ts). Any number of rules, as BentoPDF: the
 *  page starts with one card, Add rule is pressed once for each more, then
 *  every card is filled in. */
export default defineTool({
  id: 'add-page-labels',
  groups: [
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
    {
      title: 'Rules',
      fields: [
        {
          kind: 'repeat',
          key: 'rules',
          label: 'Rules',
          item: 'Rule',
          add: 'Add rule',
          min: 1,
          default: [RULE],
          fields: [
            {
              kind: 'pages',
              key: 'pages',
              label: 'Pages',
              hint: 'Blank is every page. Also odd, even and end.',
              default: '',
            },
            {
              kind: 'select',
              key: 'style',
              label: 'Style',
              default: 'DecimalArabic',
              options: STYLES,
            },
            {
              kind: 'text',
              key: 'prefix',
              label: 'Prefix',
              default: '',
              placeholder: 'Optional, e.g. A-',
            },
            {
              kind: 'number',
              key: 'start',
              label: 'Start at',
              default: 1,
              min: 1,
              step: 1,
            },
            {
              kind: 'checkbox',
              key: 'continue',
              label: 'Continue numbering across separate ranges',
              default: false,
            },
          ],
          // Add rule for each card past the first (it redraws the cards),
          // then each card's values
          bento: (v) => {
            const rules = (v as Values[]) ?? [];
            const fill: Values = {};
            rules.forEach((r, i) => {
              const n = i + 1;
              fill[card(n, '2) > input')] = r.pages ?? '';
              fill[card(n, '3) select')] = r.style ?? 'DecimalArabic';
              fill[card(n, '3) input[type="text"]')] = r.prefix ?? '';
              fill[card(n, '4) input[type="number"]')] = r.start ?? 1;
              fill[card(n, '4) input[type="checkbox"]')] = !!r.continue;
            });
            return rules.length > 1
              ? [{ '#add-rule-btn': rules.length - 1 }, fill]
              : [fill];
          },
        },
      ],
    },
    {
      fields: [
        {
          kind: 'note',
          key: 'examples',
          label:
            'Examples: 1-4 as i, ii, iii for front matter; 15-20 as A-1, A-2… with prefix A-.',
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
  ],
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
  // (Add rule redraws the cards, so it's pressed before they're filled)
  sequence: ['rules'],
});
