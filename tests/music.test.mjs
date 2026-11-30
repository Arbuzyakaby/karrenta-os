import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tracks, chordAt, degreeNote, noteHz } from '../web/apps/music.js';

test('5.2: every track is real music — its own key, tempo and changing chords, not one held chord', () => {
  assert.equal(noteHz(69), 440);
  for (const track of tracks) {
    assert.ok(track.bpm >= 50 && track.bpm <= 120, track.title);
    const chords = new Set(Array.from({ length: track.chords.length * 2 }, (_, bar) => chordAt(track, bar).join()));
    assert.ok(chords.size >= 3, `${track.title}: the harmony moves`);
    for (let bar = 0; bar < 8; bar++) {
      const chord = chordAt(track, bar);
      assert.equal(chord.length, 4);
      assert.ok(chord.every((n, i) => i === 0 || n > chord[i - 1]), 'chord notes go up');
    }
  }
  assert.equal(degreeNote({ root: 60, scale: 'major' }, 7), 72, 'the eighth degree is an octave up');
  assert.equal(degreeNote({ root: 60, scale: 'minor' }, 2), 63, 'minor third');
});
