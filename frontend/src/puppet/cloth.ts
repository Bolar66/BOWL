import * as THREE from 'three';
import type { Kind, Quality } from './sewing';

// The materials of a puppet: felt with its fur, yarn and corduroy, knitting, and the hard parts such as buttons.
// Every corner of a shape carries 'sewn': the length of the fur, or the number of the threads (sewing.ts).

// How many stitches fit on the pattern of the knitting (knitting.ts)
export const SHEET = { w: 128, h: 72 };
export type Cloth = Record<Kind | 'fur', THREE.MeshStandardMaterial> & { pattern: THREE.CanvasTexture };

const NOISE = `
float h31(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){
  vec3 i=floor(x), f=fract(x); f=f*f*(3.-2.*f);
  return mix(
    mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
    mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);
}
// From far away a fibre is thinner than a pixel, and would only be dirt in the picture. px: how much of the cloth one pixel covers.
float px;
float near(float cycles){ return 1.-smoothstep(.22,.75,cycles); }
float wool(float f){ float k=near(px*f); return k>0.?mix(.5,n3(vAt*f),k):.5; }`;

// A light of the puppets' own, from beside the player. The lamps of the games shine on the table, and the faces would be dark.
// What is already bright gets less of it.
const FILL = `{ float side=dot(normal,vec3(-.32,.47,.82)); vec3 now=gl_FragColor.rgb;
  gl_FragColor.rgb+=diffuseColor.rgb*fill*pow(saturate(.5+.5*side),2.)*(1.-saturate(max(now.r,max(now.g,now.b)))); }`;

// Turns the light as if the surface had this height
const bump = (height: string, strength: string) => `{
  float h=${height}; vec2 dh=vec2(dFdx(h),dFdy(h))*${strength};
  vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition), r1=cross(dy,normal), r2=cross(normal,dx); float det=dot(dx,r1);
  normal=normalize(abs(det)*normal-sign(det)*(dh.x*r1+dh.y*r2));
}`;

interface Weave {
  // The colour of the surface, and the height that turns the light
  paint: string; bump?: string;
  // Cloth is lighter at its edges, because its fibres stand up against the light
  edge: number;
  head?: string; vertex?: string; uniforms?: Record<string, THREE.IUniform>;
}

function woven(key: string, fill: number, { paint, bump = '', edge, head = '', vertex = '', uniforms = {} }: Weave) {
  const material = new THREE.MeshStandardMaterial({ roughness: 1, envMapIntensity: 0.8, vertexColors: true });
  const varyings = 'varying vec3 vAt; varying vec2 vSewn, vCell; varying float vShell;';
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms, { fill: { value: fill } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 sewn; ${varyings}
        float n3v(vec3 p){ return fract(sin(dot(floor(p),vec3(12.9898,78.233,37.719)))*43758.5453); }`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAt=position; vSewn=sewn; vCell=uv; vShell=0.; ${vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float fill; ${varyings}${NOISE}${head}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\npx=length(fwidth(vAt));\n${paint}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bump}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        ${FILL}
        gl_FragColor.rgb+=diffuseColor.rgb*pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.)*${edge.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => key;
  return material;
}

// One stitch of knitting: a V. Red is the light on it, and green tells where the stitch below covers this one.
let stitch: THREE.CanvasTexture | null = null;
function stitchTile() {
  if (stitch) return stitch;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#1c0000';
  g.fillRect(0, 0, size, size);
  // The stitches of the next rows and columns reach over the edges
  for (const row of [1, 0, -1]) for (const leg of [-1, 1]) for (const column of [-1, 0, 1]) {
    const green = row === -1 ? 255 : 0;
    g.save();
    g.translate((0.5 + column) * size + leg * size * 0.245, (0.5 - row) * size);
    g.rotate(leg * -0.42);
    const light = g.createLinearGradient(-size * 0.27, 0, size * 0.27, 0);
    for (const [at, red] of [[0, 90], [0.25, 200], [0.5, 255], [0.75, 205], [1, 95]] as const) light.addColorStop(at, `rgb(${red},${green},0)`);
    g.fillStyle = light;
    g.beginPath();
    g.ellipse(0, 0, size * 0.275, size * 0.67, 0, 0, 7);
    g.fill();
    // The threads of the yarn
    g.strokeStyle = `rgba(120,${green},0,.35)`;
    g.lineWidth = 1.5;
    for (let i = -4; i <= 4; i++) {
      g.beginPath();
      g.moveTo(-size * 0.2, i * size * 0.13 + 5);
      g.lineTo(size * 0.2, i * size * 0.13 - 5);
      g.stroke();
    }
    g.restore();
  }
  stitch = new THREE.CanvasTexture(canvas);
  stitch.wrapS = stitch.wrapT = THREE.RepeatWrapping;
  stitch.anisotropy = 8;
  return stitch;
}

// Buttons, eyes and glasses
function shiny(fill: number, looks: THREE.MeshPhysicalMaterialParameters) {
  const material = new THREE.MeshPhysicalMaterial({ vertexColors: true, ...looks });
  material.onBeforeCompile = shader => {
    shader.uniforms.fill = { value: fill };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float fill;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FILL}`);
  };
  material.customProgramCacheKey = () => 'shiny';
  return material;
}

