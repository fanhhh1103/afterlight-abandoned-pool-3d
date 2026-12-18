import * as T from "three";
import type { Assets } from "../assets";
import { sunDir, type Shadows } from "../gi/shadows";
import { stackIrradiance } from "../gi/volume";
import { microstructure } from "./micro";
import { impacts } from "../detail/deposits";
import { defines } from "./kinds";
import vert from "./surface.vert?raw";
import frag from "./surface.frag?raw";
import finish from "./finish.glsl?raw";

export function surfaces(renderer: T.WebGLRenderer, a: Assets, s: Shadows, art: T.Texture) {
  const fields = {
    uImpacts: impacts.map((p) => new T.Vector4(...p)),
    uSun: sunDir,
    uSunDepth: s.solar.depth,
    uSunVP: s.solar.matrix,
    uTorchDepth: s.torch.depth,
    uTorchVP: s.torch.matrix,
    uEye: s.origin,
    uHit: s.hit,
    uTint: s.tint,
    uHitN: s.normal,
    uRay: s.forward,
    uLight: stackIrradiance(a.sky, a.bounce),
    uMicro: microstructure(renderer),
    uGridMin: a.gi.min,
    uSpan: a.gi.span,
    uDims: a.gi.dims,
    uGrid: a.gi.volume,
    uCeramic: a.ceramic,
    uCement: a.concrete,
    uRust: a.rust,
    uArt: art,
    uBounceScale: 1,
    uReflect: 0,
    uFlash: 0,
    uTime: 0,
    uPlanar: 0,
    uCourt: null,
    uShade: null,
    uPlant: null,
    uDeepMirror: null,
    uDeepVP: new T.Matrix4(),
    uPoolMirror: null,
    uPlantMirror: null,
    uVideo: null,
    uPoolVP: new T.Matrix4(),
    uPlantVP: new T.Matrix4(),
  };
  const uniforms = Object.fromEntries(Object.entries(fields).map(([k, value]) => [k, { value }]));
  return new T.ShaderMaterial({
    uniforms,
    defines: { ...defines, IMPACT_COUNT: impacts.length },
    vertexColors: true,
    side: T.DoubleSide,
    vertexShader: vert,
    fragmentShader: frag.replace("// FINISH", finish),
  });
}

export function skyDome() {
  const sky = new T.Mesh(
    new T.SphereGeometry(58, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { sun: { value: sunDir } },
      vertexShader: `varying vec3 ray;
      void main(){ ray=position-cameraPosition;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
      fragmentShader: `varying vec3 ray;
      uniform vec3 sun;
      void main(){
        vec3 r=normalize(ray);
        float h=max(0.,dot(r,sun));
        vec3 c=mix(vec3(4.1,3.5,2.75),vec3(1.3,2.,3.02),smoothstep(.04,.74,r.y));
        c+=vec3(1.,.64,.31)*(pow(h,16.)*3.6+pow(h,480.)*9.+pow(h,14500.)*72.);
        gl_FragColor=vec4(c,1.);
      }`,
    }),
  );
  sky.renderOrder = 5;
  return sky;
}
