import { describe, it, expect } from 'vitest';
import zlib from 'node:zlib';
import { readSitemapFile, FileReadError } from '../fileReading';

const xml = '<urlset><url><loc>https://example.com/ü</loc></url></urlset>';

describe('readSitemapFile', () => {
  it('reads a plain file as UTF-8', async () => {
    expect(await readSitemapFile(new Blob([xml]))).toBe(xml);
  });

  it('drops a UTF-8 byte order mark, as FileReader did', async () => {
    expect(await readSitemapFile(new Blob(['﻿' + xml]))).toBe(xml);
  });

  it('inflates a gzipped sitemap.xml.gz', async () => {
    // Regression: uploads only accepted .xml and .txt, so a gzipped sitemap,
    // the format large sites publish, had to be unzipped by hand first.
    const gz = zlib.gzipSync(Buffer.from(xml));
    expect(await readSitemapFile(new Blob([new Uint8Array(gz)]))).toBe(xml);
  });

  it('refuses a gzip file that inflates past the ceiling', async () => {
    const bomb = zlib.gzipSync(Buffer.alloc(5 * 1024 * 1024, 0x20));
    await expect(readSitemapFile(new Blob([new Uint8Array(bomb)]), 1024 * 1024)).rejects.toThrow(
      /inflates to more than 1MB/
    );
  });

  it('reports a corrupt gzip file rather than garbage text', async () => {
    const gz = zlib.gzipSync(Buffer.from(xml));
    const truncated = new Uint8Array(gz.subarray(0, gz.length - 12));
    const error = await readSitemapFile(new Blob([truncated])).catch((e) => e);
    expect(error).toBeInstanceOf(FileReadError);
    expect(error.message).toMatch(/corrupt or incomplete/);
  });
});
