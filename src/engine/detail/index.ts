import * as T from "three";
import { kinds } from "../materials/kinds";
import { randomSeed } from "../assets";

export async function scatter(scene: T.Scene, material: T.ShaderMaterial) {
  const worker = new Worker(new URL("./scatter.worker.ts", import.meta.url), { type: "module" });
  const chunks = await new Promise<Float32Array[]>((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      Trial.step(46 + data.done * 0.00016, "收集碎瓷、砂砾与漆片", data.done.toLocaleString() + " / 100,000");
      if (data.data) resolve(data.data);
    };
    worker.onerror = (e) => reject(Error(e.message));
    Trial.signal.addEventListener("abort", () => reject(Trial.signal.reason), { once: true });
  }).finally(() => worker.terminate());
  const g = new T.BufferGeometry();
  const points = [-1, 0, -0.38, 0.48, 0, -0.91, 0.85, 0, 0.66, -0.37, 0, 0.72, 0.19, 1, -0.03];
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  g.setIndex([0, 4, 1, 1, 4, 2, 2, 4, 3, 3, 4, 0, 0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  g.setAttribute("surface", new T.Float32BufferAttribute(Array(5).fill(kinds.shard), 1));
  g.setAttribute("color", new T.Float32BufferAttribute(Array(15).fill(1), 3));
  for (const key of ["uv", "uv2"]) g.setAttribute(key, new T.Float32BufferAttribute(Array(10).fill(0), 2));
  // Broken ceramic has a flat glazed face and a thin unglazed cross-section.
  const flake = new T.BufferGeometry();
  const rim = [
    [-1, -0.24],
    [0.3, -0.93],
    [0.82, -0.24],
    [0.49, 0.77],
    [-0.29, 0.62],
  ];
  const points2 = rim.flatMap(([x, z]) => [x, 1, z]).concat(rim.flatMap(([x, z]) => [x * 0.95, 0, z * 0.9]));
  const faces = [0, 2, 1, 0, 3, 2, 0, 4, 3];
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    faces.push(i, j, i + 5, i + 5, j, j + 5);
  }
  flake.setAttribute("position", new T.Float32BufferAttribute(points2, 3));
  flake.setIndex(faces);
  const flat = flake.toNonIndexed();
  flat.computeVertexNormals();
  flat.setAttribute("surface", new T.Float32BufferAttribute(Array(faces.length).fill(kinds.shard), 1));
  // Local normal identifies the glaze independently of world tilt. Interpolate
  // AO from a dark contact edge up the exposed biscuit, never across the face.
  flat.setAttribute("color", new T.Float32BufferAttribute(Array(faces.length * 3).fill(1), 3));
  flat.setAttribute(
    "uv",
    new T.Float32BufferAttribute(
      faces.flatMap((corner, i) => [
        flat.getAttribute("normal").getY(i) > 0.9 ? 1 : 0.5,
        corner >= 5 ? 0.26 : 1,
      ]),
      2,
    ),
  );
  flat.setAttribute("uv2", new T.Float32BufferAttribute(Array(faces.length * 2).fill(0), 2));
  const palette = [
    0x302821, 0x615843, 0x24231d, 0x594835, 0x948771, 0x68887c, 0x715446, 0xb8ae94, 0x857767, 0xd2cbb5,
  ].map((c) => new T.Color(c));
  const o = new T.Object3D(),
    meshes: T.InstancedMesh[] = [];
  let deadline = performance.now() + 3;
  for (const c of chunks) {
    const mesh = new T.InstancedMesh(c[5] < 4 ? g : flat, material, c.length / 8);
    mesh.name = "Shards";
    mesh.layers.set(2);
    for (let i = 0; i < c.length; i += 8) {
      const x = c[i],
        z = c[i + 2],
        s = c[i + 3];
      const slope =
        c[i + 1] < 0 ? (x < -1.8 && z > 4.1 ? -Math.atan((1.45 - 4.1 / 13) / 2.4) : -Math.atan(1 / 13)) : 0;
      const tilt = c[i + 7];
      // Lowest point of the tilted underside (minimum local X=-.95) rests on the slope.
      const lift = c[i + 5] < 4 ? 0.0002 : (0.95 * s * Math.sin(tilt)) / Math.cos(slope);
      o.position.set(x, c[i + 1] + lift, z);
      o.rotation.set(slope, c[i + 6], tilt);
      o.scale.set(s, c[i + 4], s * (0.52 + 0.44 * Math.sin(i * 3.44) ** 2));
      o.updateMatrix();
      mesh.setMatrixAt(i / 8, o.matrix);
      mesh.setColorAt(i / 8, palette[c[i + 5]]);
    }
    mesh.computeBoundingSphere();
    scene.add(mesh);
    meshes.push(mesh);
    if (performance.now() > deadline) {
      Trial.step(
        62 + (12 * meshes.length) / chunks.length,
        "上传碎屑实例",
        meshes.length + " / " + chunks.length,
      );
      await Trial.paint();
      deadline = performance.now() + 3;
    }
  }
  return (eye: T.Vector3) => {
    for (const m of meshes) m.visible = eye.distanceToSquared(m.boundingSphere!.center) < 9.5 ** 2;
  };
}

export function dust(scene: T.Scene, uniforms: T.ShaderMaterial["uniforms"]) {
  const random = randomSeed(8207),
    points = [];
  for (let i = 0; i < 5200; i++) points.push(random() * 20 - 5.3, random() * 4.5 - 0.1, random() * 16 - 8);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    vertexShader: `uniform float uTime,uFlash;uniform vec3 uRay,uEye;uniform mat4 uSunVP;
      uniform highp sampler2DShadow uSunDepth;varying float alpha;
      void main(){
        vec3 p=position+.095*sin(position.zxy*4.+uTime*vec3(.53,.45,.71));
        vec3 d=p-uEye;
        alpha=texture(uSunDepth,(uSunVP*vec4(p,1.)).xyz)*.25;
        alpha+=uFlash*smoothstep(.93,.99,dot(normalize(d),uRay))*.43*exp(-.24*length(d));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=clamp(8./gl_Position.w,1.,4.);
      }`,
    fragmentShader: `varying float alpha;void main(){
      gl_FragColor=vec4(1.,.78,.42,alpha*(1.-smoothstep(.1,.5,length(gl_PointCoord-.5))));
    }`,
  });
  const motes = new T.Points(g, mat);
  scene.add(motes);
  return motes;
}
