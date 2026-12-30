import * as THREE from 'three';

// Recreates the PlayStation 1 look:
//  - vertices snap to a coarse grid, so edges wobble as things move
//  - textures are stretched without correcting for perspective, so they warp
//  - light is worked out per corner, not per pixel
//  - colors are reduced, with a faint dither pattern
//  - everything is drawn tiny, then blown up with hard pixels

THREE.ColorManagement.enabled = false; // use plain colors, like the old hardware did

const screen = { value: new THREE.Vector2(320, 240) };
const clock = { value: 0 };
const fogStart = { value: 16 };
const fogColor = { value: new THREE.Color() };
const tint = { value: new THREE.Color(1, 1, 1) }; // the light of the whole scene
export const FOG = '#4b3e3f';

const VERTEX = `
  #include <skinning_pars_vertex>
  #ifdef USE_SKINNING
  attribute vec3 ink; // paint for each corner
  #endif
  uniform vec2 screen; uniform float clock; uniform vec2 scroll; uniform vec2 repeat; uniform float glow; uniform float fogStart; uniform float foggy; uniform float wave;
  varying vec3 warped; varying vec3 light; varying float fog;
  void main() {
    vec3 p = position;
    p.z += wave * (sin(p.x * 1.3 + clock * 1.4) + sin(p.y * 1.7 + clock * 1.1));
    vec3 facing = normal;
    #ifdef USE_SKINNING // bends with the bones of a skeleton
    #include <skinbase_vertex>
    mat4 bend = bindMatrixInverse * (skinWeight.x * boneMatX + skinWeight.y * boneMatY + skinWeight.z * boneMatZ + skinWeight.w * boneMatW) * bindMatrix;
    p = (bend * vec4(p, 1.0)).xyz;
    facing = mat3(bend) * normal;
    #endif
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    vec4 clip = projectionMatrix * view;
    vec2 grid = screen * 0.5;
    clip.xy = floor(clip.xy / clip.w * grid + 0.5) / grid * clip.w;
    vec3 n = normalize(mat3(modelMatrix) * facing);
    float sun = max(dot(n, normalize(vec3(0.45, 0.8, 0.55))), 0.0);
    light = mix(mix(vec3(0.40, 0.36, 0.44), vec3(1.22, 1.04, 0.80), sun), vec3(1.0), glow);
    #ifdef USE_SKINNING
    light *= ink;
    #endif
    fog = clamp((-view.z - fogStart) / 17.0, 0.0, 1.0) * foggy;
    warped = vec3(uv * repeat + scroll * clock, 1.0) * clip.w;
    gl_Position = clip;
  }`;

const FRAGMENT = `
  uniform sampler2D map; uniform vec3 color; uniform float opacity; uniform vec3 fogColor; uniform vec3 tint; uniform float tinted;
  varying vec3 warped; varying vec3 light; varying float fog;
  float bayer(vec2 p) {
    vec2 a = mod(p, 2.0); vec2 b = mod(floor(p * 0.5), 2.0);
    return (4.0 * mod(2.0 * a.x + 3.0 * a.y, 4.0) + mod(2.0 * b.x + 3.0 * b.y, 4.0)) / 16.0;
  }
  void main() {
    vec4 texel = texture2D(map, warped.xy / warped.z);
    if (texel.a < 0.5) discard;
    vec3 c = mix(texel.rgb * color * light * mix(vec3(1.0), tint, tinted), fogColor * tint, fog);
    c = floor(clamp(c, 0.0, 1.0) * 63.0 + bayer(floor(gl_FragCoord.xy))) / 63.0;
    gl_FragColor = vec4(c, opacity);
  }`;

const WHITE = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
WHITE.needsUpdate = true;

export interface RetroOptions {
  map?: THREE.Texture; color?: string; opacity?: number; glow?: boolean;
  /** Changes with the time of day. On by default, except for things that glow. */
  tinted?: boolean; fog?: boolean; wave?: number;
  scroll?: [number, number]; repeat?: [number, number];
}
export type RetroMaterial = THREE.ShaderMaterial;

export function retro({ map = WHITE, color = '#ffffff', opacity = 1, glow = false, tinted = !glow, fog = true, wave = 0, scroll = [0, 0], repeat = [1, 1] }: RetroOptions = {}): RetroMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: opacity < 1,
    depthWrite: opacity >= 1,
    uniforms: {
      screen, clock, fogStart, fogColor, tint,
      map: { value: map },
      color: { value: new THREE.Color(color) },
      opacity: { value: opacity },
      glow: { value: glow ? 1 : 0 },
      tinted: { value: tinted ? 1 : 0 },
      foggy: { value: fog ? 1 : 0 },
      wave: { value: wave },
      scroll: { value: new THREE.Vector2(...scroll) },
      repeat: { value: new THREE.Vector2(...repeat) },
    },
  });
}

/** A copy that can fade on its own, but still follows the clock, the fog and the light like everything else. */
export function copyPaint(m: RetroMaterial): RetroMaterial {
  const copy = m.clone();
  Object.assign(copy.uniforms, { screen, clock, fogStart, fogColor, tint, map: m.uniforms.map });
  return copy;
}

/** Splits shared corners so every face is flat, like a low-poly model should be. */
export function facet(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.computeVertexNormals();
  return flat;
}

/** A WebGL canvas drawn at roughly 480 lines tall and scaled up. */
export class RetroScreen {
  readonly renderer: THREE.WebGLRenderer;
  width = 1;
  height = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // no color conversion
    fogColor.value.set(FOG);
    this.renderer.setClearColor(FOG);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    const pixel = Math.max(2, Math.round(height / 480));
    const w = Math.ceil(width / pixel);
    const h = Math.ceil(height / pixel);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w * pixel}px`;
    this.renderer.domElement.style.height = `${h * pixel}px`;
    screen.value.set(w, h);
  }

  /** Fog begins this far from the camera. */
  setFog(distance: number) { fogStart.value = distance; }

  setTint(color: THREE.Color) { tint.value.copy(color); }

  render(scene: THREE.Scene, camera: THREE.Camera, seconds: number) {
    clock.value = seconds;
    this.renderer.render(scene, camera);
  }
}
