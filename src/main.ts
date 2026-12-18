import * as T from "three";
import { attachDimillianProbe } from "../dimillian-studio/probe/dimillian-probe";
import { loadAssets } from "./engine/assets";
import { Player, roomAt } from "./engine/player";
import { Soundscape } from "./engine/audio";
import { dust, scatter } from "./engine/detail";
import { shadows } from "./engine/gi/shadows";
import { surfaces, skyDome } from "./engine/materials";
import { reflections } from "./engine/reflections";
import { Film } from "./engine/post";
import { Build } from "./scene/build";
import { courtyard } from "./scene/courtyard";
import { artwork } from "./scene/enamel";
import { roofAndWindows, poolDetails, eastWing } from "./scene/hall";
import { plant } from "./scene/plant";
import { views, thresholds } from "./scene/views";

async function start() {
  const stage = async (n: number, label: string) => {
    Trial.signal.throwIfAborted();
    Trial.step(n, label);
    await Trial.paint();
  };
  const canvas = document.querySelector("canvas")!;
  await stage(2, "检查 WebGL 2 与浮点渲染支持");
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    powerPreference: "high-performance",
  });
  if (!context || !context.getExtension("EXT_color_buffer_float"))
    throw Error("请使用支持 WebGL 2 浮点色彩缓冲的浏览器并打开硬件加速。");
  const renderer = new T.WebGLRenderer({ canvas, context });
  renderer.info.autoReset = false;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(65, 1, 0.035, 110);
  camera.rotation.order = "YXZ";
  camera.layers.enable(2);
  const player = new Player(views[0].pose);
  const audio = new Soundscape();
  const shadow = shadows();
  const film = new Film(renderer, camera, shadow);
  await stage(5, "读取釉面、石灰和铁锈底纹");
  const assets = await loadAssets();
  const mat = surfaces(renderer, assets, shadow, artwork());
  const u = mat.uniforms;
  const b = new Build(scene, mat);
  scene.add(skyDome());
  await stage(34, "对齐光照图与建筑表面");
  b.architecture(assets.atlas);
  roofAndWindows(b);
  await stage(37, "装配挑廊、暖气管与池岸");
  eastWing(b);
  poolDetails(b);
  await stage(39, "种植外院树木");
  courtyard(b);
  await stage(42, "连接沙缸、管线与监控台");
  const monitors = plant(b);
  await stage(46, "生成十万片碎瓷和砂砾");
  const cull = await scatter(scene, mat);
  const particles = dust(scene, u);
  const mirror = reflections(renderer, scene, mat, monitors);
  let frozen = false,
    ready = false,
    photo = false,
    rebuild = true,
    time = 0,
    frame = 0;
  const t: Record<string, boolean> = {
    nativeResolution: true,
    reflections: true,
    bouncedLight: true,
    cameraMotion: true,
    haze: true,
    aa: true,
    grain: true,
    flashlight: false,
  };
  function resize() {
    const scale = t.nativeResolution ? devicePixelRatio : Math.min(devicePixelRatio, 1) * 0.72;
    const w = photo ? 3840 : Math.round(innerWidth * scale),
      h = photo ? 2160 : Math.round(innerHeight * scale);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    film.resize(w, h);
  }
  resize();
  addEventListener("resize", () => {
    resize();
    if (ready && frozen) render();
  });
  function transform() {
    const p = player.cameraPose(time, !frozen && t.cameraMotion);
    camera.position.set(p.x, p.y, p.z);
    camera.rotation.set(p.pitch, p.yaw, 0, "YXZ");
    camera.updateMatrixWorld();
  }
  transform();
  await stage(75, "预编译釉面与反射着色器");
  let shaderError = "";
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    shaderError = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].join(" ");
    console.error(shaderError);
  };
  await renderer.compileAsync(scene, camera);
  await stage(83, "计算拱窗、枝叶与廊柱投影");
  shadow.solar.draw(renderer, scene);
  shadow.aim(renderer, scene, camera, b.colliders);
  await stage(88, "采集大厅、廊下和机房的反射探针");
  function bakeMirrors() {
    u.uFlash.value = 0;
    particles.visible = false;
    mirror.capture();
    rebuild = false;
  }
  bakeMirrors();
  function render(dt = 0, force = true) {
    renderer.info.reset();
    transform();
    cull(camera.position);
    u.uTime.value = frozen ? 0 : time;
    if (rebuild) bakeMirrors();
    particles.visible = t.haze;
    u.uFlash.value = +t.flashlight;
    if (t.flashlight) shadow.aim(renderer, scene, camera, b.colliders);
    mirror.draw(camera, t.reflections, force, frame);
    film.render(scene, camera, dt, u.uTime.value, frozen, t, photo);
    if (shaderError) throw Error(shaderError);
  }
  const keys = new Set<string>();
  const unlock = () => {
    void audio.start();
  };
  audio.update(player.pose);
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    unlock();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    player.pose.yaw -= e.movementX * 0.003;
    player.pose.pitch = T.MathUtils.clamp(player.pose.pitch - e.movementY * 0.003, -1.51, 1.51);
    if (frozen) render();
  });
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof Element && e.target.matches("input, select, textarea")) return;
    if (e.code === "Space") {
      e.preventDefault();
      if (e.repeat || frozen || !ready) return;
      if (!audio.stream) unlock();
      player.requestJump();
      return;
    }
    if (!e.repeat && !audio.stream) unlock();
    keys.add(e.code);
  });
  window.addEventListener("keyup", (e) => keys.delete(e.code));
  window.addEventListener("blur", () => keys.clear());
  await stage(96, "绘制第一帧并校准相机");
  attachDimillianProbe({
    views,
    thresholds,
    hooks: {
      applyPose(p, fov = 65) {
        player.setPose(p);
        audio.update(p);
        camera.fov = fov;
        camera.updateProjectionMatrix();
      },
      readPose: () => ({ room: roomAt(player.pose.x), pose: { ...player.pose } }),
      renderNow: () => render(),
      onToggle(key, enabled) {
        if (key === "bouncedLight" && t[key] !== enabled) {
          u.uBounceScale.value = +enabled;
          rebuild = true;
        }
        t[key] = enabled;
        if (key === "nativeResolution") resize();
      },
      onFixedExposure(ev) {
        film.fixed = ev;
      },
      onExposureBias(value) {
        film.bias = value;
      },
      onDeterministic(enabled) {
        frozen = enabled;
        if (enabled) player.freeze();
        rebuild = true;
      },
      getAudioStream: () => audio.start(),
      getCanvas: () => canvas,
      readCamera: () => ({
        x: camera.position.x,
        y: camera.position.y,
        z: camera.position.z,
        yaw: camera.rotation.y,
        pitch: camera.rotation.x,
        fov: camera.fov,
      }),
      photoSize(enabled) {
        photo = enabled;
        resize();
      },
      isReady: () => ready,
      readRendererStats: () => ({
        renderWidth: canvas.width,
        renderHeight: canvas.height,
        dpr: canvas.width / innerWidth,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
        workerQueue: 0,
        workerDiscards: 0,
        grounded: player.grounded,
        footstepCount: player.footstepCount,
      }),
    },
  });
  render();
  Trial.signal.throwIfAborted();
  await Trial.ready();
  ready = document.getElementById("trial")!.hidden;
  let last = performance.now();
  function loop(now: number) {
    const dt = Math.min(0.12, (now - last) * 0.001);
    last = now;
    if (!frozen) {
      time += dt;
      player.update(dt, keys, audio);
      audio.update(player.pose);
      render(dt, false);
      frame++;
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}
start().catch((error) => {
  Trial.fail(error);
  console.error(error);
});
