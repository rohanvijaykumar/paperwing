/**
 * One ZIP of a run's files, written as they come: each file's header and
 * bytes go out at once (to a file on disk through the desktop bridge, or
 * into a Blob made of parts in a browser), so a run of 50 large files never
 * holds them all. Stored, not compressed: what goes in is mostly PDFs and
 * images, which are compressed already.
 */

/** Where the ZIP's bytes go, in order */
export type ZipSink = (chunk: Uint8Array) => Promise<void>;

/** Most a ZIP without its 64-bit extension holds (4 GB, 65,535 files) */
const MAX_BYTES = 0xffffffff;
const MAX_FILES = 0xffff;

let table: Uint32Array | null = null;

/** CRC-32 of the bytes (the ZIP's checksum) */
export function crc32(bytes: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** MS-DOS date and time, as ZIP stores them */
function dosTime(d: Date): { time: number; date: number } {
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

export class ZipTooBig extends Error {
  override name = 'ZipTooBig';
}

export class ZipWriter {
  private offset = 0;
  private entries: Uint8Array[] = [];
  private count = 0;
  private when = dosTime(new Date());

  constructor(private sink: ZipSink) {}

  /** Adds a file: its header, then its bytes */
  async add(name: string, bytes: Uint8Array): Promise<void> {
    const utf8 = new TextEncoder().encode(name);
    if (
      this.count + 1 > MAX_FILES ||
      this.offset + 30 + utf8.length + bytes.length + 46 * (this.count + 1) > MAX_BYTES
    )
      throw new ZipTooBig(
        'There’s too much for one ZIP file (4 GB at most). Save the files without a ZIP, or run the action on fewer files.'
      );
    const crc = crc32(bytes);
    const local = new Uint8Array(30 + utf8.length);
    const v = new DataView(local.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true); // version needed
    v.setUint16(6, 0x0800, true); // names in UTF-8
    v.setUint16(8, 0, true); // stored
    v.setUint16(10, this.when.time, true);
    v.setUint16(12, this.when.date, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, bytes.length, true);
    v.setUint32(22, bytes.length, true);
    v.setUint16(26, utf8.length, true);
    local.set(utf8, 30);
    const central = new Uint8Array(46 + utf8.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(10, 0, true);
    c.setUint16(12, this.when.time, true);
    c.setUint16(14, this.when.date, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, bytes.length, true);
    c.setUint32(24, bytes.length, true);
    c.setUint16(28, utf8.length, true);
    c.setUint32(42, this.offset, true);
    central.set(utf8, 46);
    await this.sink(local);
    await this.sink(bytes);
    this.entries.push(central);
    this.offset += local.length + bytes.length;
    this.count++;
  }

  get files(): number {
    return this.count;
  }

  /** Writes the list of files at the end */
  async finish(): Promise<void> {
    let size = 0;
    for (const e of this.entries) {
      await this.sink(e);
      size += e.length;
    }
    const end = new Uint8Array(22);
    const v = new DataView(end.buffer);
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, this.count, true);
    v.setUint16(10, this.count, true);
    v.setUint32(12, size, true);
    v.setUint32(16, this.offset, true);
    await this.sink(end);
    this.entries = [];
  }
}
