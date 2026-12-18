import * as T from "three";
import type { Shadows } from "../gi/shadows";
import { sunDir } from "../gi/shadows";
import grade from "./grade.frag?raw";
import bloom from "./bloom.frag?raw";
import upsample from "./upsample.frag?raw";
import finish from "./finish.frag?raw";
import scatter from "./scatter.frag?raw";

const vertexShader = `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0,1);}`;
const float = { type: T.HalfFloatType };
const centre = [[0, 0]];
const stillGrid = [
  [1, -3],
  [-1, 3],
  [5, 1],
  [-3, -5],
  [-5, 5],
  [-7, -1],
  [3, 7],
  [7, -7],
].map(([x, y]) => [x / 16, y / 16]);
export class Film {
  readonly hdr = new T.WebGLRenderTarget(1, 1, {
    ...float,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
  });
  private readonly graded = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  private readonly accumulated = new T.WebGLRenderTarget(1, 1, { ...float, depthBuffer: false });
  private readonly pyramid = Array.from({ length: 7 }, () => ({
    down: new T.WebGLRenderTarget(1, 1, { ...float, depthBuffer: false }),
    up: new T.WebGLRenderTarget(1, 1, { ...float, depthBuffer: false }),
  }));
  private levels = 0;
  private readonly reduce: T.ShaderMaterial;
  private readonly expand: T.ShaderMaterial;
  private readonly mapColour: T.ShaderMaterial;
  private readonly air = new T.WebGLRenderTarget(1, 1, { ...float, depthBuffer: false });
  private readonly meter = new T.WebGLRenderTarget(8, 4, { depthBuffer: false });
  private readonly quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial());
  private readonly camera = new T.Camera();
  private readonly scatter: T.ShaderMaterial;
  private readonly display: T.ShaderMaterial;
  private readonly down: T.ShaderMaterial;
  private target = 0;
  private exposure = 0;
  private pending = false;
  private tick = 0;
  fixed: number | null = null;
  bias = 0;
  constructor(
    private renderer: T.WebGLRenderer,
    camera: T.PerspectiveCamera,
    shadows: Shadows,
  ) {
    const uniforms = {
      hdr: { value: this.hdr.texture },
      depth: { value: this.hdr.depthTexture },
      air: { value: this.air.texture },
      graded: { value: this.graded.texture },
      source: { value: null },
      localGlow: { value: null },
      glow: { value: null },
      threshold: { value: 0 },
      texel: { value: new T.Vector2() },
      invProjection: { value: camera.projectionMatrixInverse },
      world: { value: camera.matrixWorld },
      solar: { value: shadows.solar.matrix },
      sunDepth: { value: shadows.solar.depth },
      sun: { value: sunDir },
      torchDepth: { value: shadows.torch.depth },
      torch: { value: shadows.torch.matrix },
      beam: { value: shadows.forward },
      flash: { value: 0 },
      haze: { value: 1 },
      weight: { value: 1 },
      ev: { value: 0 },
      aa: { value: 1 },
      grain: { value: 1 },
      time: { value: 0 },
    };
    this.quad.frustumCulled = false;
    const pass = (fragmentShader: string) =>
      new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.scatter = pass(scatter);
    this.reduce = pass(bloom);
    this.expand = pass(upsample);
    this.mapColour = pass(grade);
    this.mapColour.transparent = true;
    this.mapColour.blending = T.AdditiveBlending;
    this.display = pass(finish);
    this.down = pass(`uniform sampler2D hdr;varying vec2 v;void main(){
      vec3 c=texture2D(hdr,v).rgb;
      gl_FragColor=vec4(vec3(clamp((log2(.006+dot(c,vec3(.22,.69,.09)))+8.)/12.,0.,1.)),1.);
    }`);
  }
  resize(w: number, h: number) {
    this.hdr.setSize(w, h);
    this.graded.setSize(w, h);
    this.accumulated.setSize(w, h);
    // Keep the coarsest Kawase level near 32–60 pixels across.
    this.levels = T.MathUtils.clamp(Math.round(Math.log2(w / 42)), 2, this.pyramid.length);
    for (let i = 0; i < this.levels; i++) {
      const scale = 2 ** (i + 1);
      for (const rt of Object.values(this.pyramid[i])) rt.setSize(Math.ceil(w / scale), Math.ceil(h / scale));
    }
    this.air.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
    this.display.uniforms.texel.value.set(1 / w, 1 / h);
  }
  private draw(pass: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(target);
    this.quad.material = pass;
    this.renderer.render(this.quad, this.camera);
  }
  private async measure() {
    this.pending = true;
    try {
      this.draw(this.down, this.meter);
      const pixels = new Uint8Array(8 * 4 * 4);
      await this.renderer.readRenderTargetPixelsAsync(this.meter, 0, 0, 8, 4, pixels);
      let sum = 0;
      for (let i = 0; i < pixels.length; i += 4) sum += pixels[i];
      const logMean = (sum / (32 * 255)) * 12 - 8;
      this.target = T.MathUtils.clamp((-3.48 - logMean) * 0.32, -0.51, 1.05);
    } finally {
      this.pending = false;
    }
  }
  render(
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    dt: number,
    time: number,
    freeze: boolean,
    t: Record<string, boolean>,
    photo: boolean,
  ) {
    // Still photography: integrate a rotated subpixel grid in perceptual
    // space. All samples share the same world pose, exposure and simulation.
    const samples = (photo || freeze) && t.aa ? stillGrid : centre;
    const u = this.display.uniforms;
    this.mapColour.blending = samples.length > 1 ? T.AdditiveBlending : T.NoBlending;
    u.weight.value = 1 / samples.length;
    u.graded.value = (samples.length === 1 ? this.graded : this.accumulated).texture;
    const e = camera.projectionMatrix.elements,
      x = e[8],
      y = e[9];
    try {
      for (const [i, offset] of samples.entries()) {
        e[8] = x + (offset[0] * 2) / this.hdr.width;
        e[9] = y + (offset[1] * 2) / this.hdr.height;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        this.sample(scene, camera, dt, time, freeze, t, i);
      }
    } finally {
      this.renderer.autoClear = true;
      e[8] = x;
      e[9] = y;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    this.draw(this.display, null);
  }
  private sample(
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    dt: number,
    time: number,
    freeze: boolean,
    t: Record<string, boolean>,
    sample: number,
  ) {
    this.renderer.setRenderTarget(this.hdr);
    this.renderer.render(scene, camera);
    const u = this.display.uniforms;
    if (this.fixed === null && !freeze && !sample) {
      if (!this.pending && this.tick++ % 12 === 0) void this.measure();
      this.exposure = T.MathUtils.damp(this.exposure, this.target, this.exposure > this.target ? 6 : 1.1, dt);
    }
    u.ev.value = (this.fixed ?? (freeze ? 0 : this.exposure)) + this.bias;
    u.flash.value = +t.flashlight;
    u.haze.value = +t.haze;
    u.aa.value = +t.aa;
    u.time.value = time;
    u.grain.value = Number(t.grain && !freeze);
    if (t.haze) this.draw(this.scatter, this.air);
    u.source.value = this.hdr.texture;
    for (let i = 0; i < this.levels; i++) {
      u.threshold.value = i === 0 ? 1.15 : 0;
      this.draw(this.reduce, this.pyramid[i].down);
      u.source.value = this.pyramid[i].down.texture;
    }
    for (let i = this.levels - 2; i >= 0; i--) {
      u.localGlow.value = this.pyramid[i].down.texture;
      this.draw(this.expand, this.pyramid[i].up);
      u.source.value = this.pyramid[i].up.texture;
    }
    u.glow.value = u.source.value;
    this.renderer.autoClear = sample === 0;
    this.draw(this.mapColour, u.weight.value === 1 ? this.graded : this.accumulated);
    this.renderer.autoClear = true;
  }
}
