import * as THREE from 'three';
import { PAWN } from '../studio/contestants';
import { beam, drawing, halo, mat, mesh } from '../studio/parts';
import { FLOOR, type Places } from './places';
import { openScene, SPONSORS } from './sponsors';
import { clamp, dice, saved, type Pen } from './sponsors/pen';
import { gold } from './surfaces';

// The hall around the table: a curved wall of light that shines on the floor, the lamps above it, and the dark stands

const LIME = '#D4FF3A';
// How long a picture stays on the big screen, and how long it takes to change
const PICTURE_S = 9;
const WIPE_S = 0.55;
// A time when everything in a picture has come to its place
const WHOLE = 99;
const SCREEN_PX = { w: 1240, h: 500 };
const RADIUS = 9;
// Which pictures come one after another: the event itself between every two sponsors
const SHOW = [null, 1, 0, null, 2, 3, null, 4, 5] as const;

// A part of a round wall that is seen from inside. The angles are from the far end.
function arc(radius: number, from: number, to: number, low: number, high: number) {
  const shape = new THREE.PlaneGeometry(1, 1, 32, 1);
  const { position } = shape.attributes;
  for (let i = 0; i < position!.count; i++) {
    const a = from + (to - from) * (position!.getX(i) + 0.5);
    position!.setXYZ(i, Math.sin(a) * radius, low + (high - low) * (position!.getY(i) + 0.5), -Math.cos(a) * radius);
  }
  shape.computeVertexNormals();
  return shape;
}

