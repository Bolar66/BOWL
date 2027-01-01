import * as THREE from 'three';
import { TABLE } from '../../../shared/shuffleboard';
import { glide } from '../studio/parts';
import type { Hud } from './hud';
import { clamp, GUTTER, soft, START } from './places';

// Where the game is looked at from

export type View = 'hello' | 'throw' | 'follow' | 'end' | 'replay' | 'win';

interface Place { x: number; y: number }
// A weight creeps towards the edge. dive: the camera comes down to the edge with it.
export interface Drama { star: Place & { vx: number; vy: number; state: string }; dive: boolean; on: boolean; pace: number }
export interface Replay { side: number; x: number; y: number; wide: number; steps: number; end: number; stars: Place[]; skip: boolean }

// What the camera follows
export interface Cue {
  live: Place | null;
  drama: Drama | null;
  near: (Place & { dive: boolean }) | null;
  replay: Replay | null;
  // Somebody has already thrown in this round
  started: boolean;
  shake: number;
  kick: number;
}

const { end: END } = TABLE;
const LOW_HEIGHT = 500;

export function createCamera(hud: Hud, cue: Cue, calm: boolean) {
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 90);
  let [width, height, tall, low] = [1, 1, true, false];
  let view: View = 'throw';
  // The picture of a throw: how far back it is taken from, and how high
  let [base, rise, lens] = [2.1, 1, 40];
  // The camera has come to the far end behind the weight, and how deep it has dived to the edge (0–1)
  let arrived = false;
  let dive = 0;
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const eyeGoal = new THREE.Vector3();
  const aimGoal = new THREE.Vector3();
  const eyeNear = new THREE.Vector3();
  const aimNear = new THREE.Vector3();
  const eyeSpeed = new THREE.Vector3();
  const aimSpeed = new THREE.Vector3();
  const point = new THREE.Vector3();

  // Down at the edge, with the bowl holding its breath behind the weight. On a narrow screen the weight stays in the picture.
  function atEdge({ x, y }: Place) {
    const back = tall ? 3.9 : 3.1;
    const z = back - clamp(y, END - 2.6, END);
    const from = clamp(x * 1.25, -1.9, 1.9);
    const aside = tall ? Math.sign(x) * Math.min(Math.abs(x) * 0.3, 0.13) : x * 0.45;
    eyeNear.set(from, 1.3, z);
    aimNear.set(from + ((x - aside - from) * (END + 0.6 + z)) / back, 0.22, -END - 0.6);
  }
  function behindThrower({ x, y }: Place) {
    const [up, back, ahead] = tall ? [8.6, 8.2, 6.2] : low ? [5.2, 5.6, 6] : [6.6, 7.3, 5.4];
    eyeGoal.set(x, up * rise, -y + back);
    aimGoal.set(x, 0, -y - ahead);
  }
  // From the side. It follows the weights that fly, and steps back when they go apart.
  function beside({ side, x, y, wide }: Replay) {
    const near = Math.min(y, END - 0.6);
    eyeGoal.set(side * (1.75 + wide * 0.3), 1.3 + wide * 0.9, -near + 3.5 + wide * (tall ? 2 : 1));
    aimGoal.set(x * (tall ? 0.95 : 0.7), 0.15, -near - 0.4);
  }

  function setGoals() {
    const { live, drama, near, replay } = cue;
    if (view === 'follow' && (!live || live.y > END - 9)) arrived = true;
    // The dive follows the weight and not the clock, so the camera comes down in one sweep
    dive = view !== 'follow' ? 0 : near ? 1 : drama?.dive ? soft((drama.star.y - (END - 9)) / 6.8) : 0;
    const atEnd = view === 'end' || (view === 'follow' && arrived && !drama?.dive && !near?.dive);
    if (view === 'hello') { eyeGoal.set(0, 2.2, -END + (tall ? 9.4 : 6.5)); aimGoal.set(0, 0.7, -END - 2); }
    else if (view === 'win') { eyeGoal.set(0, tall ? 2.9 : 2.6, -END + (tall ? 8.6 : 5.2)); aimGoal.set(0, tall || low ? -0.9 : -1.5, -END - 2.6); }
    else if (view === 'replay' && replay) beside(replay);
    else if (atEnd) { eyeGoal.set(0, tall ? 8.3 : 6, -END + (tall ? 7.9 : 6.6)); aimGoal.set(0, 0, -END + (tall ? 1.15 : 0.75)); }
    else behindThrower(view === 'follow' && live ? { x: live.x * 0.3, y: live.y } : { x: 0, y: base });
    if (dive > 0) {
      atEdge(near ?? drama!.star);
      eyeGoal.lerp(eyeNear, dive);
      aimGoal.lerp(aimNear, dive);
    }
    hud.set({ above: view === 'throw' || (view === 'follow' && !atEnd && dive < 0.02), middle: view === 'throw', near: dive > 0.3 });
  }
  const showGoals = () => { camera.position.copy(eyeGoal); camera.lookAt(aimGoal); camera.updateMatrixWorld(); };
  function jump() {
    setGoals();
    eye.copy(eyeGoal);
    aim.copy(aimGoal);
    eyeSpeed.set(0, 0, 0);
    aimSpeed.set(0, 0, 0);
  }

  // How long the camera takes to its place, in seconds. 0 = it is there at once.
  function gliding() {
    if (calm || view === 'replay') return 0;
    if (view === 'follow') return cue.near ? 0.42 : 0.36;
    if (view === 'throw') return cue.started ? 0.42 : 0.6;
    return view === 'win' ? 0.9 : 0.6;
  }

  return {
    camera,
    get tall() { return tall; },
    get width() { return width; },
    get height() { return height; },
    get view() { return view; },
    look(to: View) {
      view = to;
      cue.near = null;
      arrived = false;
    },
    jump,
    // Where a place of the picture is on the screen, in pixels
    onScreen(place: THREE.Vector3) {
      camera.updateMatrixWorld();
      point.copy(place).project(camera);
      return { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
    },
    // controls: where the controls at the bottom begin
    resize(w: number, h: number, controls: number) {
      [width, height, tall, low] = [w, h, h > w, h < LOW_HEIGHT];
      camera.aspect = w / h;
      lens = tall ? Math.min(64, 2 * THREE.MathUtils.radToDeg(Math.atan(0.235 / camera.aspect))) : low ? 48 : 42;
      camera.fov = lens;
      camera.updateProjectionMatrix();
      // The camera steps back until the weight is above the controls and there is room under it to pull back. It also comes
      // down until the far end and the bowl are below the score cards.
      const before = view;
      view = 'throw';
      const lowest = Math.min(h * (low ? 0.72 : 0.7), low ? h : controls - 44);
      const highest = tall ? 138 : 62;
      const heightOf = (y: number) => ((1 - point.set(0, 0, -y).project(camera).y) / 2) * h;
      for (rise = 1; rise > 0.4; rise -= 0.05) {
        for (base = 2.1; base > -8; base -= 0.2) {
          setGoals();
          showGoals();
          if (heightOf(START) <= lowest) break;
        }
        if (heightOf(END + GUTTER.end) >= highest) break;
      }
      view = before;
      jump();
    },
    update(dt: number) {
      setGoals();
      const time = gliding();
      if (time) { glide(eye, eyeSpeed, eyeGoal, time, dt); glide(aim, aimSpeed, aimGoal, time, dt); } else jump();
      cue.shake *= Math.exp(-dt * 9);
      cue.kick *= Math.exp(-dt * 1.5);
      camera.position.copy(eye);
      if (cue.shake > 0.002) camera.position.add(point.set(Math.random() - 0.5, Math.random() - 0.5, 0).multiplyScalar(cue.shake));
      camera.lookAt(aim);
      // A hard throw widens the picture, and the edge is seen through a longer lens
      const wanted = lens + (calm || view !== 'follow' ? 0 : cue.kick * 4 * (1 - dive) - 9 * dive);
      camera.fov += (wanted - camera.fov) * (1 - Math.exp(-dt * 7));
      camera.updateProjectionMatrix();
    },
  };
}
