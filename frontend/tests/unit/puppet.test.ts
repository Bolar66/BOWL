import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CHOICES, DEFAULT_LOOK, SIZES, type Look } from '../../../shared/puppet';
import { surprise } from '../../src/components/puppet/parts';
import { makePuppet } from '../../src/puppet/puppet';
import { POCKET, TABLE } from '../../src/puppet/sewing';

// jsdom cannot draw. The pattern of the knitting is drawn into nothing.
beforeAll(() => {
  const nothing: unknown = new Proxy(() => nothing, { get: () => nothing, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(nothing as never);
});

const meshes = (part: THREE.Object3D) => { const all: THREE.Mesh[] = []; part.traverse(o => { if (o instanceof THREE.Mesh) all.push(o); }); return all; };
const make = (look: Partial<Look>, pose: 'wave' | 'cards' = 'wave', quality = TABLE) => makePuppet({ ...DEFAULT_LOOK, ...look }, { pose, quality });

describe('the puppet', () => {
  // One broken number would make the whole puppet disappear
  it.each(Object.entries(CHOICES))('can be sewn with every choice of its part: %s', (part, choices) => {
    for (const choice of choices) {
      const puppet = make({ [part]: choice }, 'wave', POCKET);
      for (const { geometry } of meshes(puppet.group)) {
        for (const name of ['position', 'normal']) expect([...geometry.attributes[name]!.array].every(Number.isFinite), `${choice} ${name}`).toBe(true);
      }
      puppet.dispose();
    }
  }, 20_000);

  it('stands on its feet, whatever its size is', () => {
    for (const size of SIZES) for (const value of [-5, 5]) {
      const puppet = make({ [size]: value, hat: 'wizard' });
      const { min, max } = new THREE.Box3().setFromObject(puppet.group);
      expect(min.y).toBeGreaterThan(-0.02);
      expect(min.y).toBeLessThan(0.05);
      expect(puppet.tall).toBeCloseTo(max.y, 1);
    }
    expect(make({ height: 5 }).tall).toBeGreaterThan(make({}).tall + 0.4);
    expect(make({ height: -5 }).tall).toBeLessThan(make({}).tall - 0.2);
  });

  it('has only the top of its trousers at a card table', () => {
    expect(meshes(make({}, 'cards').group).reduce((sum, { geometry }) => sum + geometry.index!.count, 0)).toBeLessThan(meshes(make({}).group).reduce((sum, { geometry }) => sum + geometry.index!.count, 0));
    expect(new THREE.Box3().setFromObject(make({}, 'cards').group).min.y).toBeGreaterThan(0.05);
  });

  it('is light enough for six players around a table', () => {
    for (let i = 0; i < 10; i++) {
      const puppet = make(surprise());
      const all = meshes(puppet.group);
      expect(all.length).toBeLessThanOrEqual(12);
      expect(all.reduce((sum, { geometry }) => sum + geometry.index!.count / 3, 0)).toBeLessThan(130_000);
      puppet.dispose();
    }
  });
});
