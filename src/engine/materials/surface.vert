attribute float surface;
attribute vec2 uv2;
uniform highp sampler3D uGrid;
uniform vec3 uGridMin,uSpan,uDims;
uniform float uTime,uBounceScale;
varying vec3 pos,base,N,probe;
varying vec2 chart,st;
flat out int kind;
vec3 sampleProbe(highp sampler3D volume,vec3 q,vec3 n,float first) {
  vec3 z=(vec3(0.,2.,4.)+q.z+step(n,vec3(0.))+first)/12.;
  vec3 w=n*n;
  return texture(volume,vec3(q.xy,z.x)).rgb*w.x+
         texture(volume,vec3(q.xy,z.y)).rgb*w.y+
         texture(volume,vec3(q.xy,z.z)).rgb*w.z;
}
void main(){
  pos=position;
  base=color;
  N=normal;
  kind=int(surface+.5);
  #ifdef USE_INSTANCING
    if(uv.x>.25){
      // Clip the free end differently on each shard while keeping its bearing
      // corner (negative X) and the two sides of its rim aligned.
      vec2 t=fract(instanceMatrix[3].xz*vec2(31.3,51.7));
      pos.z*=1.-.57*t.x*max(0.,pos.x);
      pos.x-=.39*t.y*max(pos.x+.18,0.)*max(0.,-pos.z);
    }
    pos=(instanceMatrix*vec4(pos,1.)).xyz;
    mat3 basis=mat3(instanceMatrix);
    N=normalize(basis*(normal/vec3(dot(basis[0],basis[0]),dot(basis[1],basis[1]),dot(basis[2],basis[2]))));
    base*=instanceColor;
  #endif
  if(kind==K_leaf)
    pos.xz+=.021*vec2(sin(uTime*.87+pos.y*2.+pos.z),cos(uTime*.63+pos.x+pos.y));
  chart=uv2; st=uv;
  probe=vec3(0.);
  if(kind>=20){
    vec3 q=(clamp((pos-uGridMin)/uSpan,0.,1.)*(uDims-1.)+.5)/uDims;
    probe=sampleProbe(uGrid,q,N,0.)+sampleProbe(uGrid,q,N,6.)*uBounceScale;
  }
  gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}
