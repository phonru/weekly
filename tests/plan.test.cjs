'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { clean, calculate, notify, csv, range, offset } = require('../plan.js');

function place(zone, fields = {}) {
  return { name: zone, zone, days: [1, 2, 3, 4, 5, 6, 7], from: '00:00', to: '24:00', ...fields };
}
function meeting(fields = {}) {
  return { version: 1, title: '周会', date: '2026-03-02', time: '09:30', duration: 45,
    weeks: 1, fold: 'ask', team: [place('UTC')], ...fields };
}
const ny = fields => place('America/New_York', fields);
const starts = (branch, index) => branch.rows.map(r => r.cells[index].start.time);
const changes = (branch, index) => branch.rows.flatMap(r => r.cells[index].changed ? [r.index] : []);
const gaps = branch => branch.rows.slice(1).map((r, i) => (r.at - branch.rows[i].at) / 3600000);

test('纽约伦敦换季错峰，独立核对每周时刻、周间隔、超界人分钟与影响人数', () => {
  const { wall, utc } = calculate(meeting({ weeks: 6, team: [
    ny({ from: '09:00', to: '10:15', days: [1] }),
    place('Europe/London', { from: '14:00', to: '15:00', days: [1] })
  ] }));
  assert.equal(wall.rows[0].at, Date.parse('2026-03-02T14:30Z'));
  assert.equal(utc.rows[0].at, wall.rows[0].at);
  assert.deepEqual(gaps(wall), [167, 168, 168, 168, 168]);
  assert.deepEqual(gaps(utc), [168, 168, 168, 168, 168]);
  assert.deepEqual(starts(wall, 0), Array(6).fill('09:30'));
  assert.deepEqual(starts(wall, 1), ['14:30', '13:30', '13:30', '13:30', '14:30', '14:30']);
  assert.deepEqual(starts(utc, 0), ['09:30', ...Array(5).fill('10:30')]);
  assert.deepEqual(starts(utc, 1), ['14:30', '14:30', '14:30', '14:30', '15:30', '15:30']);
  assert.deepEqual(changes(wall, 0), [1]); // 当地钟点不变，偏移量变化
  assert.deepEqual(changes(wall, 1), [1, 4]);
  assert.deepEqual(changes(utc, 1), [4]);
  assert.deepEqual(wall.rows.map(r => r.lost), [15, 30, 30, 30, 15, 15]);
  assert.deepEqual(utc.rows.map(r => r.lost), [15, 60, 60, 60, 90, 90]);
  assert.deepEqual([wall.conflict, wall.outside, wall.people], [6, 135, 1]);
  assert.deepEqual([utc.conflict, utc.outside, utc.people], [6, 375, 2]);
});

test('春季跳过一周的钟点，保留原场次和后续首选时刻，固定 UTC 可独立通知', () => {
  const plan = calculate(meeting({ date: '2026-03-01', time: '02:30', weeks: 3, team: [ny()] }));
  const { wall, utc } = plan;
  assert.deepEqual(wall.rows.map(r => r.at), [Date.parse('2026-03-01T07:30Z'), null, Date.parse('2026-03-15T06:30Z')]);
  assert.deepEqual(wall.rows[1].cells, []);
  assert.deepEqual([wall.unresolved, wall.outside, wall.conflict, wall.people], [1, 0, 0, 0]);
  assert.equal(wall.rows[2].cells[0].changed, true);
  assert.deepEqual(starts(utc, 0), ['02:30', '03:30', '03:30']);
  assert.equal(utc.unresolved, 0);
  assert.throws(() => notify(plan, 'wall'), /未确定/);
  assert.match(notify(plan, 'utc'), /第 2 场 · 2026-03-08 07:30 UTC/);
  const lines = csv(plan, 'wall').split('\r\n');
  assert.equal(lines.length, 4);
  assert.match(lines[2], /^"2","发起地钟点","[^"]*不存在","2026-03-08"(,""){9}$/);
});

