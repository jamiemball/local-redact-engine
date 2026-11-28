// Unit tests for the engine (no model needed: model spans are given directly). Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ruleSpans, VALIDATORS } from '../src/core/rules.ts';
import { fieldSpans } from '../src/core/fields.ts';
import { redact } from '../src/core/redact.ts';
import { restore } from '../src/core/restore.ts';
import { Vault, openKey } from '../src/core/vault.ts';
import { modelText } from '../src/models/cbx.ts';
import { windows } from '../src/models/cbx.ts';
import { personalUrl } from '../src/core/pipeline.ts';
import { lexicon } from '../../eval/lib/data.ts';

const lex = lexicon();
const R = (text: string, model: any[] = [], o: any = {}) => redact(text, model, lex, o);
const found = (text: string) => ruleSpans(text, lex).map(s => [s.label, text.slice(s.start, s.end)]);

test('checksums', () => {
  assert.ok(VALIDATORS.luhn('4111 1111 1111 1111')); assert.ok(!VALIDATORS.luhn('4111 1111 1111 1112'));
  assert.ok(VALIDATORS.iban('GB29 NWBK 6016 1331 9268 19')); assert.ok(!VALIDATORS.iban('GB28 NWBK 6016 1331 9268 19'));
  assert.ok(VALIDATORS.aba('021000021')); assert.ok(!VALIDATORS.aba('021000022'));
  assert.ok(VALIDATORS.ssn('123-45-6789')); assert.ok(!VALIDATORS.ssn('666-45-6789'));
});

test('rules find UK and US/EU identifiers', () => {
  const t = 'NI QQ 12 34 56 C, NHS number 943 476 5919, IBAN GB29 NWBK 6016 1331 9268 19, sort code 20-45-67, card 4111 1111 1111 1111, '
    + 'SSN 123-45-6789, email a.b@example.co.uk, call 07700 900452, VAT GB 382 1067 68, password: Tr0ub4dor&3, postcode M20 6RT, born 14/02/1979.';
  const got = found(t).map(([l]) => l);
  for (const c of ['NATIONAL_ID', 'FINANCIAL_ACCOUNT', 'EMAIL', 'PHONE', 'REFERENCE', 'SECRET', 'ADDRESS', 'DATE_OF_BIRTH']) assert.ok(got.includes(c), c);
});

test('v1 rule fixes: times are not IPv6, phones need separators, passwords must look like secrets', () => {
  assert.deepEqual(found('The meeting is at 10:30:45 today').filter(([l]) => l === 'IP_ADDRESS'), []);
  assert.deepEqual(found('Order 12345678901 shipped').filter(([l]) => l === 'PHONE'), []);
  assert.deepEqual(found('Your password is expired.').filter(([l]) => l === 'SECRET'), []);
  assert.deepEqual(found('password: hunter22!').filter(([l]) => l === 'SECRET').map(([, v]) => v), ['hunter22']);
});

test('form fields and table columns', () => {
  const t = 'Employee Name: Harriet Okonjo\nReference: N/A\n\n| Last Name | Notes |\n| --- | --- |\n| Okafor | fine |';
  assert.deepEqual(fieldSpans(t).map(s => t.slice(s.start, s.end)), ['Harriet Okonjo', 'Okafor']);
  const v = (t: string) => fieldSpans(t).map(s => s.label + ':' + t.slice(s.start, s.end));
  // header below a title row; key/value tables (first row too); "Key | value" lines; identifiers mid-line
  assert.deepEqual(v('| Leads Q3 | |\n| --- | --- |\n| Contact | Company |\n| Jo Bird | Sainsbury’s |'), ['PERSON:Jo Bird', 'ORGANISATION:Sainsbury’s']);
  assert.deepEqual(v('| Employee | Ana Lopez |\n| --- | --- |\n| Department | Finance |\n| Payroll no. | 1234 |'), ['PERSON:Ana Lopez', 'REFERENCE:1234']);
  assert.deepEqual(v('Bill to | Barclays'), ['ORGANISATION:Barclays']);
  assert.deepEqual(v('Please keep your CVV, which is 836, secret. Her religion is Russian Orthodox.'), ['SECRET:836', 'RELIGION:Russian Orthodox']);
  assert.deepEqual(v('Faith has a social worker.'), []);
});

test('placeholders: every variant of a name shares one token; titles are absorbed; possessive stays outside', () => {
  const t = 'Priya Raman joined. Later Ms Raman said Priya\'s laptop was fine. Email priya.raman@example.com.';
  const r = R(t, [{ start: 0, end: 11, label: 'PERSON', score: 0.9 }]);
  assert.equal(r.text, '[PERSON_1] joined. Later [PERSON_1] said [PERSON_1]\'s laptop was fine. Email [EMAIL_1].');
  assert.deepEqual(r.entities.find(e => e.token === 'PERSON_1')!.value, 'Priya Raman');
});

