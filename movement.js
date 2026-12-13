// Ground-plane motion with a bounded acceleration, in world units / second².
// Integrate the accelerating part and any remaining cruise time separately.
export function moveTowardsVelocity(position, velocity, target, acceleration, dt) {
  const dx = target.x - velocity.x, dz = target.z - velocity.z;
  const difference = Math.hypot(dx, dz);
  const rampTime = Math.min(dt, difference / acceleration);
  const fraction = difference > 0 ? Math.min(1, acceleration * dt / difference) : 1;
  const nextX = velocity.x + dx * fraction, nextZ = velocity.z + dz * fraction;
  position.x += (velocity.x + nextX) * 0.5 * rampTime + nextX * (dt - rampTime);
  position.z += (velocity.z + nextZ) * 0.5 * rampTime + nextZ * (dt - rampTime);
  velocity.x = nextX;
  velocity.z = nextZ;
}

export function turnTowards(current, target, maxStep) {
  const delta = Math.atan2(Math.sin(target - current), Math.cos(target - current));
  return current + Math.max(-maxStep, Math.min(maxStep, delta));
}

// Radial dead zone remapped to 0…1, so a light stick push means a slow walk.
export function stickInput(x, y, deadZone = 0.2) {
  const length = Math.hypot(x, y);
  if (length <= deadZone) return [0, 0];
  const scale = (Math.min(length, 1) - deadZone) / ((1 - deadZone) * length);
  return [x * scale, y * scale];
}
