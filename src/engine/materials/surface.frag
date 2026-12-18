uniform sampler2D uCement,uCeramic,uRust,uArt,uLight,uMicro,uVideo;
uniform highp sampler2DShadow uSunDepth,uTorchDepth;
uniform samplerCube uCourt,uShade,uPlant;
uniform sampler2D uPoolMirror,uDeepMirror,uPlantMirror;
uniform mat4 uPoolVP,uDeepVP,uPlantVP,uSunVP,uTorchVP;
uniform vec3 uSun,uEye,uRay,uHit,uTint,uHitN;
uniform float uTime,uBounceScale,uReflect,uFlash,uPlanar;
varying vec3 pos,base,N,probe;
varying vec2 chart,st;
flat in int kind;
// FINISH

vec3 decodeLight(vec3 x){
  vec3 t=pow(x,vec3(2.2));
  return t/max(1.-t,vec3(.001));
}
float sunVisibility(vec3 p,vec3 n){
  vec3 s=(uSunVP*vec4(p+n*.006,1.)).xyz;
  s.z-=.000094;
  if(any(greaterThan(abs(s-.5),vec3(.5))))return 1.;
  vec2 o=vec2(.72,-.72)/4096.;
  return .25*(texture(uSunDepth,s+vec3(o.xx,0))+texture(uSunDepth,s+vec3(o.xy,0))+
    texture(uSunDepth,s+vec3(o.yx,0))+texture(uSunDepth,s+vec3(o.yy,0)));
}
// A straight segment may only cross the partition inside BOTH clear rectangles.
bool visiblePortal(vec3 a,vec3 b){
  for(int i=0;i<2;i++){
    float x=5.5+.4*float(i);
    if((a.x-x)*(b.x-x)<0.){
      vec2 yz=mix(a.yz,b.yz,(x-a.x)/(b.x-a.x));
      if(abs(yz.y)>.7||yz.x<0.||yz.x>2.35)return false;
    }
  }
  return true;
}
vec3 flashlight(vec3 n){
  vec3 L=uEye-pos;
  float r=length(L);
  L/=max(r,.001);
  float cone=smoothstep(.909,.985,-dot(L,uRay));
  vec3 c=vec3(0);
  if(cone>0.&&r<17.){
    vec4 shadow=uTorchVP*vec4(pos+n*.004,1.);
    c=vec3(1.,.941,.821)*cone*texture(uTorchDepth,shadow.xyz/shadow.w-vec3(0,0,.00016))*sat(dot(L,n))*14./(1.+r*r);
  }
  vec3 dp=pos-uHit;
  vec3 to=dp/max(.001,length(dp));
  if(visiblePortal(uHit,pos))
    c+=uBounceScale*uTint*sat(dot(to,uHitN))*sat(dot(-to,n))/(1.+2.3*dot(dp,dp));
  return c;
}
vec3 environment(vec3 dir,float rough){
  float depth=rough*6.3;
  float hall=smoothstep(.05,4.35,pos.x);
  float door=smoothstep(3.9,7.5,pos.x);
  return mix(mix(textureLod(uCourt,dir,depth).rgb,textureLod(uShade,dir,depth).rgb,hall),
             textureLod(uPlant,dir,depth).rgb,door);
}
vec3 specular(Finish m,vec3 v,float sunlit){
  vec3 n=m.normal;
  vec3 dir=reflect(-v,n);
  float cosV=sat(dot(n,v));
  vec3 F0=mix(vec3(.04),m.albedo,m.metal);
  vec3 F=F0+(1.-F0)*pow(1.-cosV,5.);
  vec3 radiance=environment(dir,m.rough);
  if(uPlanar>0.&&m.water>0.&&(kind==K_poolFloor||kind==K_corridorFloor)){
    bool hall=kind==K_poolFloor;
    bool deep=m.deep>.5;
    // Project the incoming ray mirrored about each horizontal water surface.
    float y=hall?(deep?-1.785:-1.208):.006;
    vec4 h=(hall?(deep?uDeepVP:uPoolVP):uPlantVP)*vec4(pos.x,2.*y-pos.y,pos.z,1.);
    vec2 uv=h.xy/h.w*.5+.5+n.xz*mix(.006,.022,m.water);
    vec3 reflected=hall?(deep?textureLod(uDeepMirror,uv,m.rough*5.).rgb:textureLod(uPoolMirror,uv,m.rough*5.).rgb):textureLod(uPlantMirror,uv,m.rough*5.).rgb;
    radiance=mix(radiance,reflected,m.water);
  }
  float a2=pow(max(.065,m.rough),4.);
  vec3 h=normalize(v+uSun);
  float hn=sat(dot(n,h)), ln=sat(dot(n,uSun)), k=pow(m.rough+1.,2.)*.125;
  float d=1.-hn*hn*(1.-a2);
  float distribution=a2/(3.14159*d*d+.00000001);
  float g=.25/max(.001,mix(cosV,1.,k)*mix(ln,1.,k));
  vec3 sunGlint=vec3(6.6,4.,1.95)*sunlit*min(26.,ln*distribution*g);
  return m.spec*F*(sunGlint+radiance*mix(1.,3.15,m.water))*(1.-.81*m.rough*m.rough);
}
// The bulb filaments are too small for a cube mip. Evaluate their
// specular lobes here, keeping diffuse transport in the path-traced atlas.
vec3 filament(Finish m,vec3 view){
  vec3 sum=vec3(0);
  for(int i=0;i<3;i++){
    vec3 delta=vec3(7.3+3.1*float(i),2.944,0.)-pos;
    vec3 lamp=i==1?vec3(1.0,.51,.23):vec3(.43,.82,1.);
    vec3 L=normalize(delta);
    vec3 dirToLight=-L;
    float shade=smoothstep(-.12,.38,-dirToLight.y)*smoothstep(.0,.04,-dirToLight.y);
    lamp*=shade*(i==0?.78:1.);
    vec3 H=normalize(L+view);
    float a=pow(max(.17,m.rough),4.);
    float nh=sat(dot(H,m.normal));
    float d=1.-nh*nh*(1.-a);
    float spec=a/(3.14159*d*d);
    float f=.04+.96*pow(1.-sat(dot(H,view)),5.);
    sum+=lamp*sat(dot(L,m.normal))*spec*f/(1.+dot(delta,delta));
  }
  return sum*m.spec;
}
// Blur in local CRT coordinates. Clamp each tap to the centres of the
// outermost texels of this screen so the six feeds can never bleed together.
vec3 feedTap(vec2 cell,vec2 uv,vec2 offset){
  vec2 dims=vec2(480.,300.);
  vec2 pixel=clamp(uv*dims+offset,vec2(.5),dims-.5);
  return texture2D(uVideo,(cell*dims+pixel)/vec2(1440.,600.)).rgb;
}
vec3 monitor(vec3 view){
  vec2 q=st*2.-1.;
  float r=dot(q,q);
  vec2 uv=.5+.464*q*(1.+.074*r);
  vec2 cell=vec2(clamp(floor(pos.z/.69+1.5),0.,2.),step(1.57,pos.y));
  float snow=0.;
  if(cell.x==2.&&cell.y==1.){
    float frame=floor(uTime*24.);
    float burst=smoothstep(.90,.995,sin(.78*uTime-1.4));
    float line=hash(vec2(floor(uv.y*260.),frame));
    uv.x+=.0038*burst*(line-.5);
    snow=burst*(hash(floor(uv*vec2(420.,278.))+frame)-.5)*.081;
  }
  float span=clamp(fwidth(uv.x)*200.,1.,3.);
  vec2 a=vec2(.65,.28)*span,b=vec2(-a.y,a.x);
  vec3 raw=.25*(feedTap(cell,uv,a)+feedTap(cell,uv,-a)+feedTap(cell,uv,b)+feedTap(cell,uv,-b));
  vec3 halo=.25*(feedTap(cell,uv,3.6*a)+feedTap(cell,uv,-3.6*a)+feedTap(cell,uv,3.6*b)+feedTap(cell,uv,-3.6*b));
  float luminance=dot(raw,vec3(.27,.64,.09));
  float scan=.77+.205*cos(uv.y*6.283185*137.+.2*sin(uTime*5.))*(1.-smoothstep(.36,.99,fwidth(uv.y)*137.));
  vec3 phosphor=mix(vec3(luminance)*base,raw*base,.28);
  vec3 crt=phosphor/(.48+luminance)*1.58*scan+base*min(.15,.069*max(0.,dot(halo,vec3(.25,.65,.1))-.38));
  float falloff=(1.-smoothstep(.86,1.06,max(abs(q.x),abs(q.y))))*(1.-.31*r);
  vec3 glassN=normalize(normalize(N)+vec3(.0,q.y*.175,q.x*.207));
  float clearcoat=.065+.81*pow(1.-sat(dot(glassN,view)),5.);
  vec3 reflection=reflect(-view,glassN);
  vec3 glass=environment(reflection,.14)*clearcoat;
  vec3 lamp=normalize(vec3(13.5,2.944,0.)-pos);
  glass+=vec3(.21,.33,.37)*pow(sat(dot(lamp,reflection)),116.);
  return uReflect*glass+vec3(.005,.011,.009)+(crt+snow)*falloff;
}
vec3 indicatorSpill(vec3 p){
  // Six panel LEDs on each recorder, centres match plant.ts.
  float row=clamp(round(p.z/.69),-1.,1.);
  float z=p.z-row*.69;
  vec3 c=vec3(0.);
  for(int i=0;i<6;i++){
    vec3 r=vec3(p.x-14.316,p.y-.857,z-.106-.026*float(i));
    c+=(mod(row+1.+float(i),4.)==0.?vec3(.049,.018,.003):vec3(.006,.044,.017))*exp(-1350.*dot(r,r));
  }
  return c;
}
void main(){
  vec3 raw=normalize(N)*(gl_FrontFacing?1.:-1.);
  vec3 v=cameraPosition-pos;
  float dist=length(v); v/=max(.0001,dist);
  if(kind==K_bulb){
    float trim=(pos.x<8.&&pos.y>2.7)?.78:1.;
    gl_FragColor=vec4(base*5.*trim,1.);return;
  }
  if(kind==K_screen){gl_FragColor=vec4(monitor(v),1.);return;}
  bool exterior=pos.x< -5.65||pos.z< -9.14;
  float lit=sunVisibility(pos,raw);
  if(kind==K_leaf){
    float transmission=abs(dot(raw,uSun));
    gl_FragColor=vec4(base*(vec3(.58,.69,.69)+vec3(4.7,3.1,1.51)*lit*(.32+transmission)),1.);
    return;
  }
  vec3 indirect=probe;
  if(kind<20){
    indirect=decodeLight(texture2D(uLight,chart*vec2(1.,.5)).rgb)+uBounceScale*decodeLight(texture2D(uLight,chart*vec2(1.,.5)+vec2(0.,.5)).rgb);
  }
  // Photometric trim of the three caged lights. Scale their baked sky
  // and indirect contributions together, never add a constant fill.
  float plantBlend=smoothstep(5.45,7.2,pos.x);
  indirect*=mix(vec3(.974,.921,1.005),vec3(2.65,2.85,3.04),plantBlend);
  if(kind==K_sign)indirect*=1.56;
  if(exterior)indirect=vec3(.59,.67,.74);
  Finish m=weather(pos,raw,dist);
  vec3 illumination=indirect+lit*vec3(6.6,4.,1.95)*sat(dot(m.normal,uSun));
  if(uFlash>0.)illumination+=flashlight(m.normal);
  vec3 result=m.albedo*illumination*(1.-m.metal*.55)*m.ao;
  if(uReflect>0.&&m.spec>.01)result+=specular(m,v,lit)*m.ao;
  float alpha=kind==K_glass?.079+smoothstep(.48,.81,stain(pos.xy+pos.zy))*.18:1.;
  if(uReflect>0.&&pos.x>5.5) result+=plantBlend*filament(m,v)*2.2;
  if(abs(pos.x-14.34)<.11&&abs(pos.y-.857)<.14)result+=indicatorSpill(pos);
  if(exterior)result=mix(result,vec3(.81,.78,.71),.085*smoothstep(7.,38.,dist));
  gl_FragColor=vec4(result,alpha);
}
