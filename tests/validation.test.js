import test from 'node:test';
import assert from 'node:assert/strict';
import { password, email, integer, validDay, web, skills } from '../services/validation.js';

test('Normalizes searchable skills and email addresses', () => {
  assert.deepEqual(skills(' Reactivity , Figma,FIGMA, SQL,, '), ['Reactivity', 'FIGMA', 'SQL']);
  assert.equal(email({ email: ' Avery@Example.test ' }), 'avery@example.test');
  assert.throws(() => email({ email: 'avery.example' }));
});
test('Accepts real dates and positive whole IDs only', () => {
  assert.equal(validDay('2028-02-29', 'deadline'), '2028-02-29');
  assert.throws(() => validDay('2027-02-29', 'deadline'));
  for (const x of [0, 1.2, -3, NaN, '', null]) assert.throws(() => integer(x, 'id'));
});
test('Enforces bcrypt byte length, confirmation and valid company URLs', () => {
  const over = 'आ'.repeat(30) + '1';
  assert.throws(() => password({ password: over, confirm: over }));
  assert.throws(() => password({ password: 'LongerPhrase', confirm: 'LongerPhrase' }));
  assert.throws(() => web({ website: 'not a URL' }));
  assert.equal(web({ website: 'https://business.example/about' }), 'https://business.example/about');
});
