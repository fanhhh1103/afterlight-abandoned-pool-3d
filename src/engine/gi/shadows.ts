import * as T from "three";

export const sunDir = new T.Vector3(-0.86, 0.31, -0.39).normalize();

// Depth-only passes for the architectural material and the fog integrator.
// Use hardware comparison samplers. Freeze the sun pass after construction.
function projection(size: number, light: T.DirectionalLight | T.SpotLight) {
  const depth = new T.DepthTexture(size, size, T.UnsignedIntType);
  depth.compareFunction = T.LessEqualCompare;
  depth.magFilter = depth.minFilter = T.LinearFilter;
  const target = new T.WebGLRenderTarget(size, size, { depthTexture: depth, format: T.RedFormat });
  light.shadow.mapSize.setScalar(size);
  const opaque = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
  return {
    depth,
    matrix: light.shadow.matrix,
    draw(renderer: T.WebGLRenderer, scene: T.Scene) {
      light.updateMatrixWorld();
      light.target.updateMatrixWorld();
      light.shadow.updateMatrices(light as T.SpotLight & T.DirectionalLight);
      light.shadow.camera.layers.set(1);
      scene.overrideMaterial = opaque;
      renderer.setRenderTarget(target);
      renderer.render(scene, light.shadow.camera);
      renderer.setRenderTarget(null);
      scene.overrideMaterial = null;
    },
  };
}
export function shadows() {
  const sun = new T.DirectionalLight(0xffd49a, 6.6);
  sun.position.copy(sunDir).multiplyScalar(29);
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 9, bottom: -9, near: 0.2, far: 52 });
  sun.shadow.camera.updateProjectionMatrix();
  const beam = new T.SpotLight(0xfff6e4, 32, 18, 0.44, 0.72);
  beam.shadow.camera.near = 0.05;
  const solar = projection(4096, sun),
    torch = projection(1024, beam);
  const ray = new T.Raycaster(),
    hit = new T.Vector3(),
    tint = new T.Color(),
    normal = new T.Vector3();
  const forward = new T.Vector3();
  return {
    solar,
    torch,
    hit,
    tint,
    normal,
    forward,
    origin: beam.position,
    aim(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, colliders: T.Mesh[]) {
      camera.getWorldDirection(forward);
      beam.position.copy(camera.position);
      beam.target.position.copy(beam.position).add(forward);
      torch.draw(renderer, scene);
      ray.set(beam.position, forward);
      ray.far = beam.distance;
      const first = ray.intersectObjects(colliders, false)[0];
      tint.setScalar(0);
      if (first?.face) {
        normal.copy(first.face.normal).transformDirection(first.object.matrixWorld);
        if (normal.dot(forward) > 0) normal.negate();
        hit.copy(first.point).addScaledVector(normal, 0.025);
        const colors = (first.object as T.Mesh).geometry.getAttribute("color");
        tint
          .fromBufferAttribute(colors, first.face.a)
          .multiplyScalar((Math.max(0, -normal.dot(forward)) * 3) / (1 + first.distance ** 2 * 0.36));
      }
    },
  };
}
export type Shadows = ReturnType<typeof shadows>;
