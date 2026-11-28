// Detection v2: candidates from the model (people, contact details, IDs), rules, form fields and name
// lists; organisations, places and special-category data from evidence in the text; then public-knowledge checks,
// title absorption and propagation. Returns raw, possibly overlapping spans with placeholder categories; redact.ts
// applies the user's lists, overlaps and placeholders.
import WORDS from '../../../shared/rules/words.json' with { type: 'json' };
import { ruleSpans, type Span } from './rules.ts';
import { fieldSpans } from './fields.ts';
import { LABEL_CATEGORY, type ModelSpan } from '../models/cbx.ts';
import type { Lexicon } from './lexicon.ts';
import { TITLES } from './vault.ts';

/** The optional extras; everything else is always redacted. */
export type Extra = 'JOB_TITLE' | 'DATE' | 'MONEY';
export const EXTRA_CATEGORIES: Extra[] = ['JOB_TITLE', 'DATE', 'MONEY'];

const re = (k: keyof typeof WORDS, f = '') => new RegExp(WORDS[k] as string, f);
const TITLE = new RegExp(`(?:\\b(?:${TITLES})\\.?\\s+)$`), ROLE = re('ROLE', 'i'), FUNC = re('FUNC', 'i'), FREEMAIL = re('FREEMAIL', 'i');
const PUBLIC_BODY = new RegExp(`${WORDS.PUBLIC_BODY}|${WORDS.PUBLIC_BODY_UK}`, 'i'), PUBLIC = re('PUBLIC', 'i');
const ORG_DESIGNATOR = re('ORG_DESIGNATOR'), CALENDAR = new Set(WORDS.CALENDAR);
const TECH_ID = re('TECH_ID', 'i'), PUBLIC_DOMAINS = re('PUBLIC_DOMAINS', 'i'), PROFILE_URL = re('PROFILE_URL', 'i');
const ROLE_MAILBOX = re('ROLE_MAILBOX', 'i'), PRODUCTS = re('PRODUCTS'), SHARE_URL = re('SHARE_URL', 'i'), URL_PRIVATE_QUERY = re('URL_PRIVATE_QUERY', 'i');
const ORG_CONTEXT = re('ORG_CONTEXT', 'i'), LOCATIVE = re('LOCATIVE'), GENERIC_FIRST = re('GENERIC_ORG_FIRST');
// "Leeds office", "the Kendal branch": a town followed by a word for a site
const PLACE_NOUN = /^\s+(?:office|offices|branch|site|depot|campus|store|shop|clinic|surgery|hospital|warehouse|plant|factory|headquarters|HQ|studio|hub)\b/;
const ABBREV = re('ABBREV_INITIALS', 'i'), RELIGION = re('RELIGION', 'g'), ETHNICITY = re('ETHNICITY', 'g');
const PERSON_CONTEXT = re('PERSON_CONTEXT', 'i'), SPECIAL_CONTEXT = re('SPECIAL_CONTEXT', 'i');
// A capitalised word inside a name: "Pemberton", "O'Neill", "St", "Ó Súilleabháin", "Vaughan-Lloyd", "&", "and", "of"
const CW = String.raw`\p{Lu}(?:[\p{L}'’-]*\p{L}|\.(?=\s?\p{Lu}\.))?(?:(?<=\b(?:Ltd|Inc|Co|Corp|St|Bros|Plc|Ltd))\.)?`;
const W = String.raw`(?:${CW}|&|and|of|the|de|du|la|von|van|der)`;
const SEP = String.raw`(?:[ \t]+|[ \t]*\n[ \t]*(?=(?:${WORDS.ORG_TYPE}|${WORDS.ORG_LEGAL})\b))`;
const NAME_RUN = new RegExp(String.raw`(?<![\p{L}\p{N}])${CW}(?:${SEP}${W}){0,5}`, 'gu');
const LEGAL_END = new RegExp(String.raw`(?:^|[ \t,]+)${WORDS.ORG_LEGAL}$`);
const TYPE_END = new RegExp(String.raw`\s${WORDS.ORG_TYPE}$`);
const GENERIC_TYPE = /\s(?:Services|Data|Design|Training|Learning|Network|Centre|Technology|Technologies|Digital|Marketing|Communications|Finance|Advice|Care|Systems|Solutions|Software|Media|Energy|Water|Transport|Travel|Construction|Engineering|Logistics|Analytics|Group|Fund|Club|Society|Kitchen|Homes|Housing|Recruitment|Staffing|Partnership|Federation|Properties|Estates|Interiors|Practice|Agency|Insurance|Capital)$/;
const CUT = /^.*\s(?:of|OF|for|FOR|to|TO|at|AT|with|WITH|by|BY|from|FROM)\s+(?=\S)/s;
const tc = (v: string) => /\p{Ll}/u.test(v) ? v : v.replace(/\p{L}+/gu, w => w.length <= 3 && /^(?:LTD|PLC|LLP|LLC|INC|AG|SA|NV|BV|AB|UK|NHS|CIC|GMBH)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase());
export const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cap = (w: string) => /^\p{Lu}/u.test(w);
const TITLED = new RegExp(String.raw`\b(?:${TITLES})\.?(?:\s+and\s+(?:Mr|Mrs|Ms|Miss|Mx|Dr)\.?)?\s+((?:(?:\p{Lu}\.\s?)+|\p{Lu}[\p{L}'’-]+)(?:\s+(?:(?:\p{Lu}\.\s?)+|\p{Lu}[\p{L}'’-]+)){0,4})`, 'gu');   // "Mr and Mrs Robins"
export const TITLE_PREFIX = new RegExp(`^(?:${TITLES})\\.?\\s+`);