test('首场出现两次或不存在时不可推断 UTC 锚点，只阻止受影响的场次', () => {
  for (const [date, time, count] of [['2026-11-01', '01:30', 2], ['2026-03-08', '02:30', 0]]) {
    const plan = calculate(meeting({ date, time, weeks: 3, team: [ny()] }));
    assert.equal(plan.wall.rows[0].slots.length, count);
    assert.equal(plan.wall.unresolved, 1);
    assert.equal(plan.utc.unresolved, 3);
    assert.ok(plan.utc.rows.every(r => r.at === null && r.issue && !r.cells.length));
    for (const mode of ['wall', 'utc']) assert.throws(() => notify(plan, mode), /未确定/);
  }
});

test('秋季后续重复钟点需要选择，首场已确定时 UTC 分支仍每隔 168 小时', () => {
  const spec = meeting({ date: '2026-10-25', time: '01:30', weeks: 3, team: [ny()] });
  const { wall, utc } = calculate(spec);
  assert.equal(wall.unresolved, 1);
  assert.equal(wall.rows[1].at, null);
  assert.deepEqual(wall.rows[1].slots, [Date.parse('2026-11-01T05:30Z'), Date.parse('2026-11-01T06:30Z')]);
  assert.deepEqual(gaps(utc), [168, 168]);
  assert.deepEqual(gaps(calculate({ ...spec, fold: 'earlier' }).wall), [168, 169]);
  assert.deepEqual(gaps(calculate({ ...spec, fold: 'later' }).wall), [169, 168]);
});

test('同一读数的两次会议，跨回拨时按真实经过分钟计算工作时段', () => {
  const spec = meeting({ date: '2026-11-01', time: '01:45', team: [ny({ days: [7], from: '01:00', to: '02:00' })] });
  const early = calculate({ ...spec, fold: 'earlier' });
  const late = calculate({ ...spec, fold: 'later' });
  for (const mode of ['wall', 'utc']) {
    const a = early[mode].rows[0], b = late[mode].rows[0];
    assert.equal(b.at - a.at, 3600000);
    assert.equal(range(a.cells[0]), '2026-11-01 01:45 UTC-04:00 – 01:30 UTC-05:00');
    assert.deepEqual([a.lost, b.lost], [0, 30]);
    assert.equal(b.cells[0].end.time, '02:30');
  }
  assert.match(csv(early, 'wall'), /"2026-11-01 01:45","UTC-04:00","2026-11-01 01:30","UTC-05:00","0"/);
});

test('跨春季跳时与豪勋爵岛半小时调整，逐分钟核算超界', () => {
  for (const [zone, date, time, duration, from, to, end, delta, lost] of [
    ['America/New_York', '2026-03-08', '01:45', 45, '01:30', '03:15', '03:30', 60, 15],
    ['Australia/Lord_Howe', '2026-10-04', '01:50', 30, '01:00', '02:40', '02:50', 30, 10],
    ['Australia/Lord_Howe', '2026-04-05', '01:45', 30, '01:45', '02:00', '01:45', -30, 15]
  ]) {
    const { wall } = calculate(meeting({ date, time, duration, fold: 'earlier', team: [place(zone, { from, to })] }));
    const cell = wall.rows[0].cells[0];
    assert.deepEqual([cell.end.time, cell.end.offset - cell.start.offset, cell.outside], [end, delta, lost], zone);
  }
});

test('夜班按开班日归属，周日接周一，区间左闭右开且允许 24:00 结束', () => {
  const team = [
    place('UTC', { name: '周日夜班', days: [7], from: '22:00', to: '02:00' }),
    place('UTC', { name: '周一夜班', days: [1], from: '22:00', to: '02:00' }),
    place('UTC', { name: '周日全天', days: [7] }),
    place('UTC', { name: '周一全天', days: [1] })
  ];
  for (const [date, time, duration, expected] of [
    ['2026-03-01', '21:59', 2, [1, 2, 0, 2]],
    ['2026-03-01', '23:30', 60, [0, 60, 30, 30]],
    ['2026-03-02', '01:30', 30, [0, 30, 30, 0]],
    ['2026-03-02', '01:59', 2, [1, 2, 2, 0]],
    ['2026-03-02', '22:00', 60, [60, 0, 60, 0]]
  ]) {
    const { wall } = calculate(meeting({ date, time, duration, team }));
    assert.deepEqual(wall.rows[0].cells.map(c => c.outside), expected, date + ' ' + time);
  }
});

