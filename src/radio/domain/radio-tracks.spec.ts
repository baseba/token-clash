import { test } from 'node:test';
import assert from 'node:assert/strict';
import { durationsIn, isRadioTrack, RADIO_TRACK_IDS, radioTrackDuration, trackDurations } from './radio-tracks.js';

test('every radio song has a measured length, between a few seconds and a few minutes', () => {
  assert.equal(new Set(RADIO_TRACK_IDS).size, RADIO_TRACK_IDS.length);
  assert.ok(RADIO_TRACK_IDS.includes('bw/victory_gym'));
  for (const id of RADIO_TRACK_IDS) {
    const duration = radioTrackDuration(id);
    assert.ok(Number.isInteger(duration) && duration >= 5_000 && duration <= 10 * 60_000, `${id}: ${duration} ms`);
  }
});

test('a song that is not on the radio has no length: asking for it says not found instead of returning nothing', () => {
  assert.equal(isRadioTrack('bw/victory_gym'), true);
  assert.equal(isRadioTrack('removed_song'), false);
  assert.throws(() => radioTrackDuration('removed_song'), { kind: 'not-found', message: /removed_song/ });
});

test('the durations file is read as a table of milliseconds per song, and anything else stops the server with a hint', () => {
  const table = { 'bw/victory_gym': 58_253 };
  assert.equal(durationsIn(table), table);
  for (const broken of [null, [58_253], 'bw/victory_gym', { 'bw/victory_gym': '58253' }, { 'bw/victory_gym': Infinity }]) {
    assert.throws(() => durationsIn(broken), { kind: 'unavailable', message: /npm run radio/ });
  }
});

test('every song on the radio needs a positive measured length, and the hint names the ones missing', () => {
  assert.deepEqual(trackDurations(['intro', 'outro'], { intro: 60_000, outro: 90_000, extra: 1 }), new Map([['intro', 60_000], ['outro', 90_000]]));
  assert.throws(() => trackDurations(['intro', 'silent', 'outro', 'lost'], { intro: 60_000, silent: 0, outro: 90_000 }), {
    kind: 'unavailable',
    message: 'Faltan las duraciones de silent, lost en src/radio/data/radio-durations.json: corre npm run radio.',
  });
});
