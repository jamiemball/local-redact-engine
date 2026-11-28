// Safe unzip for Office files: limits on entries, total size and compression ratio, checked before inflating.
import { unzipSync, strFromU8 } from 'fflate';

export const LIMITS = { fileBytes: 100 * 1024 * 1024, entries: 5000, totalBytes: 400 * 1024 * 1024, ratio: 200 };
export class UserError extends Error {}

export function unzip(data: Uint8Array, want: (name: string) => boolean = () => true): Record<string, Uint8Array> {
  if (data[0] === 0xd0 && data[1] === 0xcf && data[2] === 0x11 && data[3] === 0xe0) throw new UserError('This file is password-protected (or saved in an old format). Remove the password, or save it as a normal .docx, .xlsx or .pptx, and try again.');
  if (data[0] !== 0x50 || data[1] !== 0x4b) throw new UserError('This file is damaged or is not the format its name says.');
  let entries = 0, total = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: f => {
        if (++entries > LIMITS.entries) throw new UserError('This file has too many parts to open safely.');
        total += f.originalSize;
        if (total > LIMITS.totalBytes || (f.size > 0 && f.originalSize / f.size > LIMITS.ratio && f.originalSize > 1024 * 1024)) throw new UserError('This file expands to an unsafe size (it may be a "zip bomb"), so it was not opened.');
        return want(f.name);
      },
    });
  } catch (e) { if (e instanceof UserError) throw e; throw new UserError('This file is damaged and could not be opened.'); }
  let actual = 0; for (const k in files) actual += files[k].length;
  if (actual > LIMITS.totalBytes) throw new UserError('This file expands to an unsafe size, so it was not opened.');
  return files;
}
export const text = (files: Record<string, Uint8Array>, name: string) => (files[name] ? strFromU8(files[name]) : undefined);
