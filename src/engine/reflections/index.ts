import * as T from "three";
import type { XYZ } from "../assets";

const hdr = { type: T.HalfFloatType, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true } as const;
function mirror(y: number, bounds: T.Box3, width: number, receiver: T.Object3D, slot: number) {
  // Resolve thin window bars and leaves in the source reflection too. A
  // subpixel flip here survives any amount of sampling of the main camera.
  const target = new T.WebGLRenderTarget(width, Math.floor((width * 9) / 16), { ...hdr, samples: 4 });
  const virtual = new T.PerspectiveCamera(),
    vp = new T.Matrix4(),
    look = new T.Vector3();
  const plane = new T.Plane(),
    clip = new T.Vector4(),
    corner = new T.Vector4();
  const previous = new T.Vector3(Infinity, Infinity, Infinity),
    orientation = new T.Quaternion();
  function draw(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    frustum: T.Frustum,
    force: boolean,
    frame: number,
  ) {
    if (!frustum.intersectsBox(bounds) || camera.position.y <= y) return;
    // Reproject the previous mirror when the observer is only breathing.
    // Walking, turning, relighting and all explicit probe renders remain live.
    if (
      !force &&
      frame % 9 !== slot &&
      previous.distanceToSquared(camera.position) < 0.003 ** 2 &&
      orientation.angleTo(camera.quaternion) < 0.0008
    )
      return;
    // Spread idle mirror refreshes and CCTV over different frames.
    previous.copy(camera.position);
    orientation.copy(camera.quaternion);
    virtual.position.copy(camera.position);
    virtual.position.y = 2 * y - camera.position.y;
    camera.getWorldDirection(look);
    look.y = -look.y;
    virtual.up.set(0, -1, 0);
    virtual.lookAt(look.add(virtual.position));
    virtual.updateMatrixWorld();
    virtual.projectionMatrix.copy(camera.projectionMatrix);
    // Replace near clipping plane with the water plane (Lengyel). Keep
    // everything above it, including the room across the threshold.
    plane.normal.set(0, 1, 0);
    plane.constant = -y;
    plane.applyMatrix4(virtual.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const e = virtual.projectionMatrix.elements;
    // Guard band for perturbed rays. True water may use the entire mirror
    // without changing to a cube reflection at the viewport edge.
    e[0] *= 0.94;
    e[5] *= 0.94;
    corner.set(Math.sign(clip.x) / e[0], Math.sign(clip.y) / e[5], -1, (1 + e[10]) / e[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    e[2] = clip.x;
    e[6] = clip.y;
    e[10] = clip.z + 1;
    e[14] = clip.w;
    vp.multiplyMatrices(virtual.projectionMatrix, virtual.matrixWorldInverse);
    renderer.setRenderTarget(target);
    receiver.visible = false;
    renderer.render(scene, virtual);
    receiver.visible = true;
    renderer.setRenderTarget(null);
  }
  return { target, vp, draw };
}

export function reflections(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  mat: T.ShaderMaterial,
  screens: T.Mesh,
) {
  const u = mat.uniforms;
  const tile = scene.getObjectByName("poolFloor")!;
  const pool = mirror(
    -1.208,
    new T.Box3(new T.Vector3(-3.21, -1.46, 0), new T.Vector3(3.21, -0.94, 6.51)),
    1280,
    tile,
    1,
  );
  const deep = mirror(
    -1.785,
    new T.Box3(new T.Vector3(-3.21, -2, -6.51), new T.Vector3(3.21, -1.44, 0)),
    640,
    tile,
    3,
  );
  u.uDeepVP.value = deep.vp;
  const plant = mirror(
    0.006,
    new T.Box3(new T.Vector3(5.89, -0.02, -1.71), new T.Vector3(15.41, 0.02, 1.71)),
    1280,
    scene.getObjectByName("corridorFloor")!,
    2,
  );
  u.uPoolVP.value = pool.vp;
  u.uPlantVP.value = plant.vp;
  const captures: [string, XYZ][] = [
    ["uCourt", [-0.8, 1.23, 1.1]],
    ["uShade", [4.15, 1.53, -1.65]],
    ["uPlant", [10, 1.55, 0]],
  ];
  const cameras = captures.map(([key, p]) => {
    const target = new T.WebGLCubeRenderTarget(192, hdr);
    const camera = new T.CubeCamera(0.05, 100, target);
    camera.position.set(...p);
    return { key, target, camera };
  });
  const cctv = new T.PerspectiveCamera(68, 1.6, 0.04, 105);
  const angles: [XYZ, XYZ][] = [
    [
      [-4.85, 3.71, -8.4],
      [1.05, 0.18, 4.5],
    ],
    [
      [0.3, 4.24, 1.4],
      [-3.5, 0, -0.5],
    ],
    [
      [2.87, 2.78, -0.46],
      [-0.96, 0.22, 1.06],
    ],
    [
      [2.61, 2.99, -7.71],
      [-2.37, 0.13, 1.9],
    ],
    [
      [2.45, 3.34, 7.78],
      [-0.95, 0.53, -1.96],
    ],
    [
      [-4.45, 3.15, 7.2],
      [0.4, 0.76, -3.73],
    ],
  ];
  const feed = new T.WebGLRenderTarget(1440, 600, { type: T.HalfFloatType });
  feed.scissorTest = true;
  let channel = 0;
  const frustum = new T.Frustum(),
    vp = new T.Matrix4();
  function capture() {
    u.uReflect.value = 0;
    screens.visible = false;
    for (const c of cameras) u[c.key].value = null;
    for (const c of cameras) c.camera.update(renderer, scene);
    for (const c of cameras) u[c.key].value = c.target.texture;
    screens.visible = true;
  }
  function draw(camera: T.PerspectiveCamera, enabled: boolean, refresh: boolean, frame: number) {
    frustum.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    u.uReflect.value = Number(enabled);
    u.uPlanar.value = 0;
    u.uPoolMirror.value = u.uPlantMirror.value = u.uDeepMirror.value = null;
    if (refresh || (frame % 4 === 0 && frustum.intersectsObject(screens))) {
      screens.visible = false;
      u.uVideo.value = null;
      for (let i = 0; i < (refresh ? 6 : 1); i++) {
        const k = refresh ? i : channel++ % 6;
        const [eye, subject] = angles[k];
        cctv.position.set(...eye);
        cctv.lookAt(...subject);
        feed.viewport.set((k % 3) * 480, Math.floor(k / 3) * 300, 480, 300);
        feed.scissor.copy(feed.viewport);
        renderer.setRenderTarget(feed);
        renderer.render(scene, cctv);
      }
      renderer.setRenderTarget(null);
      u.uVideo.value = feed.texture;
      screens.visible = true;
    }
    if (!enabled) return;
    const force = refresh || u.uFlash.value > 0;
    pool.draw(renderer, scene, camera, frustum, force, frame);
    deep.draw(renderer, scene, camera, frustum, force, frame);
    plant.draw(renderer, scene, camera, frustum, force, frame);
    u.uDeepMirror.value = deep.target.texture;
    u.uPoolMirror.value = pool.target.texture;
    u.uPlantMirror.value = plant.target.texture;
    u.uPlanar.value = 1;
  }
  return { capture, draw };
}
