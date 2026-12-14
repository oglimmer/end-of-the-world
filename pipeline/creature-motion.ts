import type { Document } from '@gltf-transform/core';

function smooth(a: number, b: number, v: number) {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// These two unrigged Tripo meshes face +X, with +Y up, longest dimension 1.
// Bake the motion after simplification, before quantization. The game can then
// use the same AnimationMixer for these creatures as for the walking bipeds.
export function addCreatureMotion(doc: Document, id: string) {
  if (id !== 'spitter' && id !== 'skitter') return;
  const flying = id === 'spitter';
  const root = doc.getRoot();
  const node = root.listNodes().find((n) => n.getMesh())!;
  const mesh = node.getMesh()!;
  const buffer = root.listBuffers()[0];
  const scalar = (data: number[]) =>
    doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(new Float32Array(data));
  const vector = (data: Float32Array) =>
    doc.createAccessor().setBuffer(buffer).setType('VEC3').setArray(data);

  for (const prim of mesh.listPrimitives()) {
    const positions = prim.getAttribute('POSITION')!;
    const normals = prim.getAttribute('NORMAL')!;
    // A wing beat has two extremes. Feet also need two independent
    // lift poses, so each foot returns forward in the air and plants on the way back.
    for (const pose of flying ? [1, -1] : [1, -1, 2, -2]) {
      const side = Math.sign(pose);
      const delta = new Float32Array(positions.getCount() * 3);
      const normalDelta = new Float32Array(delta.length);
      for (let i = 0; i < positions.getCount(); i++) {
        const [x, y, z] = positions.getElement(i, [0, 0, 0]);
        if (flying) {
          // Rotate each wing around its shoulder. Blend the root into the
          // torso, leaving the ears, head and eyes stationary.
          const angle = side * Math.sign(z) * 0.67 * smooth(0.165, 0.235, Math.abs(z));
          const c = Math.cos(angle) - 1,
            s = Math.sin(angle);
          const dz = z - Math.sign(z) * 0.155;
          delta.set([0, c * y + s * dz, c * dz - s * y], i * 3);
          const [, ny, nz] = normals.getElement(i, [0, 0, 0]);
          normalDelta.set([0, c * ny + s * nz, c * nz - s * ny], i * 3);
        } else {
          // Alternate the four rows of feet on opposite sides. The ramp
          // limits motion at the hips and keeps the head out of the stride.
          const flex = smooth(-0.2, -0.46, y);
          const group = (x < -0.2 || (x > 0 && x < 0.21) ? 1 : -1) * Math.sign(z);
          if (Math.abs(pose) === 1) delta[i * 3] = 0.072 * group * side * flex;
          else if (group === side) delta[i * 3 + 1] = 0.065 * flex;
        }
      }
      const target = doc.createPrimitiveTarget().setAttribute('POSITION', vector(delta));
      if (flying) target.setAttribute('NORMAL', vector(normalDelta));
      prim.addTarget(target);
    }
  }
  mesh.setWeights(flying ? [0, 0] : [0, 0, 0, 0]);
  const times: number[] = [],
    weights: number[] = [];
  for (let i = 0; i <= 16; i++) {
    const phase = i / 16;
    const value = Math.sin(2 * Math.PI * phase);
    times.push(phase * (flying ? 0.42 : 0.26));
    weights.push(Math.max(0, value), Math.max(0, -value));
    if (!flying) {
      const lift = Math.cos(2 * Math.PI * phase);
      weights.push(Math.max(0, lift), Math.max(0, -lift));
    }
  }
  const sampler = doc.createAnimationSampler().setInput(scalar(times)).setOutput(scalar(weights));
  const channel = doc
    .createAnimationChannel()
    .setTargetNode(node)
    .setTargetPath('weights')
    .setSampler(sampler);
  doc
    .createAnimation(flying ? 'fly' : 'scuttle')
    .addSampler(sampler)
    .addChannel(channel);
}
