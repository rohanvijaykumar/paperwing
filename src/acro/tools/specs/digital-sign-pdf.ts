import { defineTool } from '../spec';

const visible = (v: Record<string, unknown>) => v.visible === true;
const withText = (v: Record<string, unknown>) =>
  v.visible === true && v.addText === true;

/** Use a certificate: BentoPDF's page (src/pages/digital-sign-pdf.html,
 *  logic/digital-sign-pdf-page.ts), the web edition's path. The desktop app
 *  signs with its own native flow (src/acro/certs/) and never loads this
 *  page. Placing the box on the page is built separately
 *  (spec-notes-A.md); until then the page's own numbers place it. */
export default defineTool({
  id: 'digital-sign-pdf',
  groups: [
    {
      title: 'Digital ID',
      fields: [
        {
          kind: 'files',
          key: 'cert',
          label: 'ID file',
          hint: 'A .pfx, .p12 or .pem file.',
          default: [],
          accept: '.pfx,.p12,.pem',
          multiple: false,
          min: 1,
          bento: '#cert-input',
        },
        {
          kind: 'password',
          key: 'password',
          label: 'Password',
          hint: "The ID file's password. A .pem file needs one only if its key is encrypted.",
          default: '',
          bento: '#cert-password',
        },
        {
          kind: 'note',
          key: 'online',
          label:
            'Signing may need an internet connection, to check the certificate.',
          default: '',
        },
      ],
    },
    {
      title: 'Details',
      fields: [
        {
          kind: 'text',
          key: 'reason',
          label: 'Reason',
          default: '',
          placeholder: 'Optional',
          bento: '#sign-reason',
        },
        {
          kind: 'text',
          key: 'location',
          label: 'Location',
          default: '',
          placeholder: 'Optional',
          bento: '#sign-location',
        },
        {
          kind: 'text',
          key: 'contact',
          label: 'Contact info',
          default: '',
          placeholder: 'Optional',
          bento: '#sign-contact',
        },
      ],
    },
    {
      title: 'Appearance',
      fields: [
        {
          kind: 'checkbox',
          key: 'visible',
          label: 'Visible signature',
          hint: 'Draws a box on the page. Off: the signature is invisible.',
          default: false,
          bento: '#enable-visible-sig',
        },
        {
          kind: 'files',
          key: 'image',
          label: 'Image',
          hint: 'Optional. PNG, JPEG or WebP.',
          default: [],
          accept: 'image/png,image/jpeg,image/webp',
          multiple: false,
          min: 0,
          bento: '#sig-image-input',
          when: visible,
        },
        {
          kind: 'select',
          key: 'page',
          label: 'Page',
          default: '0',
          options: [
            { value: '0', label: 'First page' },
            { value: 'last', label: 'Last page' },
            { value: 'all', label: 'All pages' },
            { value: 'custom', label: 'Page number' },
          ],
          bento: '#sig-page',
          when: visible,
        },
        {
          kind: 'number',
          key: 'pageNumber',
          label: 'Page number',
          default: 1,
          min: 1,
          step: 1,
          bento: '#sig-custom-page',
          when: (v) => visible(v) && v.page === 'custom',
        },
        {
          kind: 'number',
          key: 'x',
          label: 'From the left',
          default: 25,
          min: 0,
          unit: 'pt',
          bento: '#sig-x',
          when: visible,
        },
        {
          kind: 'number',
          key: 'y',
          label: 'From the top',
          default: 700,
          min: 0,
          unit: 'pt',
          bento: '#sig-y',
          when: visible,
        },
        {
          kind: 'number',
          key: 'width',
          label: 'Width',
          default: 150,
          min: 20,
          unit: 'pt',
          bento: '#sig-width',
          when: visible,
        },
        {
          kind: 'number',
          key: 'height',
          label: 'Height',
          default: 70,
          min: 20,
          unit: 'pt',
          bento: '#sig-height',
          when: visible,
        },
        {
          kind: 'checkbox',
          key: 'addText',
          label: 'Add text',
          default: false,
          bento: '#enable-sig-text',
          when: visible,
        },
        {
          kind: 'text',
          key: 'text',
          label: 'Text',
          hint: 'Empty, with no image: "Digitally signed by" the name, and the date.',
          default: '',
          bento: '#sig-text',
          when: withText,
        },
        {
          kind: 'color',
          key: 'textColor',
          label: 'Text colour',
          default: '#000000',
          bento: '#sig-text-color',
          when: withText,
        },
        {
          kind: 'number',
          key: 'textSize',
          label: 'Text size',
          default: 12,
          min: 6,
          max: 72,
          step: 1,
          unit: 'pt',
          bento: '#sig-text-size',
          when: withText,
        },
      ],
    },
  ],
  action: {
    label: 'Sign',
    busy: 'Signing…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Signed',
  ignore: {
    '#file-input': "the open document's exact bytes, given by the shell",
    '#alert-ok': "the page's alert, answered by the engine",
    '#remove-sig-image': "removes the image: the Image field's own remove",
  },
  // (the ID file is read first, and showing its password box clears it;
  // the password then unlocks it, which shows the other options)
  sequence: ['cert', 'password'],
});
