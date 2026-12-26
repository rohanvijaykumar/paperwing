/** The email a signature request goes out with. It opens in the sender's own
 *  email app, where they can change it before sending */
import type { Person } from './request';

/** Where it's signed (src/sign/): an address email apps turn into a link */
export const SIGN_PAGE = 'https://paperwingapp.com/sign';

const first = (name: string) => name.trim().split(/\s+/)[0] ?? '';

export function requestEmail(
  docName: string,
  signer: Person,
  from: Person
): { to: string; subject: string; body: string } {
  const hi = first(signer.name);
  return {
    to: signer.email,
    subject: `Please sign: ${docName}`,
    body: [
      hi ? `Hi ${hi},` : 'Hi,',
      '',
      'Please sign the attached PDF:',
      '',
      '1. Save it to your device.',
      `2. Go to ${SIGN_PAGE} and open it there.`,
      '3. Fill it in, sign, and email it back to me from that page.',
      '',
      "There's nothing to install and no account to make. The PDF isn't uploaded.",
      '',
      'Thanks,',
      from.name,
      '',
    ].join('\n'),
  };
}
