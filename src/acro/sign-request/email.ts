/** The email a signature request goes out with. It opens in the sender's own
 *  email app, where they can change it before sending */
import type { Person } from './request';

/** Where it's signed (src/sign/): an address email apps turn into a link */
export const SIGN_PAGE = 'https://paperwingapp.com/sign';

const first = (name: string) => name.trim().split(/\s+/)[0] ?? '';

/** Links to email can't be much longer than this in Windows */
const MAX_ENCODED = 1500;

export interface EmailExtras {
  message?: string;
  /** "2027-01-15" */
  due?: string;
  /** Someone signs after them */
  passedOn?: boolean;
}

export function requestEmail(
  docName: string,
  signer: Person,
  from: Person,
  { message = '', due, passedOn }: EmailExtras = {}
): { to: string; subject: string; body: string } {
  const hi = first(signer.name);
  const by = due
    ? ` by ${new Date(`${due}T00:00`).toLocaleDateString('en-US', { dateStyle: 'long' })}`
    : '';
  // (the page they sign on shows all of it)
  const note =
    encodeURIComponent(message).length > MAX_ENCODED
      ? 'There’s a message from me on the page you sign on.'
      : message;
  return {
    to: signer.email,
    subject: `Please sign: ${docName}`,
    body: [
      hi ? `Hi ${hi},` : 'Hi,',
      '',
      ...(note ? [note, ''] : []),
      `Please sign the attached PDF${by}:`,
      '',
      '1. Save it to your device.',
      `2. Go to ${SIGN_PAGE} and open it there.`,
      passedOn
        ? '3. Fill it in, sign, and email it to the next person from that page.'
        : '3. Fill it in, sign, and email it back to me from that page.',
      '',
      "There's nothing to install and no account to make. The PDF isn't uploaded.",
      '',
      'Thanks,',
      from.name,
      '',
    ].join('\n'),
  };
}
