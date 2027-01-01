import * as THREE from 'three';
import type { Team } from '../../../shared/shuffleboard';
import { writeLook } from '../../../shared/puppet';
import type { AvatarData } from '../components/Avatar';
import { createActor, type Actor, type Feeling, type Sight } from '../puppet/acting';
import { lookOf } from '../puppet/cast';
import { makePuppet, type Puppet } from '../puppet/puppet';
import { inGame } from '../puppet/sewing';
import { toward } from '../studio/parts';
import { CROWD_LAYER } from './crowd';
import { FAR, TEAM_COLORS } from './places';
import type { Watching } from './watcher';

// The puppets of the two players watch from behind the far end, on both sides of the bowl. The one whose turn it is has gone to
// the other end to throw, and is back as soon as the weight is on its way.

const SCALE = 0.98;
const SIDE = 2.16;
const BASE = -0.86;
const PLACE = FAR - 1.5;
// So deep that nothing shows behind the table
const AWAY = 2.7;
// The camera is above them
const TILT = 0.14;

interface Fan {
  who: string;
  puppet: Puppet;
  actor: Actor;
  // How far down it is (0–1), and the hop of joy
  gone: number;
  phase: number;
  glad: number;
}

// A scarf in the colour of the weights of the player
function scarf(color: string, { chest, head }: Puppet) {
  const wool = new THREE.MeshStandardMaterial({ color, roughness: 0.95 });
  const all = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.085, 12, 36), wool);
  ring.rotation.x = Math.PI / 2 - 0.12;
  ring.scale.set(1, 0.92, 1.15);
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.3, 6, 12), wool);
  tail.scale.z = 0.5;
  tail.position.set(0.16, -0.24, 0.34);
  tail.rotation.set(-0.16, 0, 0.16);
  all.add(ring, tail);
  all.position.y = Math.min(chest + 0.27, head.position.y - 0.5);
  return all;
}

export function createFans(scene: THREE.Scene, calm: boolean) {
  const fans: [Fan | null, Fan | null] = [null, null];
  let throwing: Team | null = null;
  let won: Team | null = null;
  const both = () => fans.filter(fan => fan !== null);
  const sideOf = (team: Team) => (team === me ? -1 : 1);
  let me: Team = 0;

  function remove(team: Team) {
    const fan = fans[team];
    if (!fan) return;
    scene.remove(fan.puppet.group);
    fan.puppet.group.traverse(part => { if (part instanceof THREE.Mesh && !(part instanceof THREE.SkinnedMesh)) { (part.geometry as THREE.BufferGeometry).dispose(); (part.material as THREE.Material).dispose(); } });
    fan.puppet.dispose();
    fans[team] = null;
  }
  function add(team: Team, who: AvatarData) {
    const look = lookOf(who);
    const code = `${who.userId} ${writeLook(look)}`;
    if (fans[team]?.who === code) return;
    remove(team);
    const puppet = makePuppet(look, { pose: 'cards', quality: inGame() });
    const { group } = puppet;
    group.add(scarf(TEAM_COLORS[team], puppet));
    group.scale.setScalar(SCALE);
    // The picture from above shows only the table
    group.traverse(part => part.layers.set(CROWD_LAYER));
    scene.add(group);
    fans[team] = { who: code, puppet, actor: createActor(puppet, { calm, tilt: TILT }), gone: 0, phase: Math.random() * 6, glad: 0 };
  }

  const at = new THREE.Vector3();
  return {
    // The own puppet is on the left, as in the score
    show(players: readonly [AvatarData, AvatarData], own: Team) {
      me = own;
      add(0, players[0]);
      add(1, players[1]);
    },
    // Who has gone to throw
    throws(team: Team | null) { throwing = team; },
    feel(team: Team, feeling: Feeling, seconds = 2.4) {
      const fan = fans[team];
      fan?.actor.flash(feeling, seconds, Math.random() * 0.2);
      if (feeling === 'glad' && fan) { fan.glad = seconds * 0.7; fan.actor.play('clap', 0.3); }
      if (feeling === 'sad' && Math.random() < 0.5) fan?.actor.play('shrug', 0.5);
    },
    // Both of them, for example when weights hit each other
    gasp() { for (const fan of both()) if (Math.random() < 0.7) fan.actor.flash('wow', 1.1, Math.random() * 0.2); },
    win(team: Team) {
      throwing = null;
      won = team;
      fans.forEach((fan, i) => { fan?.actor.cheer(i === team); fan?.actor.feel(i === team ? 'glad' : 'sad'); });
    },
    still() {
      won = null;
      throwing = null;
      for (const fan of both()) { fan.actor.cheer(false); fan.actor.feel('plain'); fan.glad = 0; }
    },
    update({ dt, now, look, tense }: Watching, eye: THREE.Vector3) {
      fans.forEach((fan, team) => {
        if (!fan) return;
        const { puppet: { group }, actor } = fan;
        const side = sideOf(team as Team);
        const goal = throwing === team ? 1 : 0;
        fan.gone = calm ? goal : toward(fan.gone, goal, goal ? 7 : 9, dt);
        group.visible = fan.gone < 0.97;
        if (!group.visible) return;
        fan.glad = Math.max(0, fan.glad - dt);
        const hops = !calm && (won === team || fan.glad > 0) ? Math.abs(Math.sin((now / 1000) * 7 + fan.phase)) * 0.22 : 0;
        const friend = fans[1 - team];
        const sights: Sight[] = [{ at: at.set(0, 0.7, PLACE + 0.9).clone(), kind: 'puppet' }, { at: eye.clone(), kind: 'player' }];
        if (friend && throwing !== 1 - team) sights.push({ at: new THREE.Vector3(-side * SIDE, 0.9, PLACE), kind: 'puppet' });
        if (won === null) actor.feel(tense > 0.4 ? 'tense' : 'plain');
        actor.lookAt(look ?? (won === null ? at.set(0, 0, PLACE + 9) : eye), sights);
        actor.update(now / 1000, dt);
        group.position.set(side * SIDE, BASE + hops - fan.gone * AWAY, PLACE);
        // They lean over to see better when it is exciting
        group.rotation.set(actor.lean + tense * 0.1, -side * 0.16 + actor.turn, actor.sway, 'YXZ');
      });
    },
    dispose() { remove(0); remove(1); },
  };
}