test('跨国际日期变更线和元旦，工作日与通知、CSV 均按各地实际日期', () => {
  const plan = calculate(meeting({ date: '2026-01-01', time: '23:50', duration: 30, team: [
    place('Pacific/Kiritimati', { name: '圣诞岛', days: [4] }),
    place('Pacific/Honolulu', { name: '檀香山', days: [3, 4] }),
    place('Asia/Kathmandu', { name: '加德满都', days: [4] })
  ] }));
  assert.deepEqual(plan.wall.rows[0].cells.map(c => c.outside), [20, 0, 0]);
  const note = notify(plan, 'wall');
  assert.match(note, /第 1 场 · 2026-01-01 09:50 UTC/);
  assert.ok(note.includes('圣诞岛　2026-01-01 23:50 – 2026-01-02 00:20 UTC+14:00'));
  assert.ok(note.includes('檀香山　2025-12-31 23:50 – 2026-01-01 00:20 UTC-10:00'));
  assert.ok(note.includes('加德满都　2026-01-01 15:35 – 16:05 UTC+05:45'));
  const data = csv(plan, 'utc');
  assert.ok(data.startsWith('\uFEFF'));
  const lines = data.split('\r\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[2], '"1","UTC","已排定","2026-01-01","2026-01-01T09:50:00.000Z","2026-01-01T10:20:00.000Z","檀香山","Pacific/Honolulu","2025-12-31 23:50","UTC-10:00","2026-01-01 00:20","UTC-10:00","0"');
  assert.equal(offset(-210), 'UTC-03:30');
});

test('萨摩亚整日跳过 2011-12-30，固定 UTC 后续跨星期，通知不沿用参考日期', () => {
  const plan = calculate(meeting({ date: '2011-12-23', time: '12:00', weeks: 3,
    team: [place('Pacific/Apia', { days: [5] })] }));
  assert.equal(plan.wall.rows[1].at, null);
  assert.equal(plan.wall.rows[2].cells[0].start.date, '2012-01-06');
  assert.deepEqual(plan.utc.rows.map(r => r.cells[0].start.date), ['2011-12-23', '2011-12-31', '2012-01-07']);
  assert.deepEqual(gaps(plan.utc), [168, 168]);
  assert.deepEqual([plan.utc.conflict, plan.utc.outside, plan.utc.people], [2, 90, 1]);
  assert.ok(notify(plan, 'utc').includes('2011-12-31 12:00 – 12:45 UTC+14:00'));
});

test('CSV 转义名字内的双引号和逗号，防止带不可见前缀的公式被解释', () => {
  const names = ['销售,"上海"', '=1+1', '\u200B+1', '-1', '@A1', '＝1', '＠A1', '－2', '＋2'];
  const plan = calculate(meeting({ team: names.map(name => place('UTC', { name })) }));
  const lines = csv(plan, 'wall').split('\r\n');
  assert.equal(lines.length, names.length + 1);
  assert.ok(lines[1].includes(',"销售,""上海""","UTC",'));
  names.slice(1).forEach((name, i) => assert.ok(lines[i + 2].includes(",\"'" + name + "\",\"UTC\","), name));
  assert.equal(plan.spec.team[1].name, '=1+1');
});

test('有效边界允许闰日、跨年和最后一天结束，规范化不会修改原始工作日', () => {
  const raw = meeting({ date: '2000-02-29', weeks: 26, duration: 1,
    team: [place(' UTC ', { name: ' A ', days: [7, 2, 2, 1] })] });
  const { spec, wall } = calculate(raw);
  assert.deepEqual(spec.team[0], place('UTC', { name: 'A', days: [1, 2, 7] }));
  assert.deepEqual(raw.team[0].days, [7, 2, 2, 1]);
  assert.equal(wall.rows.length, 26);
  assert.equal(wall.rows.at(-1).when, '2000-08-22');
  const last = calculate(meeting({ date: '2050-12-31', time: '23:59', duration: 240, team: [place('Pacific/Honolulu')] }));
  assert.equal(last.wall.rows[0].cells[0].end.date, '2051-01-01');
  assert.equal(last.wall.rows[0].cells[0].end.time, '03:59');
});

test('拒绝日期溢出、无效重复选项、非整数和非法范围', () => {
  const bad = [
    { version: 0 }, { title: ' ' }, { title: 'a'.repeat(57) }, { title: 'abc\n123' }, { title: 'ab\u202Ecd' },
    { date: '2025-02-29' }, { date: '2026-04-31' }, { date: '2026-2-01' }, { date: '1999-12-31' },
    { date: '2050-12-25', weeks: 2 }, { time: '24:00' }, { time: '09:60' }, { time: '9:05' }, { time: 930 },
    { duration: '45' }, { duration: 0 }, { duration: 241 }, { duration: 1.5 }, { duration: NaN },
    { weeks: 0 }, { weeks: 27 }, { weeks: 1.25 }, { weeks: '1' }, { fold: 'first' }, { fold: undefined },
    { team: [] }, { team: null }, { team: [null] },
    { team: Array.from({ length: 11 }, (_, i) => place('UTC', { name: String(i) })) },
    { team: [place('UTC', { name: 'A' }), ny({ name: ' A' })] }
  ];
  for (const fields of bad) assert.throws(() => clean(meeting(fields)), JSON.stringify(fields));
});

test('秋季回拨时首尾均在工作窗口内，中间短暂离开仍须计入超界', () => {
  const { wall } = calculate(meeting({ date: '2026-11-01', time: '05:45', duration: 60,
    team: [place('UTC'), ny({ from: '01:30', to: '02:00', days: [7] })] }));
  const cell = wall.rows[0].cells[1];
  assert.deepEqual([cell.start.time, cell.end.time, cell.outside], ['01:45', '01:45', 30]);
  assert.deepEqual([wall.conflict, wall.outside, wall.people], [1, 30, 1]);
});

test('固定 UTC 遇秋季回拨后当地变成前一天，按实际工作日与日期计算', () => {
  const plan = calculate(meeting({ date: '2026-10-26', time: '00:15', weeks: 2, duration: 30,
    team: [ny({ days: [1] })] }));
  assert.equal(plan.wall.outside, 0);
  assert.equal(plan.utc.outside, 30);
  assert.deepEqual(plan.utc.rows[1].cells[0].start, { date: '2026-11-01', time: '23:15', day: 7, offset: -300 });
  assert.ok(notify(plan, 'utc').includes('2026-11-01 23:15 – 23:45 UTC-05:00'));
  assert.ok(csv(plan, 'utc').includes('"2026-11-01 23:15","UTC-05:00","2026-11-01 23:45","UTC-05:00","30"'));
});

test('拒绝无效时区、地点名称、工作日、跨夜窗口与时刻格式', () => {
  for (const fields of [
    { zone: '' }, { zone: undefined }, { zone: 'CST' }, { zone: '+08:00' }, { zone: 'Mars/City' },
    { name: '\tA' }, { name: 'A\u0000B' }, { name: 'a'.repeat(25) }, { name: 1 },
    { days: [] }, { days: [0] }, { days: [1, 8] }, { days: ['1'] }, { days: [2.5] }, { days: null },
    { from: '24:00' }, { from: '09:00', to: '09:00' }, { to: '24:01' }, { to: '17:00:00' }
  ]) {
    assert.throws(() => clean(meeting({ team: [place('UTC', fields)] })), JSON.stringify(fields));
  }
});
