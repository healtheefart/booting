import { test } from 'node:test';
import assert from 'node:assert/strict';
import { section, table, plain, checkboxes, stripFences } from './md.mjs';

test('section returns body until next h2', () => {
  assert.equal(section('## A\nx\n## B\ny', 'A'), 'x');
});

test('section ignores headings in fences', () => {
  const s = section('## A\n```\n## B\n```\nz\n## C', 'A');
  assert.ok(s.includes('z'));
});

test('section returns null when missing', () => {
  assert.equal(section('## A\nx', 'Z'), null);
});

test('table parses CRLF and escaped pipe', () => {
  const t = table('| a | b |\r\n|---|---|\r\n| x \\| y | `z` |');
  assert.deepEqual(t.header, ['a', 'b']);
  assert.deepEqual(t.rows[0], ['x | y', '`z`']);
  assert.equal(plain(t.rows[0][1]), 'z');
});

test('checkboxes skips fenced', () => {
  const r = checkboxes('```\n- [ ] a\n```\n- [X] b\r\n- [ ] c');
  assert.deepEqual(r, [
    { line: 4, checked: true, text: 'b' },
    { line: 5, checked: false, text: 'c' },
  ]);
});

test('stripFences keeps line count', () => {
  assert.equal(stripFences('a\n```\nb\n```\nc').split('\n').length, 5);
});
