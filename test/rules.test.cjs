// SPDX-License-Identifier: AGPL-3.0-or-later
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const api = require('../src/rules.js');
const { check } = api;

const size = (width, height) => ({ width, height });
const samples = {
  channels: [size('900', '1200')],
  bilibili: [size(400, 300), size('1600', 900)],
  douyin: [size(10, 11), size(11, 10)]
};
const input = (platform, patch = {}) => ({
  platform, title: '示例作品', tags: ['示例'], covers: samples[platform], ...patch
});
const result = (platform, field, patch) =>
  check(input(platform, patch)).find(item => item.field === field).ok;

test('CommonJS and classic scripts expose only check and agree without a DOM', () => {
  assert.deepEqual(Object.keys(api), ['check']);
  const source = fs.readFileSync(require.resolve('../src/rules.js'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(source, context);
  const browser = vm.runInContext('VideoPreflight', context);
  assert.deepEqual(Object.keys(browser), ['check']);
  for (const name of Object.keys(samples)) {
    const sample = input(name);
    assert.deepEqual(JSON.parse(JSON.stringify(browser.check(sample))), check(sample));
  }
});

for (const name of Object.keys(samples)) {
  test(name + ' returns one result per slot followed by title and tags', () => {
    const fields = name === 'channels'
      ? ['cover0', 'title', 'tags'] : ['cover0', 'cover1', 'title', 'tags'];
    for (const patch of [{}, { covers: [], title: '  ', tags: ['#'] }]) {
      const report = check(input(name, patch));
      assert.deepEqual(report.map(row => row.field), fields);
      for (const row of report) {
        assert.deepEqual(Object.keys(row).sort(), ['code', 'field', 'message', 'ok']);
        assert.equal(row.ok, !patch.covers);
        assert.match(row.code, /^[A-Za-z]+$/);
        assert.match(row.message, /[\u4e00-\u9fff]/);
      }
    }
  });

  test(name + ' requires a title and rejects unusable topic entries', () => {
    for (const title of ['', '\n', ' \u3000 ']) assert.equal(result(name, 'title', { title }), false);
    for (const tag of ['', ' ', '#话题', 'a#b', 'a\rb', 'a\nb']) {
      assert.equal(result(name, 'tags', { tags: [tag] }), false);
    }
  });
}

test('only integer pixel dimensions or ASCII digit strings in range are valid', () => {
  const good = size(32768, '1');
  const invalid = ['', ' ', '3.0', '03 ', '3\n', '3e0', '+3', '３', '0x03',
    '0', 0, -1, -3, 3.5, NaN, Infinity, '32769', 32769, 3n, true, false,
    null, undefined, [3], {}, Symbol('sample'), { valueOf() { throw Error('unexpected'); } }];
  for (const value of invalid) {
    for (const cover of [size(value, 32768), size(1, value)]) {
      const report = check(input('douyin', { covers: [cover, good] }));
      assert.equal(report[0].code, 'InvalidDimensions');
      assert.equal(report[1].ok, true);
    }
  }
  assert.equal(result('douyin', 'cover0', { covers: [size('0001', '32768'), good] }), true);
  for (const bad of [null, undefined, {}, [], 'ignored']) {
    assert.equal(result('channels', 'cover0', { covers: [bad] }), false);
  }
});

test('Channels requires exact 3:4 and handles punctuation and whitespace', () => {
  for (const width of [899, 901]) {
    assert.equal(result('channels', 'cover0', { covers: [size(width, 1200)] }), false);
  }
  assert.equal(result('channels', 'cover0', { covers: [size(24576, 32768)] }), true);
  for (const title of ['甲、乙', '甲，乙']) assert.equal(result('channels', 'title', { title }), false);
  assert.equal(result('channels', 'title', { title: '甲,乙' }), true);
  for (const tags of [['重复', '重复'], ['甲 乙'], ['甲\t乙'], ['甲\u3000乙']]) {
    assert.equal(result('channels', 'tags', { tags }), false);
  }
});

test('Bilibili checks both relative error boundaries independently and in order', () => {
  for (const [index, base, height] of [[0, 400, 300], [1, 1600, 900]]) {
    for (const sign of [-1, 1]) {
      for (const delta of [-1, 0, 1]) {
        const covers = [...samples.bilibili];
        covers[index] = size(base + sign * (base * 3 / 100 + delta), height);
        const report = check(input('bilibili', { covers }));
        assert.equal(report[index].ok, delta <= 0);
        assert.equal(report[1 - index].ok, true);
      }
    }
  }
  const swapped = [...samples.bilibili].reverse();
  assert.deepEqual(check(input('bilibili', { covers: swapped })).map(r => r.ok), [false, false, true, true]);
  assert.equal(result('bilibili', 'cover1', { covers: [samples.bilibili[0]] }), false);
});

test('Bilibili length units are UTF-16 and spaces within a tag are allowed', () => {
  for (const [title, ok] of [['甲'.repeat(80), true], ['甲'.repeat(81), false],
    ['🎬'.repeat(40), true], ['🎬'.repeat(40) + 'x', false], ['、，', true]]) {
    assert.equal(result('bilibili', 'title', { title }), ok);
  }
  for (const [tag, ok] of [['甲'.repeat(20), true], ['甲'.repeat(21), false],
    ['🎬'.repeat(10), true], ['🎬'.repeat(10) + 'x', false], ['甲 乙', true],
    [' 甲', false], ['乙 ', false]]) {
    assert.equal(result('bilibili', 'tags', { tags: [tag] }), ok);
  }
  assert.equal(result('bilibili', 'tags', { tags: ['重复', '重复'] }), false);
});

test('Douyin only checks orientation and keeps its own topic rules', () => {
  for (const covers of [[size(8, 8), size(9, 9)], [...samples.douyin].reverse()]) {
    assert.deepEqual(check(input('douyin', { covers })).map(r => r.ok), [false, false, true, true]);
  }
  assert.equal(result('douyin', 'tags', { tags: ['甲 乙', '甲 乙'] }), true);
  assert.equal(result('douyin', 'title', { title: '、，' }), true);
});

test('topic list size limits are specific to each platform', () => {
  for (const [name, min, max] of [['channels', 0, 100], ['bilibili', 1, 10], ['douyin', 0, 100]]) {
    for (const n of [0, 1, max, max + 1]) {
      const tags = Array.from({ length: n }, (_, i) => '示例' + i);
      assert.equal(result(name, 'tags', { tags }), n >= min && n <= max);
    }
  }
});

test('reports cannot carry input text, identifying properties, hidden state or changes to input', () => {
  const marker = 'LOCAL_TEST_SENTINEL';
  const sample = Object.freeze({
    platform: 'channels',
    title: marker + '，', tags: Object.freeze([marker + '#']),
    covers: Object.freeze([Object.freeze({ width: marker, height: 4, name: marker })]),
    get account() { throw Error('unexpected'); }
  });
  const first = check(sample);
  assert.equal(JSON.stringify(first).includes(marker), false);
  first[0].message = marker;
  assert.equal(JSON.stringify(check(sample)).includes(marker), false);
  const valid = check(input('douyin', { title: marker, tags: [marker] }));
  assert.equal(JSON.stringify(valid).includes(marker), false);
});

test('malformed input gets a fixed TypeError without echoing the value', () => {
  const invalid = [null, 1, [], 'sentinel', undefined, {}, ...[
    { platform: 'sentinel' }, { platform: '__proto__' }, { platform: ['douyin'] },
    { title: 3 }, { tags: 'sentinel' }, { tags: [{}] }, { tags: Array(1) },
    { covers: {} }, { covers: samples.bilibili }
  ].map(patch => input('channels', patch))];
  for (const item of invalid) {
    assert.throws(() => check(item), { name: 'TypeError', message: '请检查平台和输入格式。' });
  }
});

test('Bilibili rounds neither fractional boundaries nor maximum-dimension inputs', () => {
  for (const [w,h,ok] of [[130,101,false],[131,101,true],[138,101,true],[139,101,false],[32768,24576,true],[32768,23000,false]]) {
    assert.equal(result('bilibili','cover0',{covers:[size(w,h),size(1920,1080)]}),ok);
  }
  for (const w of [291,292,309,310]) {
    assert.equal(result('bilibili','cover1',{covers:[size(4,3),size(w,169)]}),w===292 || w===309);
  }
  for (const p of ['bilibili','douyin']) {
    assert.throws(()=>check(input(p,{covers:[...samples[p], size(1,1)]})), TypeError);
  }
});

test('the standalone page has a restrictive policy and exact inline hashes', () => {
  const { createHash } = require('node:crypto');
  const html = fs.readFileSync(require.resolve('../index.html'),'utf8');
  const policies = [...html.matchAll(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/g)];
  assert.equal(policies.length, 1);
  const csp = policies[0][1];
  const directives = csp.split('; ');
  for (const key of ['default-src','connect-src','frame-src','base-uri','form-action','object-src','img-src','worker-src']) {
    assert.ok(directives.includes(key+" 'none'"));
  }
  assert.equal(directives.length,10);
  assert.doesNotMatch(csp,/unsafe-|https?:|[*]/i);
  const stamp = body => "'sha256-"+createHash('sha256').update(body).digest('base64')+"'";
  for(const kind of ['script','style']) {
    const section = kind === 'script' ? /<script>(.*?)<\/script>/gs : /<style>(.*?)<\/style>/gs;
    const parts = Array.from(html.matchAll(section), x=>stamp(x[1]));
    assert.equal(parts.length, kind==='script' ? 2 : 1);
    assert.ok(directives.includes(kind+'-src '+parts.join(' ')));
  }
  assert.doesNotMatch(html, /\s(?:src|srcset|action|poster|ping)\s*=/i);
  assert.doesNotMatch(html, /\shref\s*=\s*[^'"\s]/i);
  for(const [,,ref] of html.matchAll(/\shref\s*=\s*(["'])(.*?)\1/gi)) assert.match(ref,/^#[\w.-]+$/);
});
