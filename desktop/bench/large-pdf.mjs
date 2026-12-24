/**
 * A PDF as large as a test wants, made quickly: a page a megabyte, each with
 * a picture padded with comments a reader skips.
 */
import { closeSync, openSync, writeSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

/** A gray JPEG, 8 x 8, made `size` bytes long with comments a reader skips */
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAAIAAgBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/APn+v//Z',
  'base64'
);
function jpeg(size) {
  const parts = [JPEG.subarray(0, 2)];
  for (let left = size - JPEG.length; left > 4; ) {
    const n = Math.min(65000, left - 4);
    const head = Buffer.from([0xff, 0xfe, 0, 0]);
    head.writeUInt16BE(n + 2, 2);
    // (no 0xff in it: nothing that looks like a marker)
    parts.push(
      head,
      randomBytes(n).map((b) => b & 0x7f)
    );
    left -= n + 4;
  }
  return Buffer.concat([...parts, JPEG.subarray(2)]);
}
/** `mb` pages, about as many megabytes; `mark` is its title */
export function makeLargePdf(path, mb, mark = 'Large') {
  const fd = openSync(path, 'w');
  let at = 0;
  const offsets = [];
  const write = (b) => {
    const bytes = typeof b === 'string' ? Buffer.from(b, 'latin1') : b;
    writeSync(fd, bytes);
    at += bytes.length;
  };
  const object = (n, dict, stream) => {
    offsets[n] = at;
    write(`${n} 0 obj\n${dict}\n`);
    if (stream) {
      write('stream\n');
      write(stream);
      write('\nendstream\n');
    }
    write('endobj\n');
  };
  write('%PDF-1.7\n');
  const kids = [];
  for (let k = 0; k < mb; k++) {
    const n = 3 + k * 3;
    const picture = jpeg(2 ** 20);
    object(
      n,
      `<< /Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /DCTDecode /Length ${picture.length} >>`,
      picture
    );
    const draw = Buffer.from('q 595 0 0 842 0 0 cm /Im0 Do Q');
    object(n + 1, `<< /Length ${draw.length} >>`, draw);
    object(
      n + 2,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${n} 0 R >> >> /Contents ${n + 1} 0 R >>`
    );
    kids.push(`${n + 2} 0 R`);
  }
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${mb} /Kids [${kids.join(' ')}] >>`);
  const xref = at;
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`);
  for (let n = 1; n < offsets.length; n++)
    write(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  write(
    `trailer\n<< /Size ${offsets.length} /Root 1 0 R /Info << /Title (${mark}) >> >>\nstartxref\n${xref}\n%%EOF\n`
  );
  closeSync(fd);
}
