import test from 'node:test';
import assert from 'node:assert/strict';
import { moveTowardsVelocity, turnTowards, stickInput } from './movement.js';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≈ ${expected}`);

test('acceleration and braking cover the same distance at different frame rates', () => {
  for (const hz of [20, 30, 60, 120, 144]) {
    const position = { x: 0, z: 0 }, velocity = { x: 0, z: 0 };
    for (let i = 0; i < hz; i++) moveTowardsVelocity(position, velocity, { x: 6, z: 0 }, 36, 1 / hz);
    near(velocity.x, 6);
    near(position.x, 5.5);
    for (let i = 0; i < hz; i++) moveTowardsVelocity(position, velocity, { x: 0, z: 0 }, 48, 1 / hz);
    near(velocity.x, 0);
    near(position.x, 5.875);
    near(position.z, 0);
  }
});

test('reversing direction brakes through zero with bounded acceleration', () => {
  const position = { x: 0, z: 0 }, velocity = { x: 6, z: 0 };
  const target = { x: -6, z: 0 };
  moveTowardsVelocity(position, velocity, target, 48, 0.125);
  near(velocity.x, 0);
  near(position.x, 0.375);
  moveTowardsVelocity(position, velocity, target, 36, 1 / 6);
  near(velocity.x, -6);
  near(position.x, -0.125);
});

test('diagonal velocity obeys the same acceleration and speed limit', () => {
  const position = { x: 0, z: 0 }, velocity = { x: 0, z: 0 };
  const target = { x: 6 * Math.SQRT1_2, z: 6 * Math.SQRT1_2 };
  moveTowardsVelocity(position, velocity, target, 36, 1 / 60);
  near(Math.hypot(velocity.x, velocity.z), 0.6);
  moveTowardsVelocity(position, velocity, target, 36, 1);
  near(Math.hypot(velocity.x, velocity.z), 6);
});

test('analog dead zone is continuous and diagonal stick input is capped', () => {
  assert.deepEqual(stickInput(0, 0), [0, 0]);
  assert.deepEqual(stickInput(0.2, 0), [0, 0]);
  near(stickInput(0.6, 0)[0], 0.5);
  assert.ok(stickInput(0.20001, 0)[0] < 0.0001);
  near(Math.hypot(...stickInput(1, 1)), 1);
});

test('turning crosses the angle boundary by the shortest route without overshoot', () => {
  near(turnTowards(Math.PI - 0.01, -Math.PI + 0.01, 0.1), Math.PI + 0.01);
  near(turnTowards(0, 2, 0.1), 0.1);
  near(turnTowards(0, -2, 0.1), -0.1);
  near(turnTowards(0, 0.05, 0.1), 0.05);
});
