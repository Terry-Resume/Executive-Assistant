import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueIn, findFollowUps } from '../src/followups.ts';

const PEOPLE = ['Marisol Quade', 'Anselm Park', 'Wren Calder'];
const MONDAY = new Date(2026, 11, 21);

test('finds an owner-to-verb follow-up and rewrites it as a task', () => {
  const [f] = findFollowUps('- Marisol to confirm ten outside playtesters', PEOPLE, MONDAY);
  assert.equal(f.task, 'Confirm ten outside playtesters');
  assert.equal(f.owner, 'Marisol Quade');
  assert.equal(f.confidence, 'medium');
  assert.match(f.source, /Marisol to confirm/);
});
test('skips statements that are not actions', () => {
  assert.equal(findFollowUps('- Anselm is the single point of failure on the boss fight', PEOPLE, MONDAY).length, 0);
});
test('owner, action and date together give high confidence', () => {
  const [f] = findFollowUps('Anselm will send the build notes by Friday.', PEOPLE, MONDAY);
  assert.equal(f.confidence, 'high');
  assert.equal(f.dueDate, '2026-12-25');
  assert.deepEqual(f.reasons, ['says “will”', 'names Anselm, matched to Anselm Park', 'mentions Friday']);
});
test('an unowned, undated action is low confidence', () => {
  const [f] = findFollowUps('TODO: tidy the press kit', PEOPLE, MONDAY);
  assert.equal(f.confidence, 'low');
  assert.equal(f.owner, '');
});
test('a month and day already past rolls to next year', () => {
  assert.equal(dueIn('ship by Jan 9', MONDAY)?.[0], '2027-01-09');
});