// The light of the wall. The boards that it is made of can just be seen.
function lit(map: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map } }, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 p; void main() { p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D map; varying vec2 p;
      void main() {
        vec3 c = texture2D(map, p).rgb;
        vec2 m = abs(fract(p * vec2(10., 4.)) - .5);
        float seam = 1. - .07 * smoothstep(.488, .496, max(m.x, m.y));
        gl_FragColor = vec4(c * .94 * seam, 1.);
      }`,
  });
}

// calm: the pictures only change, and nothing moves in them
export function createScreens(root: THREE.Object3D, { screen }: Places, calm: boolean) {
  let news = '';
  const paint = (g: Pen, w: number, h: number, turn: number, t: number) => {
    const which = SHOW[turn % SHOW.length]!;
    if (which === null) openScene(g, w, h, t, news);
    else SPONSORS[which]!.scene(g, w, h, t);
  };
  // The new picture opens from the left with a bright edge
  const main = drawing(SCREEN_PX.w, SCREEN_PX.h, (g, w, h, turn: number, t: number) => {
    const k = clamp(t / WIPE_S);
    if (k < 1) {
      paint(g, w, h, turn + SHOW.length - 1, WHOLE);
      const x = w * 1.24 * k * k * (3 - 2 * k) - w * 0.12;
      const slice = (from: number, to: number) => {
        g.beginPath();
        g.moveTo(from + h * 0.12, 0);
        g.lineTo(to + h * 0.12, 0);
        g.lineTo(to - h * 0.12, h);
        g.lineTo(from - h * 0.12, h);
      };
      saved(g, () => { slice(-w, x); g.clip(); paint(g, w, h, turn, Math.max(0, t - WIPE_S * 0.5)); });
      slice(x, x + h * 0.04);
      g.fillStyle = LIME;
      g.fill();
    } else paint(g, w, h, turn, t - WIPE_S * 0.5);
  });

  const wall = new THREE.Group();
  wall.position.set(0, 0, screen.z + RADIUS);
  root.add(wall);
  const [low, high] = [screen.y - screen.h / 2, screen.y + screen.h / 2];
  const frame = mat('#05060C', 0.35, { metalness: 0.6, envMapIntensity: 0.8 });
  const edge = gold(0.3);
  function panel(map: THREE.Texture, middle: number, half: number, top: number, bottom: number) {
    const pad = 0.012;
    mesh(arc(RADIUS + 0.05, middle - half - pad, middle + half + pad, bottom - 0.09, top + 0.09), frame, wall, [0, 0, 0], false);
    for (const y of [top + 0.1, bottom - 0.1]) mesh(arc(RADIUS + 0.03, middle - half - pad, middle + half + pad, y - 0.012, y + 0.012), edge, wall, [0, 0, 0], false);
    mesh(arc(RADIUS, middle - half, middle + half, bottom, top), lit(map), wall, [0, 0, 0], false);
  }
  const half = screen.w / RADIUS / 2;
  panel(main.texture, 0, half, high, low);
  const light = halo(root, '#6F93FF', [screen.w * 2, screen.h * 2.7], 0.1, [0, screen.y, screen.z - 0.5]);
  // What the wall throws on the floor in front of it
  const wash = halo(root, '#6F93FF', [screen.w * 2.1, 5], 0.5, [0, FLOOR + 0.03, screen.z + 1], true);
  // The other boards go on around the hall, for those who look to the sides
  const small = half * 0.68;
  const GAP = 0.045;
  const sides = [-1, 1, -3, 3].map(place => {
    const picture = drawing(SCREEN_PX.w / 2, SCREEN_PX.h / 2, (g, w, h, turn: number) => paint(g, w, h, turn, WHOLE));
    const tallness = (screen.h * 0.68) / 2;
    panel(picture.texture, Math.sign(place) * (half + GAP + Math.abs(place) * small + (Math.abs(place) > 1 ? GAP : 0)), small, screen.y + tallness, screen.y - tallness);
    return picture;
  });

  // The names run along a narrow board on top of the wall
  const strip = drawing(4096, 64, (g, w, h) => {
    g.fillStyle = '#04050B';
    g.fillRect(0, 0, w, h);
    const each = w / SPONSORS.length;
    SPONSORS.forEach((s, i) => saved(g, () => {
      g.translate((i + 0.5) * each, h / 2);
      s.logo(g, h * 0.5, '#F5D48E');
      g.fillStyle = LIME;
      g.fillRect(each / 2 - 4, -4, 8, 8);
    }));
  });
  strip.redraw();
  strip.texture.wrapS = THREE.RepeatWrapping;
  const wide = half + small * 4 + GAP * 2;
  strip.texture.repeat.set((RADIUS * wide * 2) / (0.2 * 64), 1);
  mesh(arc(RADIUS - 0.02, -wide, wide, high + 0.2, high + 0.4), lit(strip.texture), wall, [0, 0, 0], false);

  let turn = 0;
  let since = 0;
  let drawn = 0;
  let still = false;
  const show = () => main.redraw(turn, calm ? WHOLE : since);
  const sidesNow = () => sides.forEach((s, i) => s.redraw(turn + [2, 4, 5, 7][i]!));
  main.redraw(0, WHOLE);
  sidesNow();
  return {
    light, wash, top: high + 0.4, wide,
    get color() { const which = SHOW[turn % SHOW.length]!; return which === null ? '#3B64FF' : SPONSORS[which]!.back; },
    setNews(line: string) { if (line !== news) { news = line; show(); } },
    setStill(on: boolean) { still = on; },
    update(dt: number) {
      if (still) return;
      if (!calm) strip.texture.offset.x = (strip.texture.offset.x + dt * 0.02) % 1;
      since += dt;
      if (since > PICTURE_S) { turn += 1; since = drawn = 0; sidesNow(); show(); }
      // Thirty pictures a second are enough for the wall
      if (calm || since - drawn < 1 / 30) return;
      drawn = since;
      show();
    },
  };
}

// ---------- The stands ----------
// The audience is only seen against the light: dark shapes with a bright edge
function crowdSkin(rim: THREE.Color) {
  return new THREE.ShaderMaterial({
    uniforms: { rim: { value: rim } },
    vertexShader: 'varying vec3 n; varying vec3 e; varying float far; void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.); n = normalize(normalMatrix * mat3(instanceMatrix) * normal); e = normalize(-p.xyz); far = -p.z; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 rim; varying vec3 n; varying vec3 e; varying float far; void main() { float k = pow(1. - max(dot(normalize(n), e), 0.), 2.4) * smoothstep(-.35, .9, -n.y + .75 * abs(n.x)); vec3 c = vec3(.006, .008, .02) + rim * k * .5; gl_FragColor = vec4(c * smoothstep(24., 11., far), 1.); }',
  });
}

export function createStands(root: THREE.Object3D, { screen }: Places) {
  const spots: [number, number, number][] = [];
  const next = dice(29);
  for (let row = 0; row < 8; row++) {
    const far = RADIUS + 1.4 + row * 0.8;
    const count = Math.floor((far * 3.5) / 0.76);
    for (let i = 0; i < count; i++) {
      const a = ((i + (row % 2) / 2) / count - 0.5) * 3.5 + (next() - 0.5) * 0.012;
      spots.push([Math.sin(a) * far, screen.y - 0.1 + row * 0.6, screen.z + RADIUS - Math.cos(a) * far]);
    }
  }
  const rim = new THREE.Color('#6F93FF');
  const skin = crowdSkin(rim);
  const bodies = new THREE.InstancedMesh(new THREE.LatheGeometry(PAWN, 14), skin, spots.length);
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.24, 16, 12), skin, spots.length);
  const phases = spots.map(() => next() * 6);
  bodies.frustumCulled = heads.frustumCulled = false;
  root.add(bodies, heads);

  // Phones in the dark, out of focus like through a long lens
  const lamps = spots.filter(() => next() < 0.17);
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap(([x, y, z]) => [x + (next() - 0.5) * 0.5, y + 0.25, z + 0.5]), 3));
  shape.setAttribute('kind', new THREE.Float32BufferAttribute(lamps.flatMap(() => [next() * 6.28, 0.5 + next(), next()]), 3));
  const phones = {
    t: { value: 0 }, size: { value: 1 }, joy: { value: 0 },
  };
  const dots = new THREE.Points(shape, new THREE.ShaderMaterial({
    uniforms: phones, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute vec3 kind; uniform float t; uniform float size; uniform float joy; varying vec3 c; void main() { vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = size * (.5 + kind.y * .5) / -p.z; float on = .35 + .65 * pow(.5 + .5 * sin(t * (.4 + kind.y * .5 + joy * 5.) + kind.x), 3.); c = mix(vec3(1., .78, .45), vec3(.55, .72, 1.), step(.45, kind.z)) * on * (.5 + joy); }',
    fragmentShader: 'varying vec3 c; void main() { float d = length(gl_PointCoord - .5) * 2.; float k = smoothstep(1., .86, d) * (.35 + .65 * smoothstep(.4, 1., d)); gl_FragColor = vec4(c * k * .75, 1.); }',
  }));
  dots.frustumCulled = false;
  root.add(dots);

  const matrix = new THREE.Matrix4();
  let joy = 0;
  let placed = false;
  return {
    rim,
    resize(pixels: number) { phones.size.value = pixels * 0.24; },
    cheer() { joy = 1; },
    update(t: number, dt: number, still: boolean, calm: boolean) {
      joy = Math.max(0, joy - dt * 0.3);
      phones.joy.value = joy;
      if (!still && !calm) phones.t.value = t;
      if (placed && (joy === 0 || calm)) return;
      placed = joy === 0;
      spots.forEach(([x, y, z], i) => {
        const up = Math.abs(Math.sin(t * (6 + (i % 3)) + phases[i]!)) * 0.3 * Math.min(1, joy * 1.6);
        bodies.setMatrixAt(i, matrix.makeTranslation(x, y + up - 0.5, z));
        heads.setMatrixAt(i, matrix.makeTranslation(x, y + up + 0.42, z));
      });
      bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
    },
  };
}

// ---------- The lamps ----------
// Moving lamps on a bar above the wall. Their light can be seen in the air, and all of them turn to the table for the winner.
export function createRig(root: THREE.Object3D, { table, screen }: Places, top: number, wide: number) {
  const count = 13;
  const bar = mat('#0A0C16', 0.4, { metalness: 0.8 });
  const dark = mat('#0B0D16', 0.35, { metalness: 0.7 });
  const lamps = Array.from({ length: count }, (_, i) => {
    const a = ((i / (count - 1)) * 2 - 1) * wide * 0.94;
    const at = new THREE.Vector3(Math.sin(a) * (RADIUS - 0.3), top + 0.32, screen.z + RADIUS - Math.cos(a) * (RADIUS - 0.3));
    const head = new THREE.Group();
    head.position.copy(at);
    root.add(head);
    const warm = i % 2 === 0;
    mesh(new THREE.CylinderGeometry(0.09, 0.13, 0.24, 20), dark, head, [0, -0.02, 0], false);
    const color = new THREE.Color(warm ? '#FFE3B0' : '#9DB8FF');
    mesh(new THREE.CircleGeometry(0.105, 24).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(3), side: THREE.DoubleSide }), head, [0, -0.145, 0], false);
    halo(head, warm ? '#FFD9A0' : '#8FB0FF', [0.8, 0.8], 0.32, [0, -0.15, 0.06]);
    const light = beam(warm ? '#FFE9C4' : '#9DB8FF', 0.1, 0.85, 28);
    light.cone.scale.set(0.72, 0.6, 0.72);
    head.add(light.cone);
    return { head, light, a, phase: i * 1.7 };
  });
  mesh(arc(RADIUS - 0.26, -wide, wide, top + 0.42, top + 0.5), bar, root, [0, 0, screen.z + RADIUS], false);
  const goal = new THREE.Vector3();
  const [down, turn] = [new THREE.Vector3(0, -1, 0), new THREE.Quaternion()];
  return {
    update(t: number, dt: number, still: boolean, calm: boolean, joy: number) {
      const time = calm ? 0 : t;
      for (const { head, light, phase } of lamps) {
        const sweep = still ? 0 : Math.sin(time * (0.35 + joy) + phase);
        goal.set(head.position.x * 0.35 + sweep * 2.2 * (1 - joy), -0.2, table.z - 2.6 + Math.cos(time * 0.3 + phase) * 1.4 * (1 - joy)).sub(head.position).normalize();
        turn.setFromUnitVectors(down, goal);
        head.quaternion.slerp(turn, calm ? 1 : 1 - Math.exp(-(1.5 + joy * 4) * dt));
        light.strength.value = 0.03 + joy * 0.05;
      }
    },
  };
}

// ---------- Confetti ----------
export function createConfetti(root: THREE.Object3D, { table, tall }: Places) {
  const COUNT = 220;
  const paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.055, 0.09), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.55, envMapIntensity: 1.6 }), COUNT);
  const colors = ['#E8BC63', '#F4F1E6', '#D4FF3A', '#3D6BFF', '#E8BC63'].map(c => new THREE.Color(c));
  const next = dice(53);
  const pieces = Array.from({ length: COUNT }, (_, i) => {
    paper.setColorAt(i, colors[i % colors.length]!);
    return { x: (next() - 0.5) * (tall ? 6 : 8.5), z: table.z - 3.4 + next() * 4.2, from: 3 + next() * 3.4, speed: 0.75 + next() * 0.6, turn: next() * 6, sway: 1 + next() * 2 };
  });
  paper.frustumCulled = false;
  paper.visible = false;
  root.add(paper);
  const spot = new THREE.Object3D();
  let since = Infinity;
  return {
    start() { since = 0; },
    update(dt: number) {
      since += dt;
      paper.visible = since < 8;
      if (!paper.visible) return;
      pieces.forEach(({ x, z, from, speed, turn, sway }, i) => {
        const y = Math.max(0.03 + (i % 7) * 0.002, from - since * speed);
        const lying = y < 0.05;
        const t = lying ? (from - 0.03) / speed : since;
        spot.position.set(x + Math.sin(t * sway + turn) * 0.24, y, z + Math.cos(t * sway * 0.7 + turn) * 0.16);
        spot.rotation.set(lying ? -Math.PI / 2 : t * 3.1 + turn, lying ? 0 : t * 2.3, turn);
        spot.scale.setScalar(clamp((8 - since) / 1.2));
        spot.updateMatrix();
        paper.setMatrixAt(i, spot.matrix);
      });
      paper.instanceMatrix.needsUpdate = true;
    },
  };
}
