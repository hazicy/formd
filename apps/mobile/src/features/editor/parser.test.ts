/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { toggleLinePrefix, wrapSelection } from './commands';
import { parseMarkdown } from './parser';

function sliceRanges(input: string, type: string) {
  return parseMarkdown(input)
    .filter((range) => range.type === type)
    .map((range) => input.slice(range.start, range.start + range.length));
}

test('parseMarkdown parses headings, bold, italic, strikethrough, code, link', () => {
  const md = '# 标题 **粗体**\n正文 *斜体* ~~删除~~ `code` [Formd](https://formd.app)';
  assert.deepEqual(sliceRanges(md, 'h1'), ['标题 **粗体**']);
  assert.deepEqual(sliceRanges(md, 'bold'), ['粗体']);
  assert.deepEqual(sliceRanges(md, 'italic'), ['斜体']);
  assert.deepEqual(sliceRanges(md, 'strikethrough'), ['删除']);
  assert.deepEqual(sliceRanges(md, 'code'), ['code']);
  assert.deepEqual(sliceRanges(md, 'link'), ['Formd']);
});

test('parseMarkdown parses fenced code blocks without inline parsing inside', () => {
  const md = '```ts\nconst x = **notBold**;\n```';
  assert.deepEqual(sliceRanges(md, 'pre'), ['const x = **notBold**;']);
  assert.deepEqual(sliceRanges(md, 'bold'), []);
});

test('parseMarkdown parses nested blockquotes and task list markers', () => {
  const md = '> > 引用内容\n- [x] 已完成任务';
  const quotes = parseMarkdown(md).filter((r) => r.type === 'blockquote');
  assert.equal(quotes.length, 1);
  assert.equal(quotes[0]?.depth, 2);
  assert.ok(sliceRanges(md, 'syntax').includes('- [x] '));
});

test('editing commands wrap selection and toggle line prefixes', () => {
  const wrapped = wrapSelection('hello world', { start: 6, end: 11 }, '**', '**');
  assert.equal(wrapped.text, 'hello **world**');
  assert.deepEqual(wrapped.selection, { start: 8, end: 13 });

  const added = toggleLinePrefix('hello', { start: 2, end: 2 }, '# ');
  assert.equal(added.text, '# hello');
  assert.deepEqual(added.selection, { start: 4, end: 4 });

  const removed = toggleLinePrefix('# hello', { start: 4, end: 4 }, '# ');
  assert.equal(removed.text, 'hello');
  assert.deepEqual(removed.selection, { start: 2, end: 2 });
});
