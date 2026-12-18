import test from 'node:test';
import assert from 'node:assert/strict';
import { externalLink } from '../image-viewer.js';

test('only absolute HTTP(S) links can navigate to a new tab', () => {
  assert.equal(externalLink(' https://example.com/art '), 'https://example.com/art');
  assert.equal(externalLink('http://example.com'), 'http://example.com/');
  for (const input of [null, '', '   ', '/local', 'javascript:alert(1)', 'data:text/html,test', 'file:///tmp/image', 'not a url']) {
    assert.equal(externalLink(input), null);
  }
});
