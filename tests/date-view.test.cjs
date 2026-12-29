'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const WeekTime = require('../time.js');
const WeekPlan = require('../plan.js');
const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');

function meeting(fields = {}) {
  return { version: 1, title: '日期核对', date: '2026-03-01', time: '02:30',
    duration: 30, weeks: 2, fold: 'ask',
    team: [{name: '纽约', zone: 'America/New_York', days: [1,2,3,4,5,6,7], from: '00:00', to: '24:00'}],
    ...fields };
}

// Exercise the app's JSON import, mode switches and rendered markup without a browser.
function page() {
  const nodes = new Map();
  function get(id) {
    if (!nodes.has(id)) nodes.set(id, { addEventListener() {} });
    return nodes.get(id);
  }
  const buttons = ['wall', 'utc'].map(mode => ({dataset: {mode}}));
  const document = {
    getElementById: get,
    querySelectorAll: selector => selector === '[data-mode]' ? buttons : []
  };
  get('panel').showModal = function () { this.open = true; };
  get('panel').close = function () { this.open = false; };
  vm.runInNewContext(app, {document, WeekTime, WeekPlan, TextDecoder, clearTimeout() {}, setTimeout() {}});
  async function upload(spec) {
    const file = new Blob([JSON.stringify(spec)]);
    await get('file').onchange({target: {files: [file]}});
  }
  async function load(spec) {
    await upload(spec);
    assert.equal(get('panel').open, true, get('toast').textContent);
    get('accept').onclick();
  }
  const select = mode => buttons.find(b => b.dataset.mode === mode).onclick();
  const card = mode => get('solution').innerHTML.split('data-mode="' + mode + '"')[1].split('</button>')[0];
  return {get, upload, load, select, card};
}

test('春季跨至次日、秋季退至前一日，页首随选中规则切换，两张卡分别显示发起地开始日期', async () => {
  const {get, load, select, card} = page();
  for (const [date, time, wall, utc] of [
    ['2026-03-01', '23:30', '2026-03-08', '2026-03-09'],
    ['2026-10-26', '00:15', '2026-11-02', '2026-11-01']
  ]) {
    await load(meeting({date, time, mode: 'utc'}));
    assert.ok(get('range').textContent.includes(date + ' — ' + utc));
    assert.ok(card('utc').includes('第 2 周 · 发起地 ' + utc));
    assert.ok(card('wall').includes('第 2 周 · 发起地 ' + wall));
    select('wall');
    assert.ok(get('range').textContent.includes(date + ' — ' + wall));
    select('utc');
    assert.ok(get('range').textContent.includes(date + ' — ' + utc));
  }
});

test('后续春跳和秋季重复仅影响当地规则，待定周标明参考日期，空筛选仅描述当前规则', async () => {
  const {get, load, select, card} = page();
  for (const [date, time, second] of [
    ['2026-03-01', '02:30', '2026-03-08'],
    ['2026-10-25', '01:30', '2026-11-01']
  ]) {
    await load(meeting({date, time, mode: 'wall'}));
    const reference = second + '（参考）';
    assert.ok(get('range').textContent.includes(reference));
    assert.ok(card('wall').includes(reference));
    assert.ok(!card('utc').includes(reference));
    assert.match(get('solution').innerHTML, /固定发起地钟点有 1 周待定.*固定 UTC 时刻的 2 周均已排定/);
    get('conflicts').onchange({target: {checked: true}});
    assert.ok(get('matrix').innerHTML.includes(reference));
    assert.match(get('matrix').innerHTML, /id="text" disabled/);
    select('utc');
    assert.doesNotMatch(get('range').textContent, /参考/);
    assert.match(get('matrix').innerHTML, /class="empty">按固定 UTC 时刻，每周均在所有地点的可用时段内/);
    assert.doesNotMatch(get('matrix').innerHTML, /id="text" disabled/);
    select('wall');
    assert.doesNotMatch(get('matrix').innerHTML, /class="empty"/);
  }
});

test('首场缺失或重复时两种规则均待定，UTC 所有场次只能给出参考日期', async () => {
  const {get, load, card} = page();
  for (const [date, time] of [['2026-03-08', '02:30'], ['2026-11-01', '01:30']]) {
    await load(meeting({date, time, mode: 'utc'}));
    assert.match(get('solution').innerHTML, /两种规则均待定/);
    assert.match(get('matrix').innerHTML, /id="text" disabled/);
    assert.equal(get('range').textContent.match(/参考/g).length, 2);
    assert.equal(card('utc').match(/参考/g).length, 2);
    assert.match(card('utc'), /暂无可核对的场次/);
  }
});

test('打开计划只在缺省 mode 时回退，未知值不弹出替换确认，也不改变当前规则', async () => {
  const {get, load, upload, card} = page();
  await load(meeting({mode: 'utc'}));
  for (const mode of ['UTC', 'other', '', null, false, 0, ['utc'], {}, 'toString', '__proto__']) {
    get('toast').textContent = '';
    await upload(meeting({mode}));
    assert.match(get('toast').textContent, /排期规则无效/);
    assert.equal(get('panel').open, false);
    assert.match(card('utc'), /aria-pressed="true"/);
  }
  await load(meeting());
  assert.match(card('wall'), /aria-pressed="true"/);
});
