import {
  CUSTOM_TSA,
  customUrl,
  explainCustomFailure,
  forgetPassword,
  useCustomServer,
} from '../../certs/custom-tsa';
import { defineTool, type Values } from '../spec';

const isCustom = (v: Values) => v.server === CUSTOM_TSA;
const hasLogin = (v: Values) =>
  isCustom(v) && String(v.username ?? '').trim() !== '';

/** Add a timestamp (src/pages/timestamp-pdf.html,
 *  logic/timestamp-pdf-page.ts, timestampPdf in logic/digital-sign-pdf.ts):
 *  an RFC 3161 document timestamp from the chosen server, appended to the
 *  document's exact on-disk bytes. The server list is
 *  config/timestamp-tsa.ts; each option's value is the server's address.
 *  "Custom server…" gives the page only its address (#tsa-custom-url, a
 *  Paperwing patch); its login goes to the app first (certs/custom-tsa.ts). */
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
            { value: CUSTOM_TSA, label: 'Custom server…' },
          ],
          // A custom server: its address in the page's own box instead
          bento: (v, all) =>
            v === CUSTOM_TSA
              ? { '#tsa-custom-url': customUrl(all.customUrl) }
              : { '#tsa-preset': v, '#tsa-custom-url': '' },
        },
        {
          kind: 'text',
          key: 'customUrl',
          label: 'Server address',
          placeholder: 'https://timestamp.example.com',
          hint: 'Your organisation’s timestamp server (RFC 3161).',
          default: '',
          required: true,
          when: isCustom,
        },
        {
          kind: 'text',
          key: 'username',
          label: 'Username',
          hint: 'Only if the server asks for a login.',
          default: '',
          when: isCustom,
        },
        {
          kind: 'password',
          key: 'password',
          label: 'Password',
          hint: 'Leave blank to use the one Paperwing remembered.',
          default: '',
          when: hasLogin,
        },
        {
          kind: 'checkbox',
          key: 'rememberPassword',
          label: 'Remember the password on this computer',
          hint: 'Kept encrypted by your system; never in the document.',
          default: false,
          when: hasLogin,
        },
        {
          kind: 'checkbox',
          key: 'allowHttp',
          label: 'Send the login over http:// (not encrypted)',
          hint: 'Anyone on the network could read it. Use the server’s https:// address if it has one.',
          default: false,
          when: (v) => hasLogin(v) && /^http:/i.test(customUrl(v.customUrl)),
        },
      ],
    },
  ],
  // Unticking Remember forgets the saved password now, not at the next run
  link: (changed, v) => {
    if (changed === 'rememberPassword' && !v.rememberPassword)
      forgetPassword(v.customUrl, v.username, !!v.allowHttp);
  },
  prepare: async (v) =>
    isCustom(v)
      ? useCustomServer({
          url: String(v.customUrl ?? ''),
          username: String(v.username ?? ''),
          password: String(v.password ?? ''),
          remember: !!v.rememberPassword,
          allowHttp: !!v.allowHttp,
        })
      : {},
  explain: async (v) =>
    isCustom(v) ? explainCustomFailure(v.customUrl, hasLogin(v)) : null,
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
