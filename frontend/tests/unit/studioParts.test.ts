import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { roundPatch } from '../../src/studio/parts';

describe('the round picture on a ball', () => {
  const [BALL, SIZE] = [0.37, 0.31];
  const patch = roundPatch(BALL, SIZE);

  it('is in front of the ball everywhere, so nothing of the picture is hidden', () => {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL, 32, 22));
    const picture = new THREE.Mesh(patch, new THREE.MeshBasicMaterial());
    for (const x of [-0.25, -0.12, 0, 0.12, 0.25]) for (const y of [-0.15, 0, 0.15]) {
      const seen = new THREE.Raycaster(new THREE.Vector3(x, y, 5), new THREE.Vector3(0, 0, -1)).intersectObjects([ball, picture]);
      expect(seen[0]?.object, `${x}, ${y}`).toBe(picture);
      // The part of the picture that is seen there
      expect(seen[0]!.uv!.x).toBeCloseTo(x / SIZE / 2 + 0.5, 2);
      expect(seen[0]!.uv!.y).toBeCloseTo(y / SIZE / 2 + 0.5, 2);
    }
  });

  it('ends where the picture ends', () => {
    patch.computeBoundingBox();
    expect(patch.boundingBox!.max.x).toBeCloseTo(SIZE, 2);
    expect(Math.max(...Array.from(patch.attributes.uv!.array))).toBeCloseTo(1, 2);
  });
});
