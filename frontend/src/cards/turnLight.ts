import * as THREE from 'three';

// A line of light along the edge of a table. A part of it is lit for the one whose turn it is, and gets shorter with the time.
export function lightRing(rest = '#5C86FF', lit = '#D4FF3A') {
  const uniforms = { at: { value: 0 }, wide: { value: 0 }, on: { value: 0 }, rest: { value: new THREE.Color(rest) }, lime: { value: new THREE.Color(lit) } };
  const material = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: 'varying float u; void main() { u = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float at; uniform float wide; uniform float on; uniform vec3 rest; uniform vec3 lime; varying float u; void main() { float d = abs(fract(u - at + .5) - .5); float k = on * (1. - smoothstep(wide - .003, wide + .003, d)); gl_FragColor = vec4(mix(rest * .8, lime * 2.6, k), 1.); }',
  });
  return { material, uniforms };
}

// The light of the turn also falls on what is around it
export function turnGlow(uniforms: ReturnType<typeof lightRing>['uniforms']) {
  return new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 p; void main() { p = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform float at; uniform float wide; uniform float on; uniform vec3 lime; varying vec2 p; void main() { float d = abs(fract(p.x - at + .5) - .5); float k = on * smoothstep(wide * 1.5, wide * .4, d) * pow(sin(p.y * 3.1416), 2.); gl_FragColor = vec4(lime * k * .5, 1.); }',
  });
}
