// ZIP store format, UTF-8 names, CRC32 integrity checks. No third-party ZIP runtime.
const encoder = new TextEncoder();
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const b of data) crc = (crcTable[(crc ^ b) & 255] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function header(size: number) {
  const bytes = new Uint8Array(size);
  return { bytes, v: new DataView(bytes.buffer) };
}
export class ZipArchive {
  private offset = 0;
  private central: Uint8Array[] = [];
  private chunks: BlobPart[] = [];
  constructor(
    private sink?: {
      write: (data: Uint8Array) => Promise<void>;
      close: () => Promise<void>;
      abort: () => Promise<void>;
    },
  ) {}
  private async write(data: Uint8Array) {
    if (this.offset + data.length > 0xffffffff) throw new Error("ZIP exceeds 4 GB.");
    if (this.sink) await this.sink.write(data);
    else {
      if (this.offset + data.length > 500 * 1024 * 1024)
        throw new Error(
          "Backup exceeds this browser’s 500 MB download limit. Use Chrome or Edge with Save File support.",
        );
      this.chunks.push(data as Uint8Array<ArrayBuffer>);
    }
    this.offset += data.length;
  }
  async add(name: string, data: Uint8Array) {
    if (this.central.length >= 65535) throw new Error("Too many files for this ZIP.");
    if (name.startsWith("/") || name.split("/").includes(".."))
      throw new Error("Unsafe archive path.");
    const n = encoder.encode(name);
    const start = this.offset;
    const crc = crc32(data);
    const h = header(30);
    h.v.setUint32(0, 0x04034b50, true);
    h.v.setUint16(4, 20, true);
    h.v.setUint16(6, 0x800, true);
    h.v.setUint16(12, 33, true);
    h.v.setUint32(14, crc, true);
    h.v.setUint32(18, data.length, true);
    h.v.setUint32(22, data.length, true);
    h.v.setUint16(26, n.length, true);
    await this.write(h.bytes);
    await this.write(n);
    await this.write(data);
    const c = header(46 + n.length);
    c.v.setUint32(0, 0x02014b50, true);
    c.v.setUint16(4, 20, true);
    c.v.setUint16(6, 20, true);
    c.v.setUint16(8, 0x800, true);
    c.v.setUint16(14, 33, true);
    c.v.setUint32(16, crc, true);
    c.v.setUint32(20, data.length, true);
    c.v.setUint32(24, data.length, true);
    c.v.setUint16(28, n.length, true);
    c.v.setUint32(42, start, true);
    c.bytes.set(n, 46);
    this.central.push(c.bytes);
  }
  async finish() {
    const start = this.offset;
    for (const c of this.central) await this.write(c);
    const size = this.offset - start;
    const end = header(22);
    end.v.setUint32(0, 0x06054b50, true);
    end.v.setUint16(8, this.central.length, true);
    end.v.setUint16(10, this.central.length, true);
    end.v.setUint32(12, size, true);
    end.v.setUint32(16, start, true);
    await this.write(end.bytes);
    if (this.sink) {
      await this.sink.close();
      return null;
    }
    return new Blob(this.chunks, { type: "application/zip" });
  }
  async abort() {
    this.chunks = [];
    if (this.sink) await this.sink.abort();
  }
}
export const encodeText = (text: string) => encoder.encode(text);
