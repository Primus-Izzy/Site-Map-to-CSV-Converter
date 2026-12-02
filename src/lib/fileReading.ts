/*
 * Reading an uploaded sitemap in the browser.
 *
 * Large sites publish sitemaps gzipped (sitemap.xml.gz). Those are inflated
 * here with the browser's DecompressionStream, so the file still never leaves
 * the machine. Inflation is capped: a small compressed file can expand to
 * gigabytes, and the sitemaps.org protocol limits an uncompressed sitemap to
 * 50MB anyway.
 */

export const MAX_INFLATED_BYTES = 50 * 1024 * 1024;

export class FileReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FileReadError';
  }
}

export function isGzipBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
}

/** Decodes text the way FileReader.readAsText does: UTF-8 unless a UTF-16 BOM says otherwise. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  // TextDecoder drops a UTF-8 byte order mark by default.
  return new TextDecoder('utf-8').decode(bytes);
}

async function inflate(bytes: Uint8Array, maxBytes: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new FileReadError('This browser cannot unzip .gz files. Unzip it and upload the .xml file.');
  }

  const reader = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new FileReadError(
          `The file inflates to more than ${Math.round(maxBytes / 1024 / 1024)}MB, the protocol limit for one sitemap.`
        );
      }
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof FileReadError) throw error;
    throw new FileReadError('The .gz file is corrupt or incomplete.');
  }

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/** Reads an uploaded file as text, inflating it first when it is gzip. */
export async function readSitemapFile(file: Blob, maxInflatedBytes = MAX_INFLATED_BYTES): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  return decodeText(isGzipBytes(bytes) ? await inflate(bytes, maxInflatedBytes) : bytes);
}

/** File types the upload controls accept. */
export const SITEMAP_FILE_ACCEPT =
  '.xml,.txt,.gz,application/xml,text/xml,text/plain,application/gzip,application/x-gzip';

export const SITEMAP_FILE_PATTERN = /\.(xml|txt|gz)$/i;
