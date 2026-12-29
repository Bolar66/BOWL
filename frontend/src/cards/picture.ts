import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// How the picture is made: what is brighter than white glows around itself, and the corners are a little darker, as through a
// real lens

const LENS = {
  uniforms: { tDiffuse: { value: null }, dark: { value: 0.5 }, t: { value: 0 } },
  vertexShader: 'varying vec2 p; void main() { p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float dark; uniform float t; varying vec2 p;
    float grain(vec2 v) { return fract(sin(dot(v, vec2(12.9898, 78.233)) + t) * 43758.5453); }
    void main() {
      vec3 c = texture2D(tDiffuse, p).rgb;
      c = mix(c, c * c * (3. - 2. * c), .16);
      vec2 d = p - .5;
      c *= 1. - dark * smoothstep(.2, .85, dot(d, d) * 1.9);
      c += (grain(gl_FragCoord.xy) - .5) * .018;
      gl_FragColor = vec4(c, 1.);
    }`,
};

export function createPicture(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  // Small pixels need less smoothing
  const samples = window.devicePixelRatio >= 2 ? 2 : 4;
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.26, 0.45, 1.05);
  const lens = new ShaderPass(LENS);
  for (const pass of [new RenderPass(scene, camera), bloom, new OutputPass(), lens]) composer.addPass(pass);
  return {
    resize(w: number, h: number, ratio: number) {
      composer.setPixelRatio(ratio);
      composer.setSize(w, h);
    },
    // Makes the programs of the graphics card without stopping the page. They depend on where the picture is drawn, so the
    // target has to be the same as in render.
    async prepare() {
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(composer.readBuffer);
      const ready = renderer.compileAsync(scene, camera);
      renderer.setRenderTarget(before);
      await ready;
    },
    // A device that cannot keep up shows the picture without the glow, and a very slow one also with rough edges
    setGlow(on: boolean) { bloom.enabled = on; },
    setSmooth(on: boolean) {
      for (const target of [composer.renderTarget1, composer.renderTarget2]) {
        if (target.samples === (on ? samples : 0)) continue;
        target.samples = on ? samples : 0;
        target.dispose();
      }
    },
    render(t: number) {
      lens.uniforms.t!.value = t % 10;
      composer.render();
    },
    dispose() {
      bloom.dispose();
      composer.dispose();
    },
  };
}