// The pattern has one point for each stitch
export function makeCloth(pattern: HTMLCanvasElement, { shells, fill }: Quality): Cloth {
  const map = new THREE.CanvasTexture(pattern);
  map.colorSpace = THREE.SRGBColorSpace;
  return {
    pattern: map,
    felt: woven('felt', fill, { paint: 'diffuseColor.rgb*=.8+.28*wool(90.);', bump: bump('wool(130.)+wool(46.)*.5', '.0032'), edge: 0.38 }),
    // The yarn has been twisted: the light runs around it as a spiral. Corduroy is the same without a twist.
    ply: woven('ply', fill, {
      paint: `float thread=vCell.x*vSewn.x+vCell.y*vSewn.y, twist=mix(.5,abs(sin(3.14159*thread)),near(fwidth(thread)));
        diffuseColor.rgb*=.5+.62*smoothstep(0.,.75,twist); diffuseColor.rgb*=.9+.2*wool(140.);`,
      bump: bump('twist', '.012'), edge: 0.3,
    }),
    knit: woven('knit', fill, {
      head: 'uniform sampler2D stitch, pattern;',
      paint: `vec2 cell=floor(vCell), size=vec2(${SHEET.w}.,${SHEET.h}.), gx=dFdx(vCell)/size, gy=dFdy(vCell)/size;
        vec4 tile=texture2D(stitch,vCell);
        vec3 own=textureGrad(pattern,(cell+.5)/size,gx,gy).rgb, below=textureGrad(pattern,(cell+vec2(.5,-.5))/size,gx,gy).rgb;
        // Far away the pattern is smooth, and does not go in steps from one stitch to the next
        vec3 far=textureGrad(pattern,vCell/size,gx,gy).rgb; float k=near(length(fwidth(vCell))*.8);
        diffuseColor.rgb*=mix(far*.9,mix(own,below,tile.g)*(.32+.78*tile.r),k);`,
      bump: bump('tile.r*k', '.013'), edge: 0.32, uniforms: { stitch: { value: stitchTile() }, pattern: { value: map } },
    }),
    hard: shiny(fill, { roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1, side: THREE.DoubleSide }),
    lens: new THREE.MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: 0.16, roughness: 0.03, envMapIntensity: 2.2, depthWrite: false }),
    // Every layer is a little further out and has fewer and lighter strands
    fur: woven(`fur${shells}`, fill, {
      vertex: `vShell=(float(gl_InstanceID)+1.)/${shells.toFixed(1)};
        vec3 wild=vec3(n3v(position*24.)-.5,-.55,n3v(position.zxy*24.)-.5);
        transformed+=(normal*vShell+wild*vShell*vShell*.75)*sewn.x;`,
      paint: `if(vSewn.x<.004) discard;
        float strand=n3(vAt*210.)*.72+n3(vAt*95.)*.4; if(strand<.36+vShell*.46) discard;
        diffuseColor.rgb*=.66+.42*vShell; diffuseColor.rgb*=.92+.16*n3(vAt*33.);`,
      edge: 0.45,
    }),
  };
}
