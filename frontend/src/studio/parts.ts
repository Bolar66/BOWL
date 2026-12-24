import * as THREE from 'three';

// Small building blocks of the 3D studio: materials, shapes, lights and drawings on a canvas

export const LIME = '#D4FF3A';
export const INK = '#12150C';
export const BONE = '#F3F5EA';
export const RED = '#FF6B5E';
export const PANEL = '#12150D';
export const ROW = '#23291C';

export const random = (min: number, max: number) => min + Math.random() * (max - min);
export const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
export const shuffle = <T,>(list: readonly T[]) => list.map(value => ({ value, key: Math.random() })).sort((a, b) => a.key - b.key).map(x => x.value);
// Moves a value towards another, equally fast on every device
export const toward = (now: number, goal: number, rate: number, dt: number) => now + (goal - now) * (1 - Math.exp(-rate * dt));
// The same for the camera, which also starts softly, like on a crane. It takes about the given time in seconds.
export function glide(now: THREE.Vector3, speed: THREE.Vector3, goal: THREE.Vector3, time: number, dt: number) {
  const o = 2 / time;
  const x = o * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  for (const axis of ['x', 'y', 'z'] as const) {
    const c = now[axis] - goal[axis];
    const s = (speed[axis] + o * c) * dt;
    speed[axis] = (speed[axis] - o * s) * e;
    now[axis] = goal[axis] + (c + s) * e;
  }
}

// Gives back the memory of the graphics card
export function closePicture(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  scene.traverse(object => {
    const { geometry, material } = object as Partial<THREE.Mesh>;
    geometry?.dispose();
    for (const m of Array.isArray(material) ? material : material ? [material] : []) {
      (m as THREE.MeshBasicMaterial).map?.dispose();
      m.dispose();
    }
  });
  scene.environment?.dispose();
  renderer.dispose();
  renderer.forceContextLoss();
  renderer.domElement.remove();
}

export const mat = (color: string, roughness = 0.55, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });
// Glazed porcelain: the bowl, the players and the balls
export const china = (color: string) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide });
export const glow = (color: string) => new THREE.MeshBasicMaterial({ color });

export function mesh<G extends THREE.BufferGeometry, M extends THREE.Material>(
  geometry: G, material: M, parent: THREE.Object3D, [x, y, z]: [number, number, number] = [0, 0, 0], shadow = true,
): THREE.Mesh<G, M> {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  object.castShadow = shadow;
  object.receiveShadow = true;
  parent.add(object);
  return object;
}

export interface Drawing<A extends unknown[]> { texture: THREE.CanvasTexture; redraw: (...args: A) => void }
type Draw<A extends unknown[]> = (g: CanvasRenderingContext2D, w: number, h: number, ...args: A) => void;

// A picture that is drawn on a canvas and shown on a surface of the studio
export function drawing<A extends unknown[]>(w: number, h: number, draw: Draw<A>): Drawing<A> {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, redraw: (...args) => { g.clearRect(0, 0, w, h); draw(g, w, h, ...args); texture.needsUpdate = true; } };
}

// A box with round corners
export function roundBox(w: number, h: number, d: number, r: number) {
  const s = new THREE.Shape();
  const x = w / 2 - r;
  const y = h / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2);
  s.absarc(-x, y, r, Math.PI / 2, Math.PI);
  s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const geometry = new THREE.ExtrudeGeometry(s, { depth: d - 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 6 });
  geometry.translate(0, 0, -d / 2 + 0.03);
  return geometry;
}

// A round picture on the front of a ball. It follows the ball, because the ball would push through the middle of a flat one.
export function roundPatch(ball: number, size: number) {
  const radius = ball + 0.006;
  const geometry = new THREE.SphereGeometry(radius, 40, 14, 0, Math.PI * 2, 0, Math.asin(size / radius));
  geometry.rotateX(Math.PI / 2);
  // The picture is laid on straight from the front, so that it is not stretched
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position!.count; i++) uv!.setXY(i, position!.getX(i) / size / 2 + 0.5, position!.getY(i) / size / 2 + 0.5);
  return geometry;
}

let haze: THREE.CanvasTexture | null = null;
export function hazeTexture() {
  if (haze) return haze;
  const picture = drawing(256, 256, (g, w) => {
    const f = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    f.addColorStop(0, '#fff');
    f.addColorStop(0.35, 'rgba(255,255,255,.38)');
    f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f;
    g.fillRect(0, 0, w, w);
  });
  picture.redraw();
  haze = picture.texture;
  return haze;
}
// A new studio draws its own, because the old one was thrown away with its studio
export const forgetHaze = () => { haze = null; };

// Soft light around everything that glows. Cheaper for a phone than a real bloom.
export function halo(parent: THREE.Object3D, color: string, [w, h]: [number, number], opacity: number, [x, y, z]: [number, number, number], flat = false) {
  const material = new THREE.MeshBasicMaterial({ map: hazeTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const object = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  object.position.set(x, y, z);
  if (flat) object.rotation.x = -Math.PI / 2;
  parent.add(object);
  return object;
}

// Light in the air: strongest in the middle of the beam, gone at the edges and at the floor
export function beam(color: string, opacity: number, radius: number, sides: number) {
  const strength = { value: opacity };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { c: { value: new THREE.Color(color) }, o: strength },
    vertexShader: 'varying float h; varying vec3 n; varying vec3 e; void main() { h = uv.y; n = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.); e = -p.xyz; gl_Position = projectionMatrix * p; }',
    fragmentShader: 'uniform vec3 c; uniform float o; varying float h; varying vec3 n; varying vec3 e; void main() { float k = pow(abs(dot(normalize(n), normalize(e))), 2.2) * smoothstep(0., .45, h) * smoothstep(1., .8, h); gl_FragColor = vec4(c, o * k); }',
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, 9, sides, 1, true), material);
  // It hangs from its top
  cone.geometry.translate(0, -4.5, 0);
  return { cone, strength };
}

// ---------- Drawing on a canvas ----------
export const font = (size: number, weight = 700) => `${weight} ${size}px "Space Grotesk", system-ui, sans-serif`;

export function blob(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string) {
  g.fillStyle = color;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}

export function wrap(g: CanvasRenderingContext2D, text: string, max: number): string[] {
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = `${lines.at(-1)} ${word}`.trim();
    if (g.measureText(longer).width > max) lines.push(word);
    else lines[lines.length - 1] = longer;
  }
  return lines;
}

// The biggest font size with which the text fits
export function fit(g: CanvasRenderingContext2D, text: string, max: number, size: number, weight = 700) {
  g.font = font(size, weight);
  while (g.measureText(text).width > max && size > 14) { size -= 2; g.font = font(size, weight); }
  return size;
}
