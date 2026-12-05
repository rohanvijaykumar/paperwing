import { desktop } from '../../desktop';
import { defineTool } from '../spec';

/** Validate signatures (src/pages/validate-signature-pdf.html,
 *  logic/validate-signature-pdf-page.ts): checks the signatures and
 *  document timestamps of the document's exact on-disk bytes. BentoPDF has
 *  no button: it checks on opening, and again when the certificate or the
 *  trust box changes. So the run starts on opening; the action presses the
 *  closed alert's OK (which does nothing), and `then` waits until the
 *  loader has closed and the results show. */
export default defineTool({
  id: 'validate-signature-pdf',
  runOnOpen: true,
  // (BentoPDF checks again as soon as either changes)
  rerunOn: ['certificate', 'systemTrust'],
  groups: [
    {
      fields: [
        {
          kind: 'files',
          key: 'certificate',
          label: 'Trusted certificate (optional)',
          hint: 'Signatures that lead to this certificate show as trusted.',
          default: [],
          accept: '.pem,.crt,.cer,.der',
          multiple: false,
          bento: '#cert-input',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'checkbox',
          key: 'systemTrust',
          label: 'Trust the root certificates on this computer',
          hint: 'Signatures whose certificates lead to a root certificate on this computer show as trusted. Any root certificate added to this computer counts, so turn this on only if you trust them all.',
          default: false,
          // Paperwing's own box (desktop only), remembered by the page
          fromPage: true,
          // (the box is the desktop app's: there's no such store on the web)
          when: () => !!desktop,
          bento: '#system-trust-check',
        },
      ],
    },
  ],
  action: {
    label: 'Check signatures',
    busy: 'Checking signatures…',
    bento: '#alert-ok',
    // The results, once the loader has closed (clicking them does nothing)
    then: '@body:has(#loader-modal.hidden) #results-section',
  },
  result: 'info',
  info: '#results-container',
  done: 'Checked the signatures',
  ignore: {
    '#file-input': "the open document's on-disk bytes, given by the shell",
  },
});