test('ambiguous short forms get their own token', () => {
  const t = 'Priya Raman and Priya Shah met. Priya left.';
  const r = R(t, [{ start: 0, end: 11, label: 'PERSON', score: 0.9 }, { start: 16, end: 26, label: 'PERSON', score: 0.9 }]);
  assert.match(r.text, /^\[PERSON_1\] and \[PERSON_2\] met\. \[PERSON_3\] left\.$/);
});

test('extras: job titles, dates and money stay unless asked for', () => {
  const t = 'Signed, Jo Bloggs, Finance Director. Paid £2,000 on 3 March 2026.';
  assert.equal(R(t).text, 'Signed, [PERSON_1], Finance Director. Paid £2,000 on 3 March 2026.');
  assert.equal(R(t, [], { extras: new Set(['JOB_TITLE', 'DATE', 'MONEY']) }).text, 'Signed, [PERSON_1], [JOB_TITLE_1]. Paid [MONEY_1] on [DATE_1].');
});

test('Always redact applies everywhere; Never redact wins over detection', () => {
  const t = 'Kestrel is our client. Acme Ltd is us. The Kestrel deal closes soon.';
  const r = R(t, [], { alwaysRedact: [{ text: 'Kestrel', category: 'PROJECT' }], neverRedact: ['Acme Ltd'] });
  assert.equal(r.text, '[PROJECT_1] is our client. Acme Ltd is us. The [PROJECT_1] deal closes soon.');
  assert.equal(R('Halcyon Robotics Ltd won.', [], { neverRedact: ['Halcyon Robotics Ltd'] }).text, 'Halcyon Robotics Ltd won.');
});

test('organisations from evidence: legal suffix, email domain, context; public bodies and countries stay', () => {
  assert.equal(R('We invoiced Marchetti Foods Ltd in March.').text, 'We invoiced [ORGANISATION_1] in March.');
  assert.equal(R('Email h.wright@halcyon-robotics.co.uk. Halcyon Robotics replied.').text, 'Email [EMAIL_1]. [ORGANISATION_1] replied.');
  assert.equal(R('Signed on behalf of Brightwater by the director.').text, 'Signed on behalf of [ORGANISATION_1] by the director.');
  const pub = 'The Employment Tribunal and HM Treasury wrote to the Human Resources department in France.';
  assert.equal(R(pub).text, pub);
});

test('places after a locative word; regions from weak evidence are marked uncertain', () => {
  const r = R('She moved to Kendal last year.');
  assert.equal(r.text, 'She moved to [LOCATION_1] last year.');
  assert.equal(r.regions[0].uncertain, true);
});

test('a town that is also a first name is a place when used as one; court names stay whole', () => {
  assert.equal(R('The meeting was at our Leeds office.').text, 'The meeting was at our [LOCATION_1] office.');
  assert.equal(R('Staff at the Kendal branch were told.').text, 'Staff at the [LOCATION_1] branch were told.');
  assert.equal(R('The case went to the Ankara State Security Court.').text, 'The case went to the Ankara State Security Court.');
});

test('trade unions: membership and named unions are redacted; the standard right to a representative is not', () => {
  assert.equal(R('Please bring your union representative to the meeting.').text, 'Please bring your union representative to the meeting.');
  assert.match(R('She is a trade union member.').text, /\[TRADE_UNION_1\]/);
  assert.match(R('Bring your rep from Unite to the meeting.').text, /\[TRADE_UNION_1\]/);
});

test('web addresses: public by default, redacted when they identify someone', () => {
  assert.equal(personalUrl('https://github.com/nodejs/node/releases'), false);
  assert.equal(personalUrl('https://httpbin.org/post'), false);
  assert.equal(personalUrl('https://www.linkedin.com/in/priya-raman'), true);
  assert.equal(personalUrl('https://acme.sharepoint.com/sites/hr/Shared%20Documents/x.docx'), true);
  assert.equal(personalUrl('https://example.org/reset?token=abc123'), true);
  assert.equal(personalUrl('https://www.halcyonrobotics.co.uk/about', new Set(['halcyonrobotics'])), true);
  assert.equal(personalUrl('http://192.168.1.100:8080/hr/policy.pdf'), true);
  assert.equal(R('See https://www.gov.uk/guidance for details.').text, 'See https://www.gov.uk/guidance for details.');
});

