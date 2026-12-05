import { defineTool } from '../spec';

/** Add a timestamp (src/pages/timestamp-pdf.html,
 *  logic/timestamp-pdf-page.ts, timestampPdf in logic/digital-sign-pdf.ts):
 *  an RFC 3161 document timestamp from the chosen server, appended to the
 *  document's exact on-disk bytes. The server list is
 *  config/timestamp-tsa.ts; each option's value is the server's address. */
export default defineTool({
  id: 'timestamp-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'note',
          key: 'network',
          label:
            'Needs an internet connection: Paperwing contacts the timestamp server you choose.',
          default: '',
        },
      ],
    },
    {
      title: 'Timestamp server',
      fields: [
        {
          kind: 'select',
          key: 'server',
          label: 'Server',
          default: 'http://timestamp.digicert.com',
          options: [
            { value: 'http://timestamp.digicert.com', label: 'DigiCert' },
            { value: 'http://timestamp.sectigo.com', label: 'Sectigo' },
            { value: 'http://ts.ssl.com', label: 'SSL.com' },
            { value: 'https://freetsa.org/tsr', label: 'FreeTSA' },
            { value: 'http://tsa.mesign.com', label: 'MeSign' },
          ],
          bento: '#tsa-preset',
        },
      ],
    },
  ],
  action: {
    label: 'Add timestamp',
    busy: 'Adding timestamp…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Added a timestamp. Save to keep it.',
  ignore: {
    '#file-input': "the open document's on-disk bytes, given by the shell",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
