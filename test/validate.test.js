import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validate, rootDomain, host, normalizePubId } from '../src/index.js';

const GOOD = `# app-ads.txt
google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0
applovin.com, abc123, RESELLER
contact=ads@example.com
`;

test('valid file', () => {
  const r = validate(GOOD, { pubId: 'ca-app-pub-1234567890123456~111' });
  assert.equal(r.valid, true);
  assert.equal(r.records, 2);
  assert.equal(r.direct, 1);
  assert.equal(r.reseller, 1);
  assert.equal(r.pubFound, true);
  assert.equal(r.pubLine, 2);
  assert.deepEqual(r.problems, []);
});

test('bad records', () => {
  const r = validate('google.com, ca-app-pub-1234567890123456, DIRECT\nfoo, 1\nunity.com, 1, OWNER\nbadvar=1\n');
  assert.equal(r.valid, false);
  const msgs = r.problems.map((p) => p.message).join('\n');
  assert.match(msgs, /pub-0000000000000000/);
  assert.match(msgs, /at least three/);
  assert.match(msgs, /DIRECT or RESELLER/);
  assert.match(msgs, /Unknown variable "badvar"/);
});

test('missing publisher id and expected records', () => {
  const r = validate(GOOD, { pubId: 'pub-9999999999999999', expect: ['unity3d.com, 42, DIRECT', 'google.com, pub-1234567890123456, DIRECT'] });
  assert.equal(r.valid, false);
  assert.equal(r.pubFound, false);
  assert.deepEqual(r.missing, ['unity3d.com, 42, DIRECT']);
});

test('duplicates and wrong cert id warn', () => {
  const r = validate('google.com, pub-1234567890123456, DIRECT, abc\ngoogle.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  assert.equal(r.valid, true);
  assert.equal(r.problems.filter((p) => p.level === 'warning').length, 2);
});

test('empty file', () => {
  const r = validate('# nothing here\n');
  assert.equal(r.valid, false);
  assert.equal(r.problems[0].message, 'The file has no valid records.');
});

test('domains', () => {
  assert.equal(host('https://WWW.Example.com/apps'), 'www.example.com');
  assert.equal(rootDomain('https://www.example.com/apps'), 'example.com');
  assert.equal(rootDomain('games.example.co.uk'), 'example.co.uk');
  assert.equal(rootDomain('www.example.com.tr'), 'example.com.tr');
  assert.equal(host('not a url'), null);
  assert.equal(normalizePubId('ca-app-pub-1234567890123456~987'), 'pub-1234567890123456');
});
