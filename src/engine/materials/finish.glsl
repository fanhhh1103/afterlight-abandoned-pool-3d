float sat(float x){return clamp(x,0.,1.);}
float hash(vec2 a){
  vec3 p=fract(a.xyx*vec3(.1031,.103,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float noise2(vec2 q){
  vec2 i=floor(q),f=fract(q);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float stain(vec2 q){
  return .51*noise2(q)+.28*noise2(q*2.62+1.23)+.14*noise2(q*7.7)+.07*noise2(q*25.5);
}
float rustTear(vec2 q){
  return smoothstep(.43,.76,noise2(q*vec2(24,1.2))*.52+noise2(q*vec2(72,4))*.48);
}
// Approximate signed distance to a warped elliptical catchment, in metres.
// Use independent supports so the dry saddle has no mirror plane at all.
float basinLevel(vec2 q,vec2 radii) {
  vec2 a=q/radii;
  float r=length(a);
  return (1.-r)*r/max(length(a/radii),.001)+.23*(1.-smoothstep(.0,.1,r));
}
struct Wetness { float standingWater; float dampFringe; float deep; float meniscus; };
Wetness moisture(vec2 p, bool corridor, float h_micro) {
  vec2 warp=texture2D(uMicro,p*.165).rg-.5;
  vec2 fine=texture2D(uMicro,p*.91+warp*.084).rg-.5;
  vec2 warped=p+warp*vec2(.92,.65)+fine*.213;
  float shallow=basinLevel(warped-vec2(-.25,3.15),vec2(2.42,1.70));
  float deep=basinLevel(warped-vec2(1.05,-4.35),vec2(1.8,1.42));
  float level=corridor?basinLevel(warped-vec2(10.5,0.),vec2(3.95,.72)):max(shallow,deep);
  level+=.056*(texture2D(uMicro,p*2.71).a-.5);
  // Sheet water in the centre, isolated proud tiles and silt on the shoals.
  level=min(level,.063+.092*warp.y+.052*fine.x);
  float standingWater=smoothstep(0.0,0.007,level-h_micro);
  float dampFringe=smoothstep(-.11,0.0,level-h_micro)*(1.-standingWater);
  float lip=1.-smoothstep(.0,.005,abs(level-h_micro-.0035));
  return Wetness(standingWater,dampFringe,float(!corridor&&deep>shallow),lip);
}
uniform vec4 uImpacts[IMPACT_COUNT];
float cavity(vec2 p) {
  float d=4.;
  for(int i=0;i<IMPACT_COUNT;i++) {
    vec4 site=uImpacts[i];
    vec2 s=(p-site.xy)/site.zw;
    d=min(d,dot(s,s));
  }
  return 1.-smoothstep(.29,1.13,d);
}
float radiatorRust(vec2 q,float wear){
  float below=clamp((.49-q.y)/.49,0.,1.);
  // Water follows a vertical joint, widens on the porous bottom course, then fades.
  float joint=round(q.x/.12);
  float seep=hash(vec2(joint,7.2));
  float x=q.x-joint*.12+.009*below*(wear-.5);
  float width=.007+below*(.010+.022*seep);
  float plume=exp(-abs(x)/width)*smoothstep(.1,.71,seep);
  plume+=.34*exp(-abs(x+.028*wear)/(.014+.03*below))*seep;
  float decay=1.-smoothstep(.22+seep*.23,.59+seep*.69,below);
  return plume*decay*(.78+.38*wear)*(1.-smoothstep(.31,.61,q.y));
}
struct Finish{vec3 albedo;vec3 normal;float rough;float metal;float water;float ao;float spec;float deep;};
Finish fracture(vec3 p,vec3 n){
  bool ceramic=st.x>.75, biscuit=st.x>.25&&!ceramic;
  float cement=texture2D(uCement,p.xz*2.7).r-.75;
  vec3 albedo=biscuit?vec3(.63,.54,.39)*(1.+cement*2.8):base;
  float rough=ceramic?.15:(biscuit?.88:.79);
  if(ceramic){
    float crazing=texture2D(uMicro,p.xz*1.04).b;
    albedo*=.65+.42*texture2D(uCeramic,p.xz*2.).r-.44*crazing;
    n=normalize(n+vec3(cement*.12,0.,.044*crazing));
  }
  bool corridor=p.x>5.9;
  float damp=0.;
  if(p.y<0.||corridor){
    Wetness w=moisture(p.xz,corridor,0.);
    damp=w.dampFringe+w.standingWater;
  }
  albedo*=mix(1.,ceramic?.73:.44,damp);
  if(!ceramic)rough=mix(rough,.36,damp);
  vec3 variance=fwidth(n);
  rough=sqrt(clamp(rough*rough+.35*dot(variance,variance),0.,1.));
  return Finish(albedo,n,rough,0.,0.,st.x>.25?st.y:.68,ceramic?1.:.24,0.);
}
Finish weather(vec3 p,vec3 n,float range){
  if(kind==K_shard)return fracture(p,n);
  vec3 ax=abs(n);
  bool side=ax.x>ax.z&&ax.x>ax.y;
  vec2 q=side?p.zy:(ax.z>ax.y?p.xy:p.xz);
  vec3 U=side?vec3(0,0,1):vec3(1,0,0);
  vec3 V=ax.y>max(ax.x,ax.z)?vec3(0,0,1):vec3(0,1,0);
  float grit=texture2D(uCement,q*.76).r-.755;
  bool column=kind==K_plaster&&abs(p.x-3.5)<.33;
  float bay=abs(p.z)<3.?1.4:(abs(p.z)<6.5?5.:8.);
  vec2 seed=vec2(sign(p.z)*bay,p.x>0.?2.:9.);
  vec2 shift=column?vec2(hash(seed),hash(seed.yx)):vec2(0.);
  vec2 mask=texture2D(uMicro,q*.244+shift).rg;
  float seepage=smoothstep(2.28,2.93,p.y)*(.32+.68*mask.g);
  float foot=exp(-abs(p.y)*3.7);
  if(column||kind==K_east||kind==K_balcony)
    mask.r+=.19*seepage+.24*foot+.12*(noise2(p.zy*.57)-.5);
  float dirt=mask.r+grit*.61;
  float wear=mask.g+grit;
  vec3 patina=pow(texture2D(uRust,q*.63).rgb,vec3(2.2));
  vec3 albedo=base;
  float ao=1.,rough=.82,metal=0.,water=0.,spec=.22;
  vec2 dn=vec2(grit,wear-.5)*.27;
  bool walls=kind==K_west||kind==K_east||kind==K_end;
  bool tile=kind==K_poolFloor||kind==K_poolWall||kind==K_deck||kind==K_ramp||
    kind==K_tile||kind==K_wallTile||(walls&&p.y<1.32);
  float line=kind==K_poolWall?1.-smoothstep(.012,.155,abs(p.y+.25+grit*.2)):0.;
  float edge=max(abs(p.x)-3.2,abs(p.z)-6.5);
  float tear=0.;
  float h_micro=0.,porous=0.,deep=0.;
  if(tile||kind==K_brick){
    vec2 sz=kind==K_brick?vec2(.248,.082):vec2(kind==K_deck?.168:.12);
    vec2 t=q/sz;
    if(kind==K_brick)t.x+=mod(floor(t.y),2.)*.5;
    vec2 id=floor(t), f=fract(t), d=min(f,1.-f);
    float rng=hash(id);
    vec2 fw=min(fwidth(t),vec2(.5));
    float bevel=kind==K_brick?.041:.013;
    vec2 joint=smoothstep(vec2(bevel)-.48*fw,vec2(bevel)+.48*fw+.008,d+grit*.048);
    float face=joint.x*joint.y;
    vec2 slope=(1.-smoothstep(vec2(.012),vec2(.041)+fw,d))*sign(f-.5);
    vec3 porcelain=texture2D(uCeramic,q*.92+id*.007).rgb;
    float tint=.9+.16*rng;
    vec3 aqua=vec3(.314,.49,.453), ivory=vec3(.713,.645,.497), navy=vec3(.048,.079,.088);
    if(kind==K_poolFloor||kind==K_ramp){
      albedo=mix(ivory,aqua,abs(id.x+.5)>20.||abs(id.y-28.)<4.? .77:.126);
      if(mod(id.x,10.)<2.&&abs(id.x+.5)<22.&&abs(p.z)<5.95)albedo=navy;
      if(id.y>24.&&id.y<32.&&mod(id.x,10.)>=2.)albedo=mix(aqua,ivory,.18);
      if(id.y==32.||id.y==33.)albedo=ivory;
      if(abs(id.y+.5)>45.&&abs(id.y+.5)<48.&&mod(id.x+2.,10.)<6.)albedo=navy;
    }else if(kind==K_poolWall){
      albedo=id.y== -2.?navy:(id.y== -1.?ivory:aqua);
      if(p.z< -6.49){
        float lane=abs(mod(id.x+5.,10.)-5.) ;
        if((lane<1.5&&id.y< -1.&&id.y>= -14.)||(lane<3.5&&id.y>= -8.&&id.y<= -7.))
          albedo=vec3(.018,.029,.031);
      }
    }else if(walls)albedo=id.y==9.||id.y==0.?aqua*.63:(kind==K_east?mix(vec3(.165,.413,.356),aqua,.31*rng):mix(ivory,aqua,.22));
    else if(kind==K_deck)albedo=vec3(.453,.354,.287);
    albedo*=tint*(.82+.25*porcelain.r+grit*1.4);
    float missing=smoothstep(.823,.844,.61*noise2(id*.27)+.22*rng+.18*line+.126*noise2(q*1.31));
    float distressed=smoothstep(.48,.75,noise2(id*.163)+.18*line);
    float corner=(1.-smoothstep(.0,.14,d.x+d.y))*distressed;
    float chip=smoothstep(.821,.864,wear*.373+rng*.378+.15*line+.49*corner+.09*texture2D(uMicro,q*1.21).a);
    float broken=max(missing,chip*distressed);
    if(kind==K_east)broken=max(broken,smoothstep(.68,.77,dirt*.64+rng*.29+.116*foot));
    if(kind==K_poolFloor){
      // Connected zones of impact near the eroded rim of the two puddles.
      float damage=cavity((id+.5)*sz);
      float loss=smoothstep(.38,.68,damage*.73+.24*rng+.16*wear);
      broken=max(broken,loss);
    }
    float crack=0.;
    if(range<4.8&&kind!=K_brick)crack=texture2D(uMicro,q*.945).b*smoothstep(.27,.75,rng)*(1.-smoothstep(2.,4.8,range));
    albedo*=1.-.66*crack;
    vec3 under=vec3(.117,.085,.056)*max(.24,.37+wear+grit*3.8);
    h_micro=mix(-.035*(1.-face),-.045,broken);
    porous=max(1.-face,broken);
    vec3 mortar=kind==K_brick?vec3(.3,.265,.21):vec3(.102,.091,.072);
    albedo=mix(mix(mortar*(.73+wear*.47),albedo,face),under,broken);
    albedo=mix(albedo,vec3(.41,.244,.103)*(.48+wear),line*(.25+wear*.56));
    vec2 tilt=(vec2(rng,hash(id.yx-3.))-.5)*.052;
    dn=mix(tilt+vec2(grit,.3*crack)*.13+.25*slope,vec2(wear-.5,grit*2.)*.45,broken);
    ao*=mix(.49,1.,face)*mix(1.,.67,broken);
    spec=face*(1.-broken);
    rough=mix(.94,clamp(.078+.09*rng+.24*dirt+grit,.08,.64),spec);
    if(kind==K_poolFloor){rough*=mix(1.,.72,spec);}
    if(kind==K_deck||kind==K_brick){rough+=.31;spec*=.3;}
  }else if(kind==K_dial){
    float r=length((st-.5)*2.);
    albedo*=mix(1.,.32,smoothstep(.63,1.,r))*max(.51,1.+grit*1.3-.28*wear);
    dn=(st-.5)*.19;rough=.148;spec=1.;
  }else if(kind==K_mud){
    float grain=texture2D(uMicro,p.xz*2.06).a;
    albedo*=.27+.53*wear+.36*grain;
    spec=.29;rough=.49+.21*wear;ao=.55;
    dn+=vec2(grain-.5,grit*2.)*.51;
  }else if(kind==K_iron||kind==K_brass||kind==K_paint||kind==K_door||kind==K_railing){
    float oxide=smoothstep(.41,.78,wear*.57+dirt*.43+grit*.84+(kind==K_iron?.075:0.));
    if(kind==K_railing)oxide=smoothstep(.471,.572,wear*.46+dirt*.39+grit+.15*noise2(q*31.));
    albedo=mix(base*(.54+wear*.61),patina*.66,oxide);
    metal=(kind==K_paint?.18:.78)*(1.-oxide);
    spec=1.-.76*oxide; rough=.24+oxide*.45+dirt*.17;
    dn*=1.25+oxide;
  }else if(kind==K_sign){
    albedo=texture2D(uArt,st).rgb*(.81+grit+.27*dirt);rough=.41;spec=.61;
  }else if(kind==K_glass){
    albedo=vec3(.58,.52,.39);spec=.45;rough=.25;
  }else{
    float peeled=smoothstep(.616,.654,dirt*.68+wear*.32+grit*.4);
    albedo*=max(.14,1.+grit*2.7+(dirt-.5)*.84);
    if(kind==K_ceiling||kind==K_balcony||kind==K_plaster||walls||kind==K_corridorWall){
      albedo=mix(albedo,vec3(.152,.126,.092)*(.53+wear),peeled);
      float rim=4.*peeled*(1.-peeled);
      dn+=.08*vec2(peeled,grit*3.)+vec2(.32,-.26)*rim;
      ao*=1.-.29*rim;
      if(column)albedo*=1.-.31*foot-.13*seepage;
    }else if(kind==K_wood||kind==K_bark)albedo*=.55+.57*noise2(q*vec2(87.,5.));
    if(kind==K_corridorFloor){rough=.56+.28*grit;spec=.55;}
  }
  if(kind==K_east){
    float radiator=1.-smoothstep(1.16,1.34,abs(abs(p.z)-3.25));
    tear=radiator*(radiatorRust(q,wear)+.17*rustTear(q)*(1.-smoothstep(0.,.43,p.y)));
    tear+=exp(-23.*abs(abs(p.z)-.768))*rustTear(q)*step(p.y,2.3);
    ao*=1.-.54*radiator*(1.-smoothstep(.22,.40,abs(p.y-.755)));
    vec2 a=vec2(clamp((p.z+7.3)/14.6,.002,.998),clamp((p.y-.64)/1.65,0.,1.)*.32);
    vec4 ink=texture2D(uArt,a);
    float paint=smoothstep(.25,.54,wear)*ink.a*smoothstep(.68,1.,p.y)*(1.-smoothstep(1.97,2.29,p.y));
    albedo=mix(albedo,ink.rgb,paint*.89);
    rough=mix(rough,.82,paint);
  }else if(kind==K_west||kind==K_end){
    float trail=rustTear(q)*smoothstep(.0,1.15,p.y)*step(p.y,1.15);
    albedo=mix(albedo,vec3(.076,.092,.039),trail*.82);
  }else if(kind==K_poolWall&&side){
    tear=exp(-19.*abs(abs(abs(p.z)-4.6)-.28))*smoothstep(-1.4,-.14,p.y);
  }else if(kind==K_corridorWall){
    tear=(1.-smoothstep(.03,.3,abs(mod(p.x-6.76+1.15,2.3)-1.15)))*rustTear(q);
    if(p.y<1.11)albedo*=vec3(.27,.42,.45);
  }
  vec3 oxideStain=mix(vec3(.145,.062,.014),vec3(.49,.235,.042),wear)*(.48+patina.r);
  albedo=mix(albedo,oxideStain,sat(tear));
  if(kind==K_poolFloor||kind==K_deck||kind==K_corridorFloor){
    float wall=kind==K_poolFloor?-edge:min(5.5-abs(p.x),9.-abs(p.z));
    if(kind==K_corridorFloor)wall=1.7-abs(p.z);
    float baseD=length(vec2(p.x-3.5,min(min(abs(abs(p.z)-5.),abs(abs(p.z)-1.4)),abs(abs(p.z)-8.))));
    if(kind==K_deck)wall=min(wall,max(0.,baseD-.19));
    if(kind==K_poolFloor&&p.z>4.1)wall=min(wall,abs(p.x+1.8));
    float mud=smoothstep(.51,.78,dirt*.72+wear*.28+.18*exp(-3.*abs(wall)));
    albedo=mix(albedo,vec3(.054,.042,.022)*(.32+wear),mud*.89);
    ao*=1.-.69*exp(-8.*abs(wall));
    if(kind==K_poolFloor||kind==K_corridorFloor){
      h_micro+=.025*mud;
      Wetness wet=moisture(p.xz,kind==K_corridorFloor,h_micro);
      water=wet.standingWater; deep=wet.deep;
      porous=max(porous,mud);
      if(kind==K_corridorFloor)porous=1.;
      albedo*=mix(1.,mix(.76,.44,porous),wet.dampFringe);
      albedo*=mix(vec3(1.),vec3(.35,.285,.202),water);
      rough=mix(rough,.28,wet.dampFringe);
      spec=mix(spec,.61,wet.dampFringe);
      dn+=vec2(.054,-.036)*wet.meniscus;
    }
  }
  if(walls||kind==K_plaster||kind==K_corridorWall)ao*=1.-.62*exp(-6.*abs(p.y));
  if(kind==K_poolWall)ao*=1.-.7*exp(-10.*abs(p.y+1.45-p.z/13.));
  vec3 mapped=normalize(n+dn.x*U+dn.y*V);
  mapped=normalize(mix(mapped,vec3(0,1,0),water));
  vec3 variance=fwidth(mapped);
  rough=sqrt(clamp(rough*rough+.35*dot(variance,variance),0.,1.));
  return Finish(albedo,mapped,mix(rough,.015,water),metal,water,ao,mix(spec,1.,water),deep);
}
