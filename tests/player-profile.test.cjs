const assert = require('node:assert/strict');
const test = require('node:test');
const profile = require('../web/player-profile.js');

test('profile names persist as visible text without changing other storage', () => {
  const values = new Map([['river-notes.training.v1','old data']]);
  const storage = {getItem:key => values.get(key), setItem:(key,value) => values.set(key,value)};
  assert.deepEqual(profile.read(storage), {name:'牌友', available:true});
  assert.equal(profile.save('  <b>青竹</b>  ', storage), '<b>青竹</b>');
  assert.deepEqual(profile.read(storage), {name:'<b>青竹</b>', available:true});
  assert.equal(values.get('river-notes.training.v1'), 'old data');
});

test('profile accepts sixteen visible groups and rejects hidden or multiline names', () => {
  assert.equal(profile.validate('👩‍💻'.repeat(16)), '👩‍💻'.repeat(16));
  for (const name of [' ', '牌'.repeat(17), '行\n末', '尾\n', '\u200b', '\u202e青竹']) {
    assert.throws(() => profile.validate(name), /有效字符/);
  }
});

test('unavailable preferences have a recoverable fallback', () => {
  const storage = {getItem() { throw Error('denied'); }};
  assert.deepEqual(profile.read(storage), {name:'牌友', available:false});
  assert.throws(() => profile.save('测试',storage), /保存/);
});
