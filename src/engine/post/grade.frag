varying vec2 v;
uniform sampler2D hdr,depth,air,glow;
uniform vec2 texel;
uniform float ev,haze,weight;

float contact(float z){
  float occlusion=0.;
  for(int i=0;i<4;i++){
    vec2 r=vec2(cos(float(i)*2.4),sin(float(i)*2.4))*texel*(2.+float(i)*2.8);
    float a=1.-texture2D(depth,v+r).r;
    float b=1.-texture2D(depth,v-r).r;
    float rel=(a+b-2.*z)/max(z,.0001);
    occlusion+=smoothstep(.0003,.025,rel)*(1.-smoothstep(.04,.24,rel));
  }
  return 1.-occlusion*.115;
}
vec3 inscattering(float z){
  vec2 size=vec2(textureSize(air,0)),at=v*size-.5;
  vec2 base=floor(at);
  vec3 sum=vec3(0.);
  float total=0.;
  // Air alpha is the unfiltered inverse-depth proxy of this low-res ray.
  for(int j=0;j<=1;j++)for(int i=0;i<=1;i++){
    vec2 q=base+vec2(i,j),d=q-at;
    vec4 tap=texture2D(air,(q+.5)/size);
    float dz=abs(z-tap.a)/max(.0005,max(z,tap.a));
    float w=(1.-abs(d.x))*(1.-abs(d.y))*exp2(-14.*dz);
    sum+=w*tap.rgb;total+=w;
  }
  return sum/max(total,.0001);
}
vec3 aces(vec3 c){
  return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);
}
void main(){
  float z=1.-texture2D(depth,v).r;
  vec3 c=texture2D(hdr,v).rgb*contact(z);
  if(haze>0.)c+=inscattering(z);
  c+=texture2D(glow,v).rgb*vec3(.112,.068,.036);
  c*=exp2(ev)*.92*(1.-.74*dot(v-.5,v-.5));
  c=aces(c);
  c=mix(vec3(dot(c,vec3(.299,.587,.114))),c,.80);
  c+=vec3(.003,.005,.008)*exp(-c*15.);
  gl_FragColor=vec4(weight*pow(max(c,vec3(0.)),vec3(1./2.2)),1.);
}
