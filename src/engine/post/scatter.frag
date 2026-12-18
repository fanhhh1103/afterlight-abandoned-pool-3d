varying vec2 v;
uniform highp sampler2DShadow sunDepth,torchDepth;
uniform sampler2D depth;
uniform mat4 invProjection,world,solar,torch;
uniform float flash;
uniform vec3 beam,sun;
const float g=.76;
float phaseHG(float mu) {
  float t=1.+g*g-2.*g*clamp(mu,-1.,1.);
  return (1.-g*g)/(12.5663706*t*sqrt(t));
}
void main(){
  float z=texture2D(depth,v).r;
  vec4 p=invProjection*vec4(v*2.-1.,z*2.-1.,1.);
  vec3 offset=mat3(world)*p.xyz/p.w;
  float stride=min(20.,length(offset))/40.;
  vec3 ray=normalize(offset),eye=world[3].xyz;
  float shine=0.,cone=0.;
  vec3 industrial=vec3(0.);
  // Stratify along each ray. Use a different offset per stratum to avoid sheets.
  float j=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<40;i++){
    float d=(float(i)+fract(j+float(i)*.618034))*stride;
    vec3 q=eye+ray*d;
    if(abs(q.x)<5.5&&abs(q.z)<9.)
      shine+=texture(sunDepth,(solar*vec4(q,1.)).xyz);
    if(q.x>5.9&&q.x<15.4&&abs(q.z)<1.7&&q.y<2.944){
      float lamp=clamp(floor((q.x-7.3)/3.1+.5),0.,2.);
      vec3 r=q-vec3(7.3+lamp*3.1,2.944,0.);
      float intensity=smoothstep(.66,.96,-r.y/max(length(r),.001))/(1.+dot(r,r));
      vec3 hue=lamp==1.?vec3(1.,.59,.26):vec3(.45,.81,1.);
      industrial+=hue*intensity*(lamp==0.?.78:1.);
    }
    if(flash>0.&&d<15.){
      vec4 sp=torch*vec4(q,1.);
      cone+=texture(torchDepth,sp.xyz/sp.w)/(1.+d*d);
    }
  }
  float forward=phaseHG(dot(sun,ray));
  vec3 light=vec3(1.,.682,.326)*shine*(.009+.126*forward/(1.+.55*forward));
  light+=vec3(1.,.94,.81)*cone*.023*smoothstep(.909,.99,dot(beam,ray));
  gl_FragColor=vec4(stride*(light+industrial*.028),1.-z);
}