const hostOf = (v: string) => v.replace(/^[a-z+]+:\/+/i, '').replace(/^www\./i, '').split(/[/?#:]/)[0].toLowerCase();
/**
 * Web addresses are public by default. One is redacted when it identifies someone: a profile, a share,
 * meeting or payment link, a private query (?token=, ?email=), an email address inside it, or the website of a party
 * whose name or email domain appears in the document (`parties`: squashed names and domains).
 */
export function personalUrl(v: string, parties: Set<string> = new Set()) {
  if (PROFILE_URL.test(v) || SHARE_URL.test(v) || URL_PRIVATE_QUERY.test(v) || /@/.test(v)) return true;
  if (PUBLIC_DOMAINS.test(hostOf(v))) return false;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$|^[a-z0-9-]+$|\.(?:local|internal|corp|lan|intranet)$/.test(hostOf(v)) && !/^localhost$/.test(hostOf(v))) return true;   // internal hosts
  const labels = hostOf(v).split('.').map(l => l.replace(/-/g, ''));
  return labels.some(l => l.length >= 4 && [...parties].some(p => p === l || (p.length >= 6 && l.includes(p))));
}
/** Functional addresses of public bodies (report@phishing.gov.uk) are public; any other email identifies someone. */
const publicEmail = (v: string) => { const [local, host = ''] = v.toLowerCase().split('@'); return ROLE_MAILBOX.test(local) && /(?:^|\.)(?:gov\.uk|nhs\.uk|police\.uk|parliament\.uk|gov|europa\.eu|ico\.org\.uk)$/.test(host); };

export function detect(text: string, modelSpans: ModelSpan[], lex: Lexicon, extras: Set<Extra> = new Set()): Span[] {
  const { common, first, last, countries, towns } = lex;
  const isCommon = (w: string) => common.has(w.toLowerCase());
  const lineAt = (i: number) => { const a = text.lastIndexOf('\n', i - 1) + 1, b = text.indexOf('\n', i); return [a, b < 0 ? text.length : b] as const; };
  // Headings and labels: Markdown headings, short lines without sentence punctuation, table header rows
  const isHeading = (i: number) => {
    const [a, b] = lineAt(i), line = text.slice(a, b).trim();
    if (/^#{1,6}\s/.test(line)) return true;
    const next = text.slice(b + 1, text.indexOf('\n', b + 1) < 0 ? text.length : text.indexOf('\n', b + 1));
    if (/^\|/.test(line) && /^\s*\|[\s:|-]+\|\s*$/.test(next)) return true;
    return line.length <= 70 && !/[.?!,:;]$/.test(line) && !/[.?!]\s/.test(line) && !/\|/.test(line) && !/:\s/.test(line);
  };
  const out: Span[] = [];
  const push = (start: number, end: number, label: string, source: string, score = 1) => { if (end > start) out.push({ start, end, label, score, source }); };

  // 1. Rules, with the public-knowledge checks: technical identifiers are not references; public links stay readable
  for (const s of ruleSpans(text, lex)) {
    const v = text.slice(s.start, s.end);
    if ((s.label === 'DATE' || s.label === 'MONEY') && !extras.has(s.label)) continue;
    if (s.label === 'REFERENCE' && TECH_ID.test(v)) continue;
    if (s.label === 'EMAIL' && publicEmail(v)) continue;
    if (s.label === 'SECRET' && /^(?:passphrase|password|required|optional|protected|reused|changed|strength|manager|policy|reset)/i.test(v)) continue;
    if (s.label === 'SECRET' && (/^[-/]/.test(v) || /[./:]$/.test(text.slice(Math.max(0, s.start - 1), s.start)) || /^[A-Za-z][\w.-]*(?:\/[\w.-]+){2,}$/.test(v))) continue;   // paths and URL fragments
    if (s.label === 'HEALTH' && /^\p{Lu}/u.test(v) && /\p{Lu}[\p{L}'’-]*\s+$/u.test(text.slice(Math.max(0, s.start - 30), s.start))) continue;   // "Macmillan Cancer Support"
    if (s.label === 'PROJECT') { const m = text.slice(Math.max(0, s.start - 14), s.start).match(/\b(?:Project|Operation|Codename|Code name)\s+$/); if (m) s.start -= m[0].length; }
    out.push(s);
  }

  // 2. The model: people, contact details and identifiers
  for (const m of modelSpans) {
    const cat = LABEL_CATEGORY[m.label] ?? m.label, v = text.slice(m.start, m.end);
    if (cat === 'EMAIL' && publicEmail(v)) continue;
    if (cat === 'SECRET' && (/\s/.test(v.trim()) || /^https?:/i.test(v) || !/[\d\W_]/.test(v) || v.length < 6)) continue;
    if (cat === 'SECRET' && /^[0-9a-f]{7,64}$/i.test(v) && !/(?:key|token|secret|password|passphrase|credential)[^\n]{0,20}$/i.test(text.slice(Math.max(0, m.start - 40), m.start))) continue;
    if (cat === 'PERSON' && (text[m.start - 1] === ':' && text[m.end] === ':' || /[_]/.test(v) && m.label === 'PERSON')) continue;
    // lower-case words and code-like tokens are people only with a username cue ("username: jdoe", "@jdoe")
    if (cat === 'PERSON' && (/^[\p{Ll}\d]/u.test(v.trim()) || /[%\]\[()/]|\.\w/.test(v)) && !/(?:user ?name|user|login|handle|account|signed in as|logged in as|alias|nick(?:name)?)\W{0,4}$|@$/i.test(text.slice(Math.max(0, m.start - 30), m.start))) continue;
    if (cat === 'PERSON' && (PRODUCTS.test(v.trim()) || !/\p{L}{2}/u.test(v) || (/^\p{Ll}+$/u.test(v.trim()) && isCommon(v.trim())))) continue;
    if (cat === 'PERSON' && /^(?:Red|Amber|Green|RAG)$/.test(v.trim()) && /(?:\|\s*$|status|rag|rating)/i.test(text.slice(Math.max(0, m.start - 40), m.start))) continue;   // RAG ratings
    if (cat === 'REFERENCE' && TECH_ID.test(v)) continue;
    push(m.start, m.end, cat, 'model', m.score);
  }

  // 3. Form fields and table columns
  for (const s of fieldSpans(text)) if (!((s.label === 'DATE' || s.label === 'MONEY' || s.label === 'JOB_TITLE') && !extras.has(s.label))) out.push(s);

  // 4. Name lists: a capitalised known first name that is not an ordinary or calendar word, plus an optional surname
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@._-])(\p{Lu}[\p{Ll}'’-]+)(?:\s+(\p{Lu}[\p{L}'’-]+))?(?![\p{L}\p{N}@])/gu)) {
    const f = m[1], l = m[2];
    if (!first.has(f.toLowerCase()) || isCommon(f) || CALENDAR.has(f.toLowerCase()) || countries.has(f.toLowerCase()) || PRODUCTS.test(f) || PRODUCTS.test(m[0])) continue;
    const lOk = l && !CALENDAR.has(l.toLowerCase()) && (!isCommon(l) || last.has(l.toLowerCase()));
    // a town used as a place ("at our Leeds office", "in Chester") is left to the places step
    if (!lOk && towns.has(f.toLowerCase()) && (LOCATIVE.test(text.slice(Math.max(0, m.index! - 24), m.index!)) || PLACE_NOUN.test(text.slice(m.index! + f.length, m.index! + f.length + 24)))) continue;
    push(m.index!, m.index! + (lOk ? m[0].length : f.length), 'PERSON', 'lexicon', 0.9);
  }

  // 5. Titles and initials: "Mr St John Edward Mitchard", "Ms S.D. Burden", "Mr and Mrs Robins", "J.H."
  for (const m of text.matchAll(TITLED)) {
    let v = m[1].trimEnd(); const words = v.split(/\s+/);
    while (words.length > 1 && (isCommon(words[words.length - 1]) && !last.has(words[words.length - 1].toLowerCase()))) words.pop();
    v = words.join(' '); if (!v || (words.length === 1 && isCommon(v) && !last.has(v.toLowerCase()))) continue;
    const s = /\sand\s/.test(m[0].slice(0, m[0].indexOf(m[1]))) ? m.index! : m.index! + m[0].indexOf(m[1]);
    push(s, m.index! + m[0].indexOf(m[1]) + v.length, 'PERSON', 'title', 0.9);
  }
  for (const m of text.matchAll(/\b(?:Carer|Agent|Advisor|Adviser|Cllr|Councillor|Nurse|Officer|PC|DC|DS|DI|Coach|Pastor|Rabbi|Imam|Reverend|Rev|Father|Sister|Brother|Uncle|Auntie|Aunt|Nan|Grandma|Grandad|Grandpa)\.?\s+(\p{Lu}[\p{Ll}'’-]+)(?:\s+(\p{Lu}[\p{Ll}'’-]+))?/gu)) {
    const f = m[1]; if (!first.has(f.toLowerCase()) || CALENDAR.has(f.toLowerCase()) || PRODUCTS.test(f)) continue;
    const l = m[2] && last.has(m[2].toLowerCase()) ? ' ' + m[2] : '', s = m.index! + m[0].indexOf(f); push(s, s + f.length + l.length, 'PERSON', 'title', 0.85);
  }
  for (const m of text.matchAll(/^[ \t>*-]*(?:\p{Lu}+|\p{Lu}\p{Ll}+)\s*\((\p{Lu}[\p{Ll}'’-]+)\)\s*:/gmu)) {
    if (!first.has(m[1].toLowerCase())) continue; const s = m.index! + m[0].indexOf(m[1]); push(s, s + m[1].length, 'PERSON', 'title', 0.85);
  }
  for (const m of text.matchAll(/(?<![\p{L}\p{N}.])((?:\p{Lu}\.\s?){2,3})(?=[\s,;)]|$)/gu)) {
    const v = m[1].trim(); if (ABBREV.test(v) || ABBREV.test(v.replace(/\s/g, ''))) continue;
    if (isHeading(m.index!) && !/initials|applicant|claimant|pupil|child|patient|ATTACHED/i.test(text.slice(Math.max(0, m.index! - 60), m.index!))) continue;
    push(m.index!, m.index! + v.length, 'PERSON', 'initials', 0.8);
  }

  // 6. Organisations, from evidence: a legal suffix, an organisation type with a distinctive name, a
  //    matching email or web domain, a form field (in fieldSpans), or a context phrase ("on behalf of", "between")
  const domains = new Set<string>();
  for (const m of text.matchAll(/@(?:[a-z0-9-]+\.)*?([a-z0-9-]{3,40})\.(?:co\.uk|org\.uk|com|org|net|io|uk|ltd\.uk|plc\.uk|ac\.uk|sch\.uk|nhs\.uk|eu|ie|de|fr)\b/gi)) {
    const d = m[1].toLowerCase(); if (!FREEMAIL.test(d) && !PUBLIC_DOMAINS.test(`${d}.com`) && !PUBLIC_DOMAINS.test(`${d}.org`)) domains.add(d.replace(/-/g, ''));
  }
  const squash = (v: string) => v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
  const runs: { start: number; end: number; v: string }[] = [];
  for (const m of text.matchAll(NAME_RUN)) {
    const v = m[0].replace(/\s+(?:&|and|of|the|de|du|la|von|van|der)$/i, '').replace(/[’']$/, '');
    if (text[m.index! - 1] === '#' || !v) continue;
    runs.push({ start: m.index!, end: m.index! + v.length, v });
  }
  const orgOk = (v: string) => !PUBLIC_BODY.test(v) && !countries.has(v.toLowerCase()) && !PRODUCTS.test(v) && !CALENDAR.has(v.toLowerCase());
  for (const r0 of runs) {
    // "BOARD OF DIRECTORS OF HARTWELL & PRYCE PLC" -> "HARTWELL & PRYCE PLC"; ALL CAPS is checked in title case
    const c = r0.v.match(CUT), r = c ? { start: r0.start + c[0].length, end: r0.end, v: r0.v.slice(c[0].length) } : r0;
    const t = tc(r.v), toks = t.split(/\s+/), heading = isHeading(r.start);
    // a) legal suffix: "Vantage Lane Ltd", "Corrigan Albers Ltd", "Marchetti Foods Ltd"
    if (LEGAL_END.test(t) && toks.length >= 2 && orgOk(t)) { push(r.start, r.end, 'ORGANISATION', 'org-legal', 0.95); continue; }
    // b) a matching email or web domain: "Blue Door Housing" <-> bluedoorhousing.co.uk
    const sq = squash(r.v.replace(/^The\s+/, ''));
    if (sq.length >= 5 && [...domains].some(d => d === sq || (d.length >= 6 && (sq.startsWith(d) || d.startsWith(sq)) && Math.min(d.length, sq.length) / Math.max(d.length, sq.length) > 0.6)) && orgOk(r.v)) {
      push(r.start, r.end, 'ORGANISATION', 'org-domain', 0.95); continue;
    }
    // c) an organisation type with a distinctive name, in running text: "Second Chance Recycling", "Abbotsfield Veterinary Group"
    if (TYPE_END.test(t) && toks.length >= 2 && orgOk(t)) {
      const head = toks.slice(0, -1).filter(w => !FUNC.test(w));
      const distinctive = head.some(w => !isCommon(w) && !GENERIC_FIRST.test(w)) || (head.length >= 2 && !GENERIC_FIRST.test(head[0]));
      if (distinctive && (!heading || head.some(w => !isCommon(w)) || !GENERIC_TYPE.test(t))) { push(r.start, r.end, 'ORGANISATION', 'org-type', 0.85); continue; }
    }
    // d) context: "on behalf of X", "between X and Y", "works at X", "Proposal for X"
    const before = text.slice(Math.max(0, r.start - 60), r.start), after = text.slice(r.end, r.end + 30);
    const party = /^\s*\((?:the\s+)?["“']?\p{Lu}/u.test(after) && /\b(?:between|and)\s+$/.test(before);
    if (ORG_CONTEXT.test(before) || party || (/\band\s+$/.test(before) && /\bbetween\b/.test(text.slice(Math.max(0, r.start - 160), r.start)))) {
      const words = toks.filter(w => !FUNC.test(w));
      const single = words.length === 1, personLike = words.length <= 3 && first.has(words[0].toLowerCase()) && words.slice(1).every(w => last.has(w.toLowerCase()));
      if (orgOk(t) && !TITLE_PREFIX.test(r.v + ' ') && !(single && (isCommon(words[0]) || first.has(words[0].toLowerCase()) || towns.has(words[0].toLowerCase()))) &&
          !personLike && !ROLE.test(r.v) && !/^(?:I|We|You|They|He|She|It|The|A|An|This|That|Our|Your|My|Their|His|Her)$/.test(toks[0])) {
        push(r.start, r.end, 'ORGANISATION', 'org-context', 0.75);
      }
    }
  }

  // 7. Places: towns and cities from the gazetteer after a locative word ("in Swansea", "train to Kendal"), or in a
  //    town or city column (fieldSpans). Countries stay readable.
  for (const r of runs) {
    const before = text.slice(Math.max(0, r.start - 24), r.start), locative = LOCATIVE.test(before);
    const toks = r.v.split(/[ \t]+/);
    for (let n = Math.min(4, toks.length); n >= 1; n--) {
      const v = toks.slice(0, n).join(' '), lv = v.toLowerCase(), noun = PLACE_NOUN.test(text.slice(r.start + v.length, r.start + v.length + 24));
      // after "the"/"our" a town must stand alone or name a site: "the Leeds office", not "the Ankara State Security Court"
      if (!noun && n < toks.length && /\b(?:our|the|their|your|his|her|my|its)\s+$/i.test(before)) continue;
      if (!(locative || noun) || !towns.has(lv) || countries.has(lv) || PUBLIC_BODY.test(v) || CALENDAR.has(lv)) continue;
      if (n === 1 && (isCommon(v) || (first.has(lv) && !noun && !/\b(?:in|to|from|near)\s+(?:(?:our|the|their|your|his|her|my|its)\s+)?$/.test(before)))) continue;
      push(r.start, r.start + v.length, 'LOCATION', 'place', 0.8); break;
    }
  }

  // 8. Religion and ethnicity said about someone ("is Buddhist", "their Muslim faith"); health, trade unions and the rest
  //    come from the rules (health-condition, special-category-phrase, trade-union-*)
  for (const [rx, cat] of [[RELIGION, 'RELIGION'], [ETHNICITY, 'ETHNICITY']] as const) for (const m of text.matchAll(rx)) {
    const before = text.slice(Math.max(0, m.index! - 60), m.index!), [a, b] = lineAt(m.index!), sentence = text.slice(a, b);
    if (SPECIAL_CONTEXT.test(before) && (PERSON_CONTEXT.test(sentence) || out.some(s => s.label === 'PERSON' && s.start >= a && s.end <= b))) push(m.index!, m.index! + m[0].length, cat, 'special', 0.8);
  }

  // 9. Job titles, when asked for: a role word after a name or in a signature
  if (extras.has('JOB_TITLE')) for (const m of text.matchAll(/(?:^|[,(|]\s*|\bas (?:a |an |the )?)((?:(?:Senior|Junior|Lead|Chief|Head of|Deputy|Assistant|Principal|Interim|Acting)\s+)?(?:\p{Lu}[\p{L}-]+\s+){0,3}(?:Manager|Director|Officer|Analyst|Engineer|Developer|Consultant|Specialist|Assistant|Associate|Executive|President|Partner|Accountant|Auditor|Advisor|Adviser|Coordinator|Co-ordinator|Administrator|Lead|Leader|Teacher|SENCo|Nurse|Doctor|Worker|Paralegal|Solicitor|Barrister|Trustee|Chair|Secretary|Treasurer|Controller|Supervisor|Technician|Clerk|Receptionist))\b/gmu)) {
    const s = m.index! + m[0].indexOf(m[1]); push(s, s + m[1].length, 'JOB_TITLE', 'role', 0.8);
  }

  // 10. Titles join the name after them ("Mr [PERSON_1]"); organisations keep their legal suffix
  for (const s of out) if (s.label === 'PERSON') { const m = text.slice(Math.max(0, s.start - 8), s.start).match(TITLE); if (m) s.start -= m[0].length; }
  for (const s of out) if (s.label === 'ORGANISATION') { const m = text.slice(s.end, s.end + 60).match(ORG_DESIGNATOR); if (m) s.end += m[0].length; }

  // 11. Web addresses: only those that identify someone (personalUrl)
  const parties = new Set(domains);
  for (const s of out) if (s.label === 'ORGANISATION' || (s.label === 'PERSON' && s.source !== 'initials')) {
    const q = squash(text.slice(s.start, s.end).replace(new RegExp(WORDS.ORG_SUFFIX), '')); if (q.length >= 4) parties.add(q);
  }
  return propagate(text, out.filter(s => s.label !== 'URL' || personalUrl(text.slice(s.start, s.end), parties)), lex);
}

/** Every surface form of every person or organisation is found everywhere: "Priya" after "Priya Raman", "Kestrel"
 *  after "Kestrel Point Advisory", "Halcyon" from h.wright@halcyon-robotics.co.uk. */
function propagate(text: string, spans: Span[], lex: Lexicon): Span[] {
  const { common, first, last } = lex;
  const isCommon = (w: string) => common.has(w.toLowerCase()), isName = (w: string) => first.has(w.toLowerCase()) || last.has(w.toLowerCase());
  const forms = new Map<string, string>();
  const scrubbed = text.replace(/\S+@\S+|\bhttps?:\/\/\S+|\bwww\.\S+/g, ' ');
  const lowerWords = new Set(scrubbed.match(/\b[a-z][a-z'-]+\b/g) || []);
  const add = (f: string, label: string) => {
    f = f.trim().replace(/[’']s$/, ''); const lf = f.toLowerCase();
    if (f.length < 3 || lowerWords.has(lf) || (isCommon(f) && !isName(f)) || (PUBLIC.test(f) && !/\s/.test(f)) || PRODUCTS.test(f) || lex.countries.has(lf) || (label === 'PERSON' && lex.towns.has(lf) && !first.has(lf)) || /^(?:jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)$/.test(lf)) return;
    if (!forms.has(f)) forms.set(f, label);
  };
  const ORG_SUFFIX = new RegExp(WORDS.ORG_SUFFIX);
  for (const s of spans) {
    const v = text.slice(s.start, s.end).replace(/\s+/g, ' ').trim(); if (v.length < 2) continue;
    if (s.label === 'PERSON' && s.source !== 'initials') {
      if (/[@/]/.test(v)) continue;
      add(v, 'PERSON');
      for (const p of v.replace(TITLE_PREFIX, '').split(/[\s,]+/)) if (/^\p{Lu}[\p{L}'’-]+$/u.test(p) && !TITLE_PREFIX.test(p + ' ')) add(p, 'PERSON');
    } else if (s.label === 'ORGANISATION' && cap(v) && !PUBLIC_BODY.test(v)) {
      add(v, 'ORGANISATION');
      const core = v.replace(ORG_SUFFIX, ''); add(core, 'ORGANISATION');
      const head = core.split(/\s+/)[0]; if (head.length >= 5 && cap(head) && !isCommon(head) && !first.has(head.toLowerCase())) add(head, 'ORGANISATION');
    } else if (s.label === 'PROJECT') add(v, 'PROJECT');
    else if (s.label === 'EMAIL') {
      const [local] = v.split('@');
      for (const p of local.split(/[._-]+/)) if (p.length >= 3 && /^[a-z]+$/i.test(p) && isName(p) && !isCommon(p)) add(p[0].toUpperCase() + p.slice(1).toLowerCase(), 'PERSON');
    }
  }
  const out = [...spans];
  for (const [f, label] of forms) for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${esc(f)}(?![\\p{L}\\p{N}])`, 'giu'))) {
    if (!/\s/.test(f) && m[0][0] !== f[0]) continue;                                    // single words must keep their capital
    out.push({ label, start: m.index!, end: m.index! + m[0].length, score: 0.99, source: 'propagation' });
  }
  return out;
}
