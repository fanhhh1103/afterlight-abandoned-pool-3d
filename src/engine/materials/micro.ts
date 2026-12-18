import * as T from "three";

// Evaluate periodic noise and cellular crazing once on the GPU. These are
// scalar fields, never painted colour, joint patterns or shaded albedo.
export function microstructure(renderer: T.WebGLRenderer) {
  const rt = new T.WebGLRenderTarget(2048, 2048, {
    wrapS: T.RepeatWrapping,
    wrapT: T.RepeatWrapping,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    depthBuffer: false,
  });
  const material = new T.ShaderMaterial({
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0,1);}`,
    fragmentShader: `varying vec2 v;
      float noiseHash(vec2 a,float period){
        vec3 p=fract(mod(a.xyx,period)*vec3(.1031,.103,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float value(float f){
        vec2 i=floor(v*f),q=fract(v*f);
        q=q*q*(3.-2.*q);
        return mix(mix(noiseHash(i,f),noiseHash(i+vec2(1,0),f),q.x),
          mix(noiseHash(i+vec2(0,1),f),noiseHash(i+1.,f),q.x),q.y);
      }
      float vein(vec2 uv){
        vec2 cell=floor(uv),f=fract(uv);
        vec2 best=vec2(9.);
        for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
          vec2 a=vec2(i,j);
          vec2 d=a+.92*vec2(noiseHash(cell+a,36.),noiseHash(cell+a+4.7,36.))-f;
          float r=dot(d,d);
          best=vec2(min(best.x,r),min(best.y,max(r,best.x)));
        }
        return 1.-smoothstep(.002,.039,best.y-best.x);
      }
      void main(){
        float a=value(8.)*.51+value(21.)*.28+value(62.)*.14+value(204.)*.07;
        float b=value(31.)*.51+value(81.)*.28+value(239.)*.14+value(791.)*.07;
        float c=vein(v*36.+vec2(value(117.),value(135.))*.14+value(520.)*.032);
        gl_FragColor=vec4(a,b,c,value(113.));
      }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  renderer.setRenderTarget(rt);
  renderer.render(quad, new T.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose();
  material.dispose();
  return rt.texture;
}
