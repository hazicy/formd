/// <reference types="node" />
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOffsetMap } from './markdownOffsetMap';

test('maps plain text ranges to markdown ranges across bold, italic, and headings', () => {
  const md = '# Hello **world** and *friends*';
  const plain = 'Hello world and friends';
  const map = buildOffsetMap(md, plain);

  const worldRange = map.plainRangeToMarkdown({ start: 6, end: 11 });
  assert.equal(md.slice(worldRange.start, worldRange.end), 'world');

  const friendsRange = map.plainRangeToMarkdown({ start: 16, end: 23 });
  assert.equal(md.slice(friendsRange.start, friendsRange.end), 'friends');

  const backToPlain = map.markdownRangeToPlain(worldRange);
  assert.equal(plain.slice(backToPlain.start, backToPlain.end), 'world');
});

test('skips markdown link destinations when mapping plain text after links', () => {
  const md = 'Visit [Formd](https://formd.app/a) now';
  const plain = 'Visit Formd now';
  const map = buildOffsetMap(md, plain);

  const linkRange = map.plainRangeToMarkdown({ start: 6, end: 11 });
  assert.equal(md.slice(linkRange.start, linkRange.end), 'Formd');

  const nowRange = map.plainRangeToMarkdown({ start: 12, end: 15 });
  assert.equal(md.slice(nowRange.start, nowRange.end), 'now');

  const roundTrip = map.markdownRangeToPlain(nowRange);
  assert.equal(plain.slice(roundTrip.start, roundTrip.end), 'now');
});

test('handles lists and multiline documents', () => {
  const md = '- First item\n- Second item\n1. Third item';
  const plain = 'First item\nSecond item\nThird item';
  const map = buildOffsetMap(md, plain);

  const secondStart = plain.indexOf('Second');
  const secondEnd = secondStart + 'Second'.length;
  const mdRange = map.plainRangeToMarkdown({ start: secondStart, end: secondEnd });
  assert.equal(md.slice(mdRange.start, mdRange.end), 'Second');

  const thirdStart = plain.indexOf('Third');
  const thirdEnd = thirdStart + 'Third'.length;
  const mdThird = map.plainRangeToMarkdown({ start: thirdStart, end: thirdEnd });
  assert.equal(md.slice(mdThird.start, mdThird.end), 'Third');
});

test('falls back cleanly before onChangeText has emitted plainText', () => {
  const md = '## Title\n\nSome **bold** text';
  const map = buildOffsetMap(md, '');

  const boldStart = md.indexOf('bold');
  const boldEnd = boldStart + 4;
  const plainRange = map.markdownRangeToPlain({ start: boldStart, end: boldEnd });
  assert.equal(plainRange.end - plainRange.start, 4);
});
