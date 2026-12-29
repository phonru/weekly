'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { local, resolve, addWeeks } = require('../time.js');

const ny = 'America/New_York';
const london = 'Europe/London';
const lordHowe = 'Australia/Lord_Howe';
const utc = stamp => Date.parse(stamp + ':00Z');

test('New York 09:00 shifts twice in London during March 2026', () => {
  const dates = ['2026-03-02', '2026-03-09', '2026-03-16', '2026-03-23', '2026-03-30'];
  const first = utc('2026-03-02T14:00');
  const times = dates.map((date, i) => {
    assert.equal(addWeeks(dates[0], i), date);
    const fixed = first + i * 168 * 3600000;
    const [meeting] = resolve(ny, date, '09:00');
    assert.equal(meeting, utc(date + (i ? 'T13:00' : 'T14:00')));
    return [local(london, meeting).time, local(london, fixed).time];
  });
  assert.deepEqual(times, [
    ['14:00', '14:00'], ['13:00', '14:00'], ['13:00', '14:00'],
    ['13:00', '14:00'], ['14:00', '15:00']
  ]);
});

test('spring gaps have no possible instant, including a half-hour gap', () => {
  for (const [zone, date, start, last, end, instant] of [
    [ny, '2024-03-10', '02:00', '02:59', '03:00', '2024-03-10T07:00'],
    [london, '2024-03-31', '01:00', '01:59', '02:00', '2024-03-31T01:00'],
    [lordHowe, '2024-10-06', '02:00', '02:29', '02:30', '2024-10-05T15:30']
  ]) {
    assert.deepEqual(resolve(zone, date, start), [], zone);
    assert.deepEqual(resolve(zone, date, last), [], zone);
    assert.deepEqual(resolve(zone, date, end), [utc(instant)], zone);
  }
});

test('both possible instants are ordered and round-trip with distinct offsets', () => {
  for (const [zone, date, time, a, b, offsets] of [
    [ny, '2024-11-03', '01:30', '2024-11-03T05:30', '2024-11-03T06:30', [-240, -300]],
    [london, '2024-10-27', '01:30', '2024-10-27T00:30', '2024-10-27T01:30', [60, 0]],
    [lordHowe, '2024-04-07', '01:45', '2024-04-06T14:45', '2024-04-06T15:15', [660, 630]]
  ]) {
    const instants = resolve(zone, date, time);
    assert.deepEqual(instants, [utc(a), utc(b)], zone);
    instants.forEach((ms, i) => {
      assert.deepEqual(local(zone, ms), { date, time, offset: offsets[i], day: 7 }, zone);
    });
  }
});

test('midnight, fractional offsets and opposite dates across the date line', () => {
  for (const [zone, stamp, date, time, day, offset] of [
    ['Asia/Kathmandu', '2023-12-31T18:15', '2024-01-01', '00:00', 1, 345],
    ['Asia/Kolkata', '2023-12-31T18:15', '2023-12-31', '23:45', 7, 330],
    ['Pacific/Honolulu', '2024-01-01T00:15', '2023-12-31', '14:15', 7, -600],
    ['Pacific/Kiritimati', '2024-01-01T00:15', '2024-01-01', '14:15', 1, 840]
  ]) {
    assert.deepEqual(local(zone, utc(stamp)), { date, time, day, offset }, zone);
    assert.deepEqual(resolve(zone, date, time), [utc(stamp)], zone);
  }
});

test('weekly arithmetic preserves leap dates and year boundaries', () => {
  assert.equal(addWeeks('2000-02-22', 1), '2000-02-29');
  assert.equal(addWeeks('2024-02-29', 1), '2024-03-07');
  assert.equal(addWeeks('2049-12-31', 1), '2050-01-07');
  assert.equal(addWeeks('2050-01-07', -1), '2049-12-31');
});

test('Apia skipped an entire calendar day in 2011', () => {
  const zone = 'Pacific/Apia';
  assert.deepEqual(resolve(zone, '2011-12-30', '12:00'), []);
  const midnight = utc('2011-12-30T10:00');
  assert.deepEqual(local(zone, midnight - 1),
    { date: '2011-12-29', time: '23:59', day: 4, offset: -600 });
  assert.deepEqual(local(zone, midnight),
    { date: '2011-12-31', time: '00:00', day: 6, offset: 840 });
});

test('reject invalid inputs instead of silently normalizing dates and times', () => {
  assert.throws(() => local('Missing/Zone', utc('2024-01-01T12:00')));
  assert.throws(() => local(undefined, utc('2024-01-01T12:00')));
  assert.throws(() => local(ny, NaN));
  assert.throws(() => resolve('Missing/Zone', '2026-01-02', '09:00'));
  assert.throws(() => resolve(ny, '2023-02-29', '09:00'));
  assert.throws(() => resolve(ny, '2024-02-29', '24:00'));
  assert.throws(() => resolve(ny, '2024-02-29', '12:60'));
  assert.throws(() => addWeeks('2024-04-31', 1));
  assert.throws(() => addWeeks('2024-01-01', 1.5));
  assert.throws(() => addWeeks('2000-01-01', -1));
  assert.throws(() => addWeeks('2050-12-31', 1));
});