test('ALL-CAPS lines are title-cased for the model without moving offsets', () => {
  const t = 'ARDEN VALE CAPITAL - MINUTES OF THE BOARD\nNormal line with ACME inside.';
  const m = modelText(t);
  assert.equal(m.length, t.length);
  assert.equal(m.split('\n')[0], 'Arden Vale Capital - Minutes OF The Board');
  assert.equal(m.split('\n')[1], t.split('\n')[1]);
});

test('leftover check reports high-confidence rule hits left in the output', () => {
  const r = R('Call 07700 900452 now', [], { neverRedact: ['07700 900452'] });
  assert.deepEqual(r.leftovers, [{ category: 'PHONE', value: '07700 900452' }]);
});

test('pseudonymise: one vault keeps numbering consistent across documents', () => {
  const v = new Vault();
  const a = redact('Priya Raman wrote.', [{ start: 0, end: 11, label: 'PERSON', score: 0.9 }], lex, {}, v);
  const b = redact('Ask Priya or Tom Hart.', [{ start: 13, end: 21, label: 'PERSON', score: 0.9 }], lex, {}, v);
  assert.equal(a.text, '[PERSON_1] wrote.'); assert.equal(b.text, 'Ask [PERSON_1] or [PERSON_2].');
});

test('restore: tolerant placeholders, nothing guessed, unknown ones reported', () => {
  const v = new Vault(); v.add('PERSON', 'Priya Raman'); v.add('ORGANISATION', 'Halcyon Robotics Ltd'); v.add('DATE_OF_BIRTH', '14/02/1979');
  const r = restore('[PERSON_1] met PERSON_1, [Person 1], [PERSON-1] and [PERSON_1]\'s team at [Organisation 1]; born [Date of Birth 1]. [PERSON_7] and [Note 1] stay.', v);
  assert.equal(r.text, 'Priya Raman met Priya Raman, Priya Raman, Priya Raman and Priya Raman\'s team at Halcyon Robotics Ltd; born 14/02/1979. [PERSON_7] and [Note 1] stay.');
  assert.deepEqual(r.unknown, ['PERSON_7']); assert.equal(r.restored, 7);
  // marks point at what was put back and at placeholders with no original
  const m = restore('Hi [PERSON_1], see [PERSON_7].', v);
  assert.deepEqual(m.marks.map(x => [m.text.slice(x.start, x.end), x.kind]), [['Priya Raman', 'restored'], ['[PERSON_7]', 'unknown']]);
  // a value that looks like a placeholder is put back once, not matched again
  const w = new Vault(); w.add('REFERENCE', 'see PERSON_1'); w.add('PERSON', 'Priya Raman');
  assert.equal(restore('[REFERENCE_1]', w).text, 'see PERSON_1');
});

test('key file: round trip, rejects other files', () => {
  const v = new Vault(); const e = v.add('PERSON', 'Priya Raman'); v.variant(e, 'Priya');
  const back = openKey(JSON.stringify(v.toJSON()));
  assert.deepEqual(back.entries.get('PERSON_1'), { token: 'PERSON_1', category: 'PERSON', value: 'Priya Raman', variants: ['Priya'] });
  assert.equal(back.find('PERSON', 'priya')!.token, 'PERSON_1');
  assert.throws(() => openKey('{"format": "something-else"}'), /not a key file/);
  assert.throws(() => openKey('not json'), /not a key file/);
  assert.equal(back.add('PERSON', 'New Person').token, 'PERSON_2');      // numbering continues from a loaded key
});

test('rules have no catastrophic backtracking on long adversarial input', () => {
  const inputs = ['a'.repeat(50000), '1 '.repeat(25000), 'A-'.repeat(25000), ('x'.repeat(30) + '@').repeat(1500), '0'.repeat(50000), 'password: ' + '!'.repeat(50000)];
  for (const s of inputs) { const t0 = performance.now(); ruleSpans(s, lex); fieldSpans(s); assert.ok(performance.now() - t0 < 2000, `slow on ${s.slice(0, 12)}…`); }
});

test('model windows: owned stretches partition the text; context either side', () => {
  const t = Array.from({ length: 3000 }, (_, i) => 'w' + i + (i % 40 === 39 ? '\n' : ' ')).join('');
  const w = windows(t);
  assert.ok(w.length >= 6);
  let at = 0;
  for (const x of w) {
    assert.equal(t.slice(x.start, x.start + x.text.length), x.text);
    assert.equal(x.start + x.own.start, at); at = x.start + x.own.end;
    assert.ok(x.own.start <= 600 && x.text.length - x.own.end <= 600);
  }
  assert.equal(at, t.length);
  assert.deepEqual(windows('short'), [{ start: 0, text: 'short', own: { start: 0, end: 5 } }]);
});
