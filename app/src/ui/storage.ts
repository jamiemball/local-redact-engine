// Browser storage: preferences, lists (only if asked) and theme, and the originals kept for Pseudonymise.
// Documents are never stored. Every call survives blocked storage (private windows, policies).
import { Vault } from '../core/vault.ts';

export const PREFS = 'local-redact-engine:prefs', LISTS = 'local-redact-engine:lists';
export const load = <T,>(k: string, d: T): T => { try { return { ...d, ...JSON.parse(localStorage.getItem(k) || '{}') }; } catch { return d; } };
export const store = (k: string, v: unknown) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage blocked: this visit only */ } };

// The kept originals are encrypted with a random key stored beside them: names are not in plain text on disk, but
// anyone who can use this browser profile can restore them. A key file restores elsewhere.
const KEPT = 'local-redact-engine:kept', KEPT_KEY = 'local-redact-engine:kept-key';
const hex = (u: Uint8Array) => Array.from(u, b => b.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => Uint8Array.from(s.match(/../g) || [], x => parseInt(x, 16));
const aesKey = (k: string) => crypto.subtle.importKey('raw', unhex(k), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function readKept(): Promise<{ vault: Vault; since: string } | undefined> {
  try {
    const s = JSON.parse(localStorage.getItem(KEPT) || 'null'), k = localStorage.getItem(KEPT_KEY);
    if (!s?.iv || !k) return;
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unhex(s.iv) }, await aesKey(k), unhex(s.data));
    return { vault: Vault.from(JSON.parse(new TextDecoder().decode(plain))), since: s.since || '' };
  } catch { return; }   // unreadable, from an earlier build, or storage blocked: start afresh
}
/** Throws if the browser won't store it. */
export async function writeKept(v: Vault, since: string) {
  let k = localStorage.getItem(KEPT_KEY);
  if (!k) { k = hex(crypto.getRandomValues(new Uint8Array(32))); localStorage.setItem(KEPT_KEY, k); }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(k), new TextEncoder().encode(JSON.stringify(v.toJSON())));
  localStorage.setItem(KEPT, JSON.stringify({ since, iv: hex(iv), data: hex(new Uint8Array(data)) }));
}
export function clearKept() { try { localStorage.removeItem(KEPT); localStorage.removeItem(KEPT_KEY); } catch { /* nothing stored */ } }
