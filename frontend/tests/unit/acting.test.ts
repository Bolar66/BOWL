import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOOK, writeLook, type Look } from '../../../shared/puppet';
import { createActor, type Gesture } from '../../src/puppet/acting';
import { lookOf } from '../../src/puppet/cast';
import { makePuppet } from '../../src/puppet/puppet';
import { POCKET } from '../../src/puppet/sewing';

// jsdom cannot draw. The pattern of the knitting is drawn into nothing.
beforeAll(() => {
  const nothing: unknown = new Proxy(() => nothing, { get: () => nothing, set: () => true });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(nothing as never);
});

function onStage(look: Partial<Look> = {}, calm = false) {
  const puppet = makePuppet({ ...DEFAULT_LOOK, ...look }, { pose: 'cards', quality: POCKET });
  const actor = createActor(puppet, { calm });
  let t = 0;
  // each: looks at the puppet after every picture
  const wait = (seconds: number, each = () => {}) => { for (let left = seconds; left > 0; left -= 1 / 60) { t += 1 / 60; actor.update(t, 1 / 60); each(); } };
  const { arms, eyes, lips } = puppet.joints;
  return { puppet, actor, wait, arms, eyes, lips };
}

describe('the acting of a puppet', () => {
  it.each(['slap', 'throw', 'take', 'push', 'knock', 'fold', 'buzz', 'wave', 'clap', 'think', 'scratch', 'shrug'] as Gesture[])('the hand comes back after the gesture: %s', gesture => {
    const { actor, wait, arms } = onStage();
    const [{ hand }] = arms as [typeof arms[number]];
    actor.play(gesture);
    let most = 0;
    wait(3.2, () => { most = Math.max(most, hand.bone.position.distanceTo(hand.rest)); });
    expect(most).toBeGreaterThan(0.08);
    wait(0.6);
    expect(actor.busy).toBe(false);
    expect(hand.bone.position.distanceTo(hand.rest)).toBeLessThan(0.03);
  });

  // The arm must not stretch, however short or wide the puppet is
  it('the bones of the arm keep their length', () => {
    for (const look of [{}, { height: -5, width: 5 }, { height: 5, width: -5 }]) {
      const { actor, wait, arms } = onStage(look);
      actor.play('push');
      wait(1.2, () => {
        for (const { shoulder, elbow, hand } of arms) {
          expect(elbow.bone.position.distanceTo(shoulder.bone.position)).toBeCloseTo(elbow.rest.distanceTo(shoulder.rest), 2);
          expect(hand.bone.position.distanceTo(elbow.bone.position)).toBeCloseTo(hand.rest.distanceTo(elbow.rest), 2);
        }
      });
    }
  });

  it('raises both hands from joy, and opens its mouth', () => {
    const { actor, wait, arms, lips } = onStage();
    actor.feel('glad');
    actor.cheer(true);
    wait(1);
    for (const { hand } of arms) expect(hand.bone.position.y).toBeGreaterThan(hand.rest.y + 0.3);
    expect(lips.bone.scale.y).toBeGreaterThan(1.2);
    actor.cheer(false);
    wait(1.5);
    expect(actor.busy).toBe(false);
  });

  it('a feeling can last only for a moment', () => {
    const { actor, wait, lips } = onStage();
    actor.flash('sad', 1);
    wait(0.8);
    expect(lips.bone.scale.y).toBeLessThan(0.5);
    wait(1);
    expect(lips.bone.scale.y).toBeGreaterThan(0.55);
  });

  it('turns its head towards what it looks at', () => {
    const { actor, wait, puppet } = onStage({}, true);
    for (const side of [-1, 1]) {
      actor.lookAt(new THREE.Vector3(side * 3, 1.3, 3));
      wait(2);
      expect(Math.sign(puppet.head.rotation.y)).toBe(side);
    }
  });

  it('blinks now and then, and keeps its eyes closed when it is asleep', () => {
    const { actor, wait, eyes } = onStage();
    const lids = eyes[0]!.lids!;
    let [shut, open] = [0, 0];
    wait(12, () => { if (lids.shut > 0.9) shut += 1; else if (lids.shut < 0.3) open += 1; });
    expect(shut).toBeGreaterThan(2);
    expect(open).toBeGreaterThan(shut * 5);
    actor.feel('asleep');
    wait(1);
    expect(lids.shut).toBeGreaterThan(0.95);
  });

  // To stare at the player all the time is what made the puppets frightening
  it.each([true, false])('meets the eyes of the player only for a moment, calm: %s', calm => {
    const { actor, wait, puppet } = onStage({}, calm);
    const player = new THREE.Vector3(3, 1.6, 3);
    actor.lookAt(new THREE.Vector3(-3, 1.3, 3), [{ at: player, kind: 'player' }]);
    let [met, longest, now] = [0, 0, 0];
    wait(60, () => { if (puppet.head.rotation.y > 0.15) { met += 1; now += 1; longest = Math.max(longest, now); } else now = 0; });
    expect(met).toBeGreaterThan(30);
    expect(longest / 60).toBeLessThan(2.5);
    expect(met / 60 / 60).toBeLessThan(0.5);
  });

  it('has small habits when nothing happens, but not for a player who does not want movement', () => {
    for (const calm of [false, true]) {
      const { wait, arms: [{ hand }] } = onStage({}, calm) as ReturnType<typeof onStage> & { arms: [ReturnType<typeof onStage>['arms'][number]] };
      let most = 0;
      wait(40, () => { most = Math.max(most, hand.bone.position.distanceTo(hand.rest)); });
      if (calm) expect(most).toBeLessThan(0.001); else expect(most).toBeGreaterThan(0.05);
    }
  });

  it('the body stays still for a player who does not want movement, but the face shows how it goes', () => {
    const { actor, wait, arms, puppet, lips } = onStage({}, true);
    actor.play('slap');
    wait(5);
    expect(actor.busy).toBe(false);
    expect(arms[0]!.hand.bone.position.distanceTo(arms[0]!.hand.rest)).toBeLessThan(0.001);
    expect([actor.sway, actor.turn, actor.lean, puppet.body.scale.y]).toEqual([0, 0, 0, 1]);
    actor.feel('glad');
    actor.cheer(true);
    wait(0.6);
    expect(arms[0]!.hand.bone.position.y).toBeGreaterThan(arms[0]!.hand.rest.y + 0.3);
    expect(lips.bone.scale.y).toBeGreaterThan(1.2);
  });
});

describe('who gets which puppet', () => {
  it('a player gets their own one', () => {
    const own: Look = { ...DEFAULT_LOOK, hat: 'crown', skin: '#8FC7A6' };
    expect(lookOf({ userId: 7, puppet: writeLook(own) })).toEqual(own);
  });

  it('the others get a ready one, always the same, and those at one table look different', () => {
    expect(lookOf({ userId: 41 })).toEqual(lookOf({ userId: 41, puppet: null }));
    const bots = [-1, -2, -3, -4, -5].map(userId => JSON.stringify(lookOf({ userId })));
    expect(new Set(bots).size).toBe(5);
  });

  it('every ready puppet can be saved', () => {
    for (let id = 0; id < 100; id++) expect(writeLook(lookOf({ userId: id }))).toHaveLength(24);
  });
});
