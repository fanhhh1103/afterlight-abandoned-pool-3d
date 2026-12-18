// Afterlight pool. Metres, Y up, -Z north. UVs address top-down PNGs (flipY=false).
#include <algorithm>
#include <array>
#include <atomic>
#include <chrono>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

namespace fs = std::filesystem;
using namespace std;
constexpr float pi = 3.14159265f, eps = .0004f;
struct V {
    float x=0,y=0,z=0;
    float operator[](int i) const { return i==0 ? x : i==1 ? y : z; }
    V operator+(V b) const {return {x+b.x,y+b.y,z+b.z};}
    V operator-(V b) const {return {x-b.x,y-b.y,z-b.z};}
    V operator*(float s) const {return {x*s,y*s,z*s};}
    V operator*(V b) const {return {x*b.x,y*b.y,z*b.z};}
    void operator+=(V b){ *this=*this+b; }
};
float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
V cross(V a,V b){return {a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
V norm(V a){return a*(1.f/sqrt(dot(a,a)));}
V lo(V a,V b){return {min(a.x,b.x),min(a.y,b.y),min(a.z,b.z)};}
V hi(V a,V b){return {max(a.x,b.x),max(a.y,b.y),max(a.z,b.z)};}
ostream& operator<<(ostream &s,V a){return s<<"["<<a.x<<","<<a.y<<","<<a.z<<"]";}
struct Rng {
    uint64_t state;
    float unit(){
        state ^= state>>12;
        state ^= state<<25;
        state ^= state>>27;
        return ((state*0x2545F4914F6CDD1DULL)>>40)*(1.f/16777216);
    }
};
// A uniform unit vector added to n and normalized has cosine density cos(theta)/pi.
V cosine(V n,Rng& rng){
    float z=2*rng.unit()-1, r=sqrt(1-z*z), phi=2*pi*rng.unit();
    V d=n+V{r*cos(phi),r*sin(phi),z};
    return dot(d,d)>1e-14f ? norm(d) : n;
}

struct Box {
    V a{1e8,1e8,1e8}, b{-1e8,-1e8,-1e8};
    void add(V v){a=lo(a,v); b=hi(b,v);}
    void add(const Box& q){a=lo(a,q.a); b=hi(b,q.b);}
    float area()const{V s=b-a; return s.x*s.y+s.y*s.z+s.z*s.x;}
    bool hit(V p,V inv,float t)const{
        V u=(a-p)*inv,v=(b-p)*inv,ne=lo(u,v),fa=hi(u,v);
        return max(max(ne.x,ne.y),max(ne.z,eps*.1f))<=min(min(fa.x,fa.y),min(fa.z,t));
    }
};
struct Triangle {
    V a,e,f,n,rho;
    Triangle(V a,V b,V c,V rho):a(a),e(b-a),f(c-a),n(norm(cross(e,f))),rho(rho){}
    Box bounds()const{Box box;box.add(a);box.add(a+e);box.add(a+f);return box;}
    V centroid()const{return a+(e+f)*(1.f/3);}
    bool hit(V p,V d,float& limit)const{
        V h=cross(d,f);
        float det=dot(h,e);
        if(abs(det)<1e-10f) return false;
        V w=p-a;
        float r=1.f/det,u=dot(w,h)*r;
        if(u<0||u>1) return false;
        V k=cross(w,e);
        float v=dot(d,k)*r;
        if(v<0||u+v>1) return false;
        float t=dot(f,k)*r;
        if(t<eps*.1f||t>=limit) return false;
        limit=t;
        return true;
    }
};

struct BVH {
    struct Node { Box box; int start=0, count=0, left=0, right=0, axis=0; };
    vector<Triangle> faces;
    vector<Node> nodes;
    // Binned surface-area heuristic, with leaves for coincident centroid ranges.
    int build(int first,int end){
        int idx=int(nodes.size()); nodes.emplace_back();
        Box bounds,centers;
        for(int i=first;i<end;i++){
            bounds.add(faces[i].bounds());centers.add(faces[i].centroid());
        }
        nodes[idx]={bounds,first,end-first};
        if(end-first<=3) return idx;
        constexpr int bins=12;
        float best=bounds.area()*(end-first),split=0;
        int axis=-1;
        for(int k=0;k<3;k++){
            float span=centers.b[k]-centers.a[k];
            if(span<1e-5f) continue;
            Box bb[bins]; int counts[bins]={};
            for(int i=first;i<end;i++){
                int b=min(bins-1,int((faces[i].centroid()[k]-centers.a[k])*bins/span));
                counts[b]++;bb[b].add(faces[i].bounds());
            }
            Box left,right; float costs[bins]={};
            int l=0,r=0;
            for(int i=0;i<bins-1;i++){
                int j=bins-i-1;
                l+=counts[i];left.add(bb[i]);costs[i]+=l*left.area();
                r+=counts[j];right.add(bb[j]);costs[j-1]+=r*right.area();
            }
            for(int i=0;i<bins-1;i++) if(costs[i]<best){
                best=costs[i];axis=k;split=centers.a[k]+span*(i+1)/bins;
            }
        }
        if(axis<0) return idx;
        auto mid=partition(faces.begin()+first,faces.begin()+end,[&](auto& f){return f.centroid()[axis]<split;});
        int m=int(mid-faces.begin());
        if(m==first||m==end) return idx;
        int a=build(first,m),b=build(m,end);
        nodes[idx]={bounds,0,0,a,b,axis};
        return idx;
    }
    template<bool shadow=false>
    const Triangle* trace(V p,V d,float& t)const{
        const Triangle* result=nullptr;
        V inv{d.x?1/d.x:1e20f,d.y?1/d.y:1e20f,d.z?1/d.z:1e20f};
        int stack[64],top=0;
        stack[top++]=0;
        while(top){
            const Node& n=nodes[stack[--top]];
            if(!n.box.hit(p,inv,t))continue;
            if(n.count){
                for(int j=n.start;j<n.start+n.count;j++) if(faces[j].hit(p,d,t)){
                    result=&faces[j];
                    if(shadow)return result;
                }
            }else{
                bool reverse=d[n.axis]<0;
                stack[top++]=reverse?n.left:n.right;
                stack[top++]=reverse?n.right:n.left;
            }
        }
        return result;
    }
    bool visible(V p,V d,float t=100)const{return !trace<true>(p,d,t);}
};

struct Vertex { V pos; float u,v; };
struct Surface {
    string name,kind;
    V rho,front;
    int uAxis,vAxis;
    vector<Vertex> vertices;
    vector<int> indices;
    int x=0,y=0,w=0,h=0;
    float minU=1e8,minV=1e8,maxU=-1e8,maxV=-1e8;
    Surface(string name,string kind,V rho,V front,int u,int v):
        name(name),kind(kind),rho(rho),front(front),uAxis(u),vAxis(v){}
    void tri(V a,V b,V c){
        V normal=cross(b-a,c-a);
        if(dot(normal,normal)<1e-13f)return;
        if(dot(normal,front)<0) swap(b,c);
        for(V p:{a,b,c}){
            float u=p[uAxis],v=p[vAxis];
            minU=min(minU,u);maxU=max(maxU,u);
            minV=min(minV,v);maxV=max(maxV,v);
            indices.push_back(int(vertices.size()));
            vertices.push_back({p,u,v});
        }
    }
    void quad(V a,V b,V c,V d){tri(a,b,c);tri(c,d,a);}
};
struct Prop {V center,size; float yaw; string kind;};
float pool(float z){return -1.45f+z/13;}
float roof(float x){return 6.2f-1.6f*x*x/30.25f;}
constexpr V X{1,0,0},Y{0,1,0},Z{0,0,1};
constexpr V poolTile{.39,.62,.52},wallTile{.37,.62,.56}, deck{.60,.55,.43}, plaster{.56,.52,.41},
    beam{.39,.38,.34},metal{.19,.2,.18},aisle{.34,.38,.37},east{.43,.56,.49};
struct Scene {
    vector<Surface> surfaces;
    vector<Prop> props;
    BVH bvh;
    Surface& chart(string name,string kind,V rho,V front,int u,int v){
        return surfaces.emplace_back(name,kind,rho,front,u,v);
    }
    void plane(string name,string kind,V rho,V front,V a,V b){
        int u=front.x?2:0,v=front.y?2:1;
        V c=a+(front.x?Z:X)*(b[u]-a[u]);
        chart(name,kind,rho,front,u,v).quad(a,c,b,a+(b-c));
    }
    void occluder(V a,V b,V c,V d,V rho){
        bvh.faces.emplace_back(a,b,c,rho);bvh.faces.emplace_back(c,d,a,rho);
    }
    void prism(V center,V ax,V ay,V az,V rho){
        V a=center-(ax+ay+az)*.5f,b=a+ax+ay+az;
        occluder(a,a+ax,a+ax+ay,a+ay,rho);
        occluder(a,a+ay,a+az+ay,a+az,rho);
        occluder(a,a+az,a+az+ax,a+ax,rho);
        occluder(b,b-ax,b-ax-ay,b-ay,rho);
        occluder(b,b-ay,b-az-ay,b-az,rho);
        occluder(b,b-az,b-az-ax,b-ax,rho);
    }
    void box(V center,V size,V rho,float yaw=0){
        prism(center,V{cos(yaw),0,-sin(yaw)}*size.x,Y*size.y,V{sin(yaw),0,cos(yaw)}*size.z,rho);
    }
    void basin(){
        auto& floor=chart("sloping-basin","poolFloor",poolTile,Y,0,2);
        auto bed=[&](float x0,float x1,float z0,float z1){
            floor.quad({x0,pool(z0),z0},{x1,pool(z0),z0},{x1,pool(z1),z1},{x0,pool(z1),z1});
        };
        bed(-3.2,3.2,-6.5,4.1);bed(-1.8,3.2,4.1,6.5);
        float y=pool(4.1);
        chart("slope","ramp",poolTile,Y,0,2).quad(
            {-3.2f,y,4.1f},{-1.8f,y,4.1f},{-1.8f,0,6.5f},{-3.2f,0,6.5f});
        chart("slope-side","poolWall",wallTile,X,2,1).tri(
            {-1.8f,y,4.1f},{-1.8f,-.95f,6.5f},{-1.8f,0,6.5f});
        // The solid curb and its coping follow the ramp with vertical end cuts.
        V edge{-1.8f,y*.5f,5.3f}, run{0,-y,2.4f};
        prism(edge+Y*.06f,X*.12f,Y*.12f,run,wallTile);
        prism(edge+Y*.149f,X*.15f,Y*.058f,run,{.14,.39,.34});
        auto& west=chart("pool-west","poolWall",wallTile,X,2,1);
        west.quad({-3.2f,0,-6.5f},{-3.2f,-1.95f,-6.5f},{-3.2f,y,4.1f},{-3.2f,0,4.1f});
        west.tri({-3.2f,0,4.1f},{-3.2f,y,4.1f},{-3.2f,0,6.5f});
        chart("pool-east","poolWall",wallTile,X*-1,2,1).quad(
            {3.2f,0,-6.5f},{3.2f,-1.95f,-6.5f},{3.2f,-.95f,6.5f},{3.2f,0,6.5f});
        plane("pool-deep","poolWall",wallTile,Z,{-3.2f,-1.95f,-6.5f},{3.2f,0,-6.5f});
        plane("pool-shallow","poolWall",wallTile,Z*-1,{-1.8f,-.95f,6.5f},{3.2f,0,6.5f});
        plane("deck-west","deck",deck,Y,{-5.5,0,-9},{-3.2f,0,9});
        plane("deck-east","deck",deck,Y,{3.2f,0,-9},{5.5,0,9});
        plane("deck-deep","deck",deck,Y,{-3.2f,0,-9},{3.2f,0,-6.5});
        plane("deck-shallow","deck",deck,Y,{-3.2f,0,6.5},{3.2f,0,9});
    }
    void hall(){
        // Continuous charts around the arch cuts. Both façades share the same crown tessellation.
        for(bool west:{true,false}){
            auto& s=chart(west?"west":"north",west?"west":"end",plaster,west?X:Z,west?2:0,1);
            auto p=[&](float u,float v){return west?V{-5.5f,v,u}:V{u,v,-9};};
            auto strip=[&](float l,float r,float y0,float y1){
                s.quad(p(l,y0),p(r,y1),p(r,4.6),p(l,4.6));
            };
            float edge=west?9:5.5,rad=west?1.48:1.32,cy=west?2.99:3.04,from=-edge;
            s.quad(p(-edge,0),p(edge,0),p(edge,1.15),p(-edge,1.15));
            int m=west?2:1;
            for(int j=-m;j<=m;j++){
                float c=j*(west?3.6f:3.4f);
                if(west){
                    // Only the heavy mullions and transoms cast baked shadows.
                    float x=-5.5f+.024f;
                    for(float u:{-rad,0.f,rad}){
                        float top=u==0?cy+rad:cy;
                        box({x,(1.15f+top)*.5f,c+u},{.061f,top-1.15f+.056f,.056f},metal);
                    }
                    for(float y:{1.15f,cy})box({x,y,c},{.069f,.058f,2*rad+.058f},metal);
                }
                strip(from,c-rad,1.15,1.15);
                for(int i=0;i<24;i++){
                    float a=pi*i/24,b=pi*(i+1)/24;
                    strip(c-rad*cos(a),c-rad*cos(b),cy+rad*sin(a),cy+rad*sin(b));
                }
                from=c+rad;
            }
            strip(from,edge,1.15,1.15);
        }
        auto& north=surfaces.back();
        for(int i=0;i<40;i++){
            float l=-5.5f+11.f*i/40,r=-5.5f+11.f*(i+1)/40;
            north.quad({l,4.6f,-9},{r,4.6f,-9},{r,roof(r),-9},{l,roof(l),-9});
        }
        auto& south=chart("south","end",plaster,Z*-1,0,1);
        for(int i=0;i<40;i++){
            float l=-5.5f+11.f*i/40,r=-5.5f+11.f*(i+1)/40;
            south.quad({l,0,9},{r,0,9},{r,roof(r),9},{l,roof(l),9});
        }
        for(int k:{0,24}){
            auto& c=chart(k?"vault-east":"vault-west","ceiling",{.235,.185,.135},Y*-1,0,2);
            for(int i=k;i<k+16;i++){
                float l=-5.5f+11.f*i/40,r=-5.5f+11.f*(i+1)/40;
                c.quad({l,roof(l),-9},{r,roof(r),-9},{r,roof(r),9},{l,roof(l),9});
            }
        }
        for(float x:{-1.1f,1.1f})box({x,6.08f,0},{.057f,.16f,18.02f},metal);
        // Match the six open-web bow trusses in roofAndWindows. The gaps
        // between the two chords still admit light through the roof.
        auto bar=[&](V a,V b,float diameter){
            prism((a+b)*.5f,b-a,norm(cross(Z,b-a))*diameter,Z*diameter,metal);
        };
        for(int k=0;k<6;k++){
            float z=k*3.6f-9;
            auto chord=[&](int i,bool lower){
                float x=-5.5f+11.f*i/24;
                float q=x/5.5f;
                float offset=lower?.38f+.52f*q*q*q*q*q*q:.1f;
                return V{x,roof(x)-offset,z};
            };
            for(int i=0;i<24;i++){
                V a=chord(i,false),b=chord(i+1,false),c=chord(i,true),d=chord(i+1,true);
                bar(a,b,.096f);
                bar(c,d,.076f);
                bar(c,a,.032f);
                bar(i%2?c:a,i%2?b:d,.036f);
            }
        }
        auto& e=chart("east-shaded","east",east,X*-1,2,1);
        for(float side:{1.f,-1.f})
            e.quad({5.5f,0,.7f*side},{5.5f,0,9*side},{5.5f,2.35f,9*side},{5.5f,2.35f,.7f*side});
        e.quad({5.5f,2.35f,-9},{5.5f,2.35f,9},{5.5f,2.95f,9},{5.5f,2.95f,-9});
        plane("east-upper","east",east,X*-1,{5.5f,3.2f,-9},{5.5f,4.6f,9});
        plane("canopy-under","balcony",beam,Y*-1,{3.35f,2.95f,-9},{5.5f,2.95f,9});
        plane("canopy-top","balcony",beam,Y,{3.35f,3.2f,-9},{5.5f,3.2f,9});
        plane("canopy-edge","balcony",beam,X*-1,{3.35f,2.95f,-9},{3.35f,3.2f,9});
        for(float z:{-8.f,-5.f,-1.4f,1.4f,5.f,8.f})
            box({3.5f,1.475f,z},{.32f,2.95f,.32f},beam);
        box({-6.4f,4.59f,-.5f},{1.8f,.14f,19},beam);
        for(float x:{-3.4f,0.f,3.4f})box({x-1.43f,2.7f,-9.73f},{.2f,5.4f,1.46f},beam);
    }
    void corridor(){
        plane("threshold","door",metal,Y,{5.5f,0,-.7f},{5.9f,0,.7f});
        plane("lintel","door",metal,Y*-1,{5.5f,2.35f,-.7f},{5.9f,2.35f,.7f});
        plane("floor","corridorFloor",{.25,.28,.28},Y,{5.9f,0,-1.7f},{15.4f,0,1.7f});
        plane("ceiling","corridorCeiling",{.22,.25,.25},Y*-1,{5.9f,3.2f,-1.7f},{15.4f,3.2f,1.7f});
        plane("terminal","corridorWall",aisle,X*-1,{15.4f,0,-1.7f},{15.4f,3.2f,1.7f});
        plane("above-door","corridorWall",aisle,X,{5.9f,2.35f,-1.7f},{5.9f,3.2f,1.7f});
        for(float sign:{1.f,-1.f}){
            string suffix=sign>0?"-south":"-north";
            float z=.7f*sign,end=1.7f*sign;
            plane("jamb"+suffix,"door",metal,Z*-sign,{5.5f,0,z},{5.9f,2.35f,z});
            plane("hall"+suffix,"corridorWall",aisle,Z*-sign,{5.9f,0,end},{15.4f,3.2f,end});
            plane("entry"+suffix,"corridorWall",aisle,X,{5.9f,0,z},{5.9f,2.35f,end});
            for(float x:{7.6f,9.9f,12.2f}){
                V base{x,0,1.24f*sign},height=Y*2.15f;
                auto rim=[&](int i){return base+V{cos(i*pi/8),0,sin(i*pi/8)}*.45f;};
                for(int i=0;i<16;i++){
                    V a=rim(i),b=rim(i+1);
                    occluder(a,b,b+height,a+height,metal);
                    bvh.faces.emplace_back(a+height,b+height,base+height,metal);
                    bvh.faces.emplace_back(a,b,base,metal);
                }
            }
        }
        box({14.95f,1.12f,0},{.65f,2.24f,2.2f},metal);
    }
    void debris(){
        Rng rng{0x1faa15};
        for(int i=0;i<54;i++){
            bool wood=i%8==0,basin=i<34;
            float sign=i%2?1:-1;
            float x=sign*(basin?1.65f+rng.unit()*.93f:4.14f+rng.unit()*.83f);
            float z=(rng.unit()-.5f)*(basin?10.9f:15.9f);
            if(basin&&x<0&&z>3.5f)z-=2.7f;
            if(!basin&&x>0&&abs(z)<1.3f)z+=2.6f;
            float scale=.68f+rng.unit()*.68f,yaw=rng.unit()*pi;
            V size=(wood?V{.75f,.057f,.115f}:V{.23f,.093f,.125f})*scale;
            V p{x,(basin?pool(z):0)+size.y*.5f,z};
            props.push_back({p,size,yaw,wood?"wood":"brick"});
            box(p,size,wood?V{.17,.105,.07}:V{.40,.22,.14},yaw);
        }
    }
    Scene(){
        basin();hall();corridor();debris();
        for(auto& s:surfaces)
            for(size_t i=0;i<s.vertices.size();i+=3)
                bvh.faces.emplace_back(s.vertices[i].pos,s.vertices[i+1].pos,s.vertices[i+2].pos,s.rho);
        bvh.build(0,int(bvh.faces.size()));
    }
};

constexpr int gutter=2;
struct Texel {V p,n;int chart=-1;};
struct Atlas {
    int w,h;
    vector<Texel> map;
    // Skyline pack, with a uniform world-space sample density and isolated gutters.
    bool pack(vector<Surface>& charts,float density){
        vector<int> skyline(w),ids(charts.size());
        iota(ids.begin(),ids.end(),0);
        for(auto& s:charts){
            s.w=max(2,int(ceil((s.maxU-s.minU)*density)));
            s.h=max(2,int(ceil((s.maxV-s.minV)*density)));
        }
        stable_sort(ids.begin(),ids.end(),[&](int a,int b){return charts[a].h>charts[b].h;});
        for(int i:ids){
            auto& s=charts[i];
            int width=s.w+gutter*2,height=s.h+gutter*2;
            int best=h,x=0;
            for(int q=0;q<=w-width;q++){
                int y=*max_element(skyline.begin()+q,skyline.begin()+q+width);
                if(y<best){best=y;x=q;}
            }
            if(best+height>h)return false;
            fill_n(skyline.begin()+x,width,best+height);
            s.x=x+gutter;s.y=best+gutter;
        }
        return true;
    }
    Atlas(vector<Surface>& charts,int w,int h):w(w),h(h),map(w*h){
        float d=sqrt(w*h/900.f);
        while(!pack(charts,d)){
            if(d<.5f)throw runtime_error("atlas too small for all surfaces");
            d*=.98f;
        }
        for(size_t j=0;j<charts.size();j++){
            auto& s=charts[j];
            for(auto& v:s.vertices){
                v.u=s.x+(v.u-s.minU)*s.w/(s.maxU-s.minU);
                v.v=s.y+(v.v-s.minV)*s.h/(s.maxV-s.minV);
            }
            for(size_t i=0;i<s.vertices.size();i+=3){
                auto a=s.vertices[i],b=s.vertices[i+1],c=s.vertices[i+2];
                V n=norm(cross(b.pos-a.pos,c.pos-a.pos));
                float bu=b.u-a.u,bv=b.v-a.v,cu=c.u-a.u,cv=c.v-a.v,det=bu*cv-bv*cu;
                if(abs(det)<1e-8f) throw runtime_error("degenerate UV in "+s.name);
                for(int y=s.y;y<s.y+s.h;y++) for(int x=s.x;x<s.x+s.w;x++){
                    float u=x+.5f-a.u,v=y+.5f-a.v;
                    float r=(u*cv-v*cu)/det,t=(v*bu-u*bv)/det;
                    if(r>=-1e-5f&&t>=-1e-5f&&r+t<=1.00001f)
                        map[y*w+x]={a.pos+(b.pos-a.pos)*r+(c.pos-a.pos)*t,n,int(j)};
                }
            }
        }
        cout<<"[atlas] "<<charts.size()<<" charts at "<<d<<" texels/metre"<<endl;
    }
    void write(const fs::path& path,const Scene& scene) const{
        ofstream o(path);o.exceptions(ios::badbit|ios::failbit);
        o<<setprecision(9)<<"{\"width\":"<<w<<",\"height\":"<<h<<",\"gutter\":"<<gutter<<",\"surfaces\":[\n";
        for(auto& s:scene.surfaces){
            if(&s!=&scene.surfaces.front())o<<",\n";
            o<<"{\"name\":\""<<s.name<<"\",\"kind\":\""<<s.kind<<"\",\"rect\":["<<s.x<<","<<s.y<<","<<s.w<<","<<s.h
             <<"],\"albedo\":"<<s.rho<<",\"positions\":[";
            for(auto& v:s.vertices)o<<(&v==&s.vertices.front()?"":",")<<v.pos.x<<","<<v.pos.y<<","<<v.pos.z;
            o<<"],\"uv\":[";
            for(auto& v:s.vertices)o<<(&v==&s.vertices.front()?"":",")<<v.u/w<<","<<v.v/h;
            o<<"],\"indices\":[";
            for(int i:s.indices)o<<(i?",":"")<<i;
            o<<"]}";
        }
        o<<"\n],\"props\":[\n";
        for(auto& p:scene.props){
            if(&p!=&scene.props.front())o<<",\n";
            o<<"{\"kind\":\""<<p.kind<<"\",\"center\":"<<p.center<<",\"size\":"<<p.size<<",\"yaw\":"<<p.yaw<<"}";
        }
        o<<"\n]}\n";
    }
};

const V sunDir=norm({-.86,.31,-.39});
constexpr V sun{6.6,4,1.95},sky{.24,.33,.48};
struct Lamp {V p,I;};
constexpr Lamp lamps[]={
    {{7.3f,2.944f,0},{.23*.78,.48*.78,.56*.78}},{{10.4f,2.944f,0},{.42,.29,.14}},{{13.5f,2.944f,0},{.23,.48,.56}}
};
struct Light { V sky,sun,bounce; };
V sunlight(const BVH& bvh,V p,V n){
    float c=dot(n,sunDir);
    return c>0&&bvh.visible(p,sunDir)?sun*c:V{};
}
float smoothstep(float a,float b,float x){
    float t=clamp((x-a)/(b-a),0.f,1.f);
    return t*t*(3-2*t);
}
// Next-event sampling of the three shielded fixtures.
V lampLight(const BVH& bvh,V p,V n){
    V e;
    for(auto l:lamps){
        V d=l.p-p;
        float g=dot(n,d);
        if(g<=0)continue;
        if(p.x<5.9f){
            float t=(5.9f-p.x)/d.x;
            if(abs(p.z*(1-t))>.7f||p.y+t*d.y>2.35f)continue;
        }
        float d2=dot(d,d),r=sqrt(d2);
        V dirToLight=d*(-1/r); // Outgoing ray, from bulb to receiver.
        // Suppress the grazing upward tail, including rays from distant lamps.
        float shade=smoothstep(-.12f,.38f,-dirToLight.y)*smoothstep(0,.04f,-dirToLight.y);
        if(shade>0&&bvh.visible(p,dirToLight*-1,r))e+=l.I*(shade*g/(r*max(d2,.12f*.12f)));
    }
    return e;
}
// Store irradiance/pi, without the receiver albedo. Cosine PDF cancels Lambertian BRDF/pi.
Light integrate(const BVH& bvh,V p,V n,int spp,int depth,Rng& rng){
    p+=n*eps;
    Light light{lampLight(bvh,p,n),sunlight(bvh,p,n),{}};
    V ambient,reflected;
    for(int sample=0;sample<spp;sample++){
        V o=p,d=cosine(n,rng),throughput{1,1,1};
        for(int bounce=0;bounce<=depth;bounce++){
            float distance=100;
            auto hit=bvh.trace(o,d,distance);
            if(!hit){
                (bounce?reflected:ambient)+=throughput*sky;
                break;
            }
            if(bounce==depth)break;
            V normal=dot(d,hit->n)<0?hit->n:hit->n*-1;
            o+=d*distance+normal*eps;
            throughput=throughput*hit->rho;
            reflected+=throughput*(sunlight(bvh,o,normal)+lampLight(bvh,o,normal));
            d=cosine(normal,rng);
        }
    }
    light.sky+=ambient*(1.f/spp);
    light.bounce=reflected*(1.f/spp);
    return light;
}

template<class F> void parallelFor(int n,int threads,F run){
    vector<thread> pool;
    atomic<int> next{0};
    for(int i=0;i<threads;i++)pool.emplace_back([&](){
        for(int j;(j=next++)<n;)run(j);
    });
    for(auto& t:pool)t.join();
}

constexpr V bmin{-5.5f,-1.95f,-9},bmax{15.4f,6.2f,9};
constexpr V axes[6]={X,{-1,0,0},Y,{0,-1,0},Z,{0,0,-1}};
const char* directions[]={"+x","-x","+y","-y","+z","-z"};
struct Probe {V pos,sample; Light lights[6];};
// Preserve regular interpolation coordinates but move buried/outside samples
// into air. The grid spans the union AABB of two very different room volumes.
V interior(V p){
    if(p.x>=5.7f){
        p=hi({6.02f,.14f,-1.58f},lo(p,{14.44f,2.82f,1.58f}));
        for(float x:{7.6f,9.9f,12.2f})
            if(abs(p.x-x)<.55f&&p.y<2.25f)p.z=clamp(p.z,-.69f,.69f);
    }else{
        p.x=clamp(p.x,-5.36f,5.36f);p.z=clamp(p.z,-8.86f,8.86f);
        float floor=abs(p.x)<3.2f&&abs(p.z)<6.5f?pool(p.z):0;
        if(p.x< -1.8f&&p.x>=-3.2f&&p.z>4.1f&&p.z<6.5f)floor=pool(4.1f)*(6.5f-p.z)/2.4f;
        p.y=clamp(p.y,floor+.16f,roof(p.x)-.14f);
        if(p.x>3.3f&&p.y>2.8f&&p.y<3.35f)p.y=2.8f;
        if(abs(p.x-3.5f)<.22f&&p.y<2.96f)p.x=3.77f;
    }
    return p;
}

enum Channel {Direct,Bounce,Combined,Sky};
V channel(const Light& l,Channel c){
    if(c==Direct)return l.sky+l.sun;
    if(c==Bounce)return l.bounce;
    if(c==Combined)return l.sky+l.sun+l.bounce;
    return l.sky;
}
void writeProbes(const fs::path& path,const vector<Probe>& probes,int nx,int ny,int nz,int spp){
    ofstream o(path); o.exceptions(ios::failbit|ios::badbit);
    o<<fixed<<setprecision(6)
     <<"{\"format\":\"dimillian-light-probes-v2\",\"grid\":["<<nx<<","<<ny<<","<<nz<<"],\"spp\":"<<spp
     <<",\"bounds_min\":"<<bmin<<",\"bounds_max\":"<<bmax<<",\"probes\":[\n";
    for(auto& p:probes){
        if(&p!=&probes.front())o<<",\n";
        o<<"{\"pos\":"<<p.pos<<",\"samplePos\":"<<p.sample;
        for(auto c:{Direct,Bounce,Sky}){
            o<<",\""<<(c==Direct?"direct":c==Bounce?"bounce":"sky")<<"\":{";
            for(int i=0;i<6;i++)o<<(i?",":"")<<"\""<<directions[i]<<"\":"<<channel(p.lights[i],c);
            o<<"}";
        }
        o<<"}";
    }
    o<<"\n]}\n";
}

vector<Light> filter(const Atlas& a,const vector<Light>& raw){
    // Small Gaussian kernel, clipped at chart boundaries. Only stochastic
    // terms are filtered. Extend by two texels, including interior cutouts.
    vector<Light> result(raw.size());
    for(int y=0;y<a.h;y++)for(int x=0;x<a.w;x++){
        int i=y*a.w+x;
        if(a.map[i].chart<0)continue;
        V bounce,ambient;float total=0;
        for(int dy=-1;dy<=1;dy++)for(int dx=-1;dx<=1;dx++){
            int j=i+dy*a.w+dx;
            if(a.map[j].chart!=a.map[i].chart)continue;
            float weight=(dx?1:2)*(dy?1:2);
            total+=weight;
            bounce+=raw[j].bounce*weight;ambient+=raw[j].sky*weight;
        }
        result[i]={ambient*(1/total),raw[i].sun,bounce*(1/total)};
    }
    for(int y=0;y<a.h;y++)for(int x=0;x<a.w;x++){
        int i=y*a.w+x,src=i;
        if(a.map[i].chart<0){
            int best=2*gutter*gutter+1;
            for(int dy=-gutter;dy<=gutter;dy++)for(int dx=-gutter;dx<=gutter;dx++){
                int cost=dx*dx+dy*dy,j=i+dy*a.w+dx;
                if(x+dx>=0&&x+dx<a.w&&y+dy>=0&&y+dy<a.h&&cost<best&&a.map[j].chart>=0){
                    best=cost;src=j;
                }
            }
            if(src!=i)result[i]=result[src];
        }
    }
    return result;
}
void writePPM(const fs::path& path,int w,int h,const vector<Light>& image,Channel c){
    ofstream o(path,ios::binary); o.exceptions(ios::badbit|ios::failbit);
    o<<"P6\n"<<w<<" "<<h<<"\n255\n";
    for(auto& l:image){
        V value=channel(l,c);
        for(float v:{value.x,value.y,value.z})o.put(char(lround(255*pow(v/(1+v),1.f/2.2f))));
    }
}

int main(int argc,char** argv){
    int w=512,h=512,spp=512,depth=5,nx=8,ny=4,nz=10,probeSpp=96;
    fs::path out="./baked_out";
    for(int i=1;i<argc;i++){
        string flag=argv[i];
        if(i+1>=argc)throw runtime_error("missing argument for "+flag);
        string arg=argv[++i];
        if(flag=="--width")w=stoi(arg);
        else if(flag=="--height")h=stoi(arg);
        else if(flag=="--spp")spp=stoi(arg);
        else if(flag=="--bounces")depth=stoi(arg);
        else if(flag=="--probe-spp")probeSpp=stoi(arg);
        else if(flag=="--out-dir")out=arg;
        else if(flag=="--probe-grid"){
            if(sscanf(arg.c_str(),"%dx%dx%d",&nx,&ny,&nz)!=3)throw runtime_error("invalid probe grid");
        }else throw runtime_error("unknown argument "+flag);
    }
    if(min({w,h,spp,depth,nx,ny,nz,probeSpp})<=0)throw runtime_error("invalid bake dimensions or samples");
    fs::create_directories(out);
    auto start=chrono::steady_clock::now();
    Scene scene;
    const auto& bvh=scene.bvh;
    Atlas atlas(scene.surfaces,w,h);
    atlas.write(out/"atlas.json",scene);
    int threads=max(1u,thread::hardware_concurrency());
    vector<Probe> probes(nx*ny*nz);
    parallelFor(int(probes.size()),threads,[&](int i){
        auto& p=probes[i];
        auto f=[](int j,int n){return n>1?float(j)/(n-1):.5f;};
        p.pos=bmin+(bmax-bmin)*V{f(i%nx,nx),f(i/nx%ny,ny),f(i/nx/ny,nz)};
        p.sample=interior(p.pos);
        Rng rng{(i+99991)*0xbf58476d1ce4e5b9ULL};
        for(int j=0;j<6;j++)p.lights[j]=integrate(bvh,p.sample,axes[j],probeSpp,depth,rng);
    });
    writeProbes(out/"light_probes.json",probes,nx,ny,nz,probeSpp);
    cout<<"[probes] "<<probes.size()<<" x 6, "<<probeSpp<<" spp; "<<bvh.faces.size()<<" triangles, "<<bvh.nodes.size()<<" BVH nodes"<<endl;
    vector<Light> raw(w*h);
    parallelFor(h,threads,[&](int y){
        for(int x=0;x<w;x++){
            int i=y*w+x;
            const auto& t=atlas.map[i];
            if(t.chart<0)continue;
            Rng rng{(i+1)*0x9e3779b97f4a7c15ULL};
            raw[i]=integrate(bvh,t.p,t.n,spp,depth,rng);
        }
        if(y%64==63)cout<<"[lightmap] row "<<y+1<<"/"<<h<<endl;
    });
    int count=0,eastCount=0,eastSun=0,ceilingCount=0,ceilingLit=0;
    V direct,bounce,under,ceilingBounce;
    int ribCount=0,bayCount=0;
    V rib,bay;
    for(int i=0;i<w*h;i++){
        int j=atlas.map[i].chart;
        if(j<0)continue;
        count++;
        direct+=channel(raw[i],Direct);bounce+=raw[i].bounce;
        if(scene.surfaces[j].name=="east-shaded"){
            eastCount++;under+=raw[i].bounce;
            if(raw[i].sun.x>0)eastSun++;
        }
        if(scene.surfaces[j].kind=="corridorCeiling"){
            const auto& t=atlas.map[i];
            ceilingCount++;ceilingBounce+=raw[i].bounce;
            if(lampLight(bvh,t.p+t.n*eps,t.n).x>0)ceilingLit++;
        }
        if(scene.surfaces[j].kind=="ceiling"){
            // Compare the four interior truss lines with mid-bay strips.
            float z=abs(atlas.map[i].p.z);
            if(z>7.3f)continue;
            float gap=abs(remainder(z-1.8f,3.6f));
            if(gap<.10f){rib+=channel(raw[i],Combined);ribCount++;}
            if(gap>1.70f){bay+=channel(raw[i],Combined);bayCount++;}
        }
    }
    auto image=filter(atlas,raw);
    writePPM(out/"direct.ppm",w,h,image,Direct);
    writePPM(out/"sky.ppm",w,h,image,Sky);
    writePPM(out/"bounce.ppm",w,h,image,Bounce);
    writePPM(out/"combined.ppm",w,h,image,Combined);
    // The studio wrapper converts only its three standard maps. Export the
    // sun-free direct channel here for the renderer's high-res shadow pass.
    auto cwd=fs::current_path();
    fs::current_path(out);
    int status=std::system("ffmpeg -loglevel error -nostdin -y -i sky.ppm sky.png");
    fs::current_path(cwd);
    if(status!=0)throw runtime_error("ffmpeg failed to encode sky.png");
    double sec=chrono::duration<double>(chrono::steady_clock::now()-start).count();
    ofstream stats(out/"bake_stats.json"); stats.exceptions(ios::failbit|ios::badbit);
    stats<<"{\n  \"width\": "<<w<<", \"height\": "<<h<<", \"spp\": "<<spp<<", \"max_bounces\": "<<depth
         <<",\n  \"probe_count\": "<<probes.size()<<", \"probe_grid\": ["<<nx<<","<<ny<<","<<nz<<"], \"probe_spp\": "<<probeSpp
         <<",\n  \"threads\": "<<threads<<", \"elapsed_sec\": "<<sec<<", \"triangles\": "<<bvh.faces.size()<<", \"bvh_nodes\": "<<bvh.nodes.size()
         <<",\n  \"charts\": "<<scene.surfaces.size()<<", \"texels\": "<<count<<", \"gutter\": "<<gutter
         <<",\n  \"mean_direct_rgb\": "<<direct*(1.f/count)<<", \"mean_bounce_rgb\": "<<bounce*(1.f/count)
         <<",\n  \"shaded_wall_texels\": "<<eastCount<<", \"shaded_wall_sunlit\": "<<eastSun<<", \"shaded_wall_bounce_rgb\": "<<under*(1.f/eastCount)
         <<",\n  \"corridor_ceiling_texels\": "<<ceilingCount<<", \"corridor_ceiling_lit_by_lamps\": "<<ceilingLit<<", \"corridor_ceiling_bounce_rgb\": "<<ceilingBounce*(1.f/ceilingCount)
         <<",\n  \"vault_at_ribs_rgb\": "<<rib*(1.f/max(ribCount,1))<<", \"vault_mid_bay_rgb\": "<<bay*(1.f/max(bayCount,1))
         <<"\n}\n";
    cout<<"[baked] "<<count<<" texels @ "<<spp<<" spp in "<<sec<<"s; shadow leaks "<<eastSun<<"/"<<eastCount<<endl;
    return eastSun||ceilingLit?1:0;
}
