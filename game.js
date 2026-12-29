import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

/* ================= helpers ================= */
const $ = id => document.getElementById(id);
const store = {
  get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } },
  set(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }
};
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,t)=>a+(b-a)*t;
const sstep = (a,b,x)=>{ const t=clamp((x-a)/(b-a),0,1); return t*t*(3-2*t); };
const rand = (a,b)=>a+Math.random()*(b-a);
const easeOutBack = x=>{ const c1=1.70158, c3=c1+1; return 1 + c3*Math.pow(x-1,3) + c1*Math.pow(x-1,2); };
function hash2(ix,iz){ const s=Math.sin(ix*127.1+iz*311.7)*43758.5453; return s-Math.floor(s); }
function vnoise(x,z){
  const ix=Math.floor(x), iz=Math.floor(z), fx=x-ix, fz=z-iz;
  const ux=fx*fx*(3-2*fx), uz=fz*fz*(3-2*fz);
  const a=hash2(ix,iz), b=hash2(ix+1,iz), c=hash2(ix,iz+1), d=hash2(ix+1,iz+1);
  return a+(b-a)*ux+(c-a)*uz+(a-b-c+d)*ux*uz;
}
function fmtTime(t){
  if(t==null||!isFinite(t)) return '—';
  const m=Math.floor(t/60), s=t-m*60;
  return m+':'+s.toFixed(1).padStart(4,'0');
}
const el = {
  menu:$('menu'), pausePanel:$('pausePanel'), endPanel:$('endPanel'),
  topLeft:$('topLeft'), topRight:$('topRight'), speedoWrap:$('speedoWrap'), mapWrap:$('mapWrap'),
  timerVal:$('timerVal'), lapVal:$('lapVal'), cpVal:$('cpVal'), lastLapVal:$('lastLapVal'), modeLab:$('modeLab'),
  nitroBar:$('nitroBar'), countTxt:$('countTxt'), toast:$('toast'), loadLine:$('loadLine'), bestVal:$('bestVal'),
  endTime:$('endTime'), endBestLap:$('endBestLap'), endTop:$('endTop'), endBest:$('endBest'),
  minimap:$('minimap'), speedo:$('speedo')
};
let toastTimer=null;
function showToast(msg,ms=2200){
  el.toast.textContent=msg; el.toast.style.opacity=1;
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>{ el.toast.style.opacity=0; },ms);
}
if('ontouchstart' in window || navigator.maxTouchPoints>0) document.body.classList.add('touch');

/* ================= renderer / scene ================= */
const container = $('game');
const renderer = new THREE.WebGLRenderer({antialias:true, powerPreference:'high-performance'});
renderer.setSize(innerWidth,innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xe6d3ab, 220, 1600);
const camera = new THREE.PerspectiveCamera(62, innerWidth/innerHeight, 0.1, 5000);

const hemi = new THREE.HemisphereLight(0xbdd7ff, 0x8a7a55, 0.95); scene.add(hemi);
const sunDir = new THREE.Vector3(-0.55,0.62,-0.35).normalize();
const sun = new THREE.DirectionalLight(0xffe3b0, 2.9);
sun.castShadow = true;
sun.shadow.mapSize.set(2048,2048);
sun.shadow.camera.left=-75; sun.shadow.camera.right=75; sun.shadow.camera.top=75; sun.shadow.camera.bottom=-75;
sun.shadow.camera.near=10; sun.shadow.camera.far=320; sun.shadow.bias=-0.0006; sun.shadow.normalBias=0.6;
scene.add(sun); scene.add(sun.target);

/* sky dome */
{
  const skyMat = new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, fog:false,
    uniforms:{ sunDir:{value:sunDir} },
    vertexShader:`varying vec3 vDir; void main(){ vDir=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader:`varying vec3 vDir; uniform vec3 sunDir;
      void main(){
        float h=clamp(vDir.y,-0.08,1.0);
        vec3 top=vec3(0.16,0.38,0.68), mid=vec3(0.55,0.70,0.86), bot=vec3(0.98,0.86,0.62);
        vec3 col=mix(bot,mid,smoothstep(0.0,0.18,h));
        col=mix(col,top,smoothstep(0.15,0.75,h));
        float s=pow(max(dot(vDir,sunDir),0.0),180.0);
        col+=vec3(1.0,0.82,0.52)*s*1.6;
        float glow=pow(max(dot(vDir,sunDir),0.0),6.0);
        col+=vec3(1.0,0.75,0.42)*glow*0.22;
        gl_FragColor=vec4(col,1.0);
      }`
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(2800,28,16), skyMat));
}
function softCircleTexture(){
  const c=document.createElement('canvas'); c.width=c.height=64;
  const g=c.getContext('2d'); const gr=g.createRadialGradient(32,32,2,32,32,32);
  gr.addColorStop(0,'rgba(255,255,255,1)'); gr.addColorStop(0.5,'rgba(255,255,255,0.45)'); gr.addColorStop(1,'rgba(255,255,255,0)');
  g.fillStyle=gr; g.fillRect(0,0,64,64);
  return new THREE.CanvasTexture(c);
}
const softTex = softCircleTexture();
const clouds=[];
for(let i=0;i<26;i++){
  const m=new THREE.SpriteMaterial({map:softTex,color:0xffffff,transparent:true,opacity:rand(0.16,0.34),depthWrite:false});
  const s=new THREE.Sprite(m);
  const a=rand(0,Math.PI*2), r=rand(500,1500);
  s.position.set(Math.cos(a)*r, rand(150,260), Math.sin(a)*r);
  s.scale.set(rand(160,340),rand(34,70),1);
  scene.add(s); clouds.push(s);
}

/* ================= track curve ================= */
const TRACK_PTS = [
  [0,-430,2],[250,-390,4],[420,-190,7],[400,120,5],[240,330,3],[30,420,2],
  [-190,390,6],[-380,220,9],[-430,-40,7],[-330,-280,4],[-160,-400,3]
].map(p=>new THREE.Vector3(p[0],p[2],p[1]));
const curve = new THREE.CatmullRomCurve3(TRACK_PTS, true, 'catmullrom', 0.6);
const curveLen = curve.getLength();
const NS = 300;
const samplePts = curve.getSpacedPoints(NS).slice(0,NS);
const SX=[],SY=[],SZ=[];
samplePts.forEach(p=>{ SX.push(p.x); SY.push(p.y); SZ.push(p.z); });
function nearestTrack(x,z){
  let bi=0, bd=Infinity;
  for(let i=0;i<NS;i++){ const dx=x-SX[i], dz=z-SZ[i]; const d=dx*dx+dz*dz; if(d<bd){ bd=d; bi=i; } }
  return {i:bi, d:Math.sqrt(bd), x:SX[bi], y:SY[bi], z:SZ[bi]};
}
function baseH(x,z){
  const r=Math.hypot(x,z);
  let h=vnoise(x*0.01+3,z*0.01+9)*13-5 + vnoise(x*0.045,z*0.045)*2.4-1.1;
  h+=sstep(620,1200,r)*72;
  h+=sstep(850,1300,Math.abs(z+150))*22;
  return h;
}
function terrainH(x,z){
  const n=nearestTrack(x,z); const m=sstep(12,75,n.d);
  return (n.y-0.28)*(1-m) + baseH(x,z)*m;
}
function playerGroundY(x,z){
  const n=nearestTrack(x,z);
  const m=sstep(12,75,n.d);
  const terr=(n.y-0.28)*(1-m)+baseH(x,z)*m;
  const road=n.y+0.18;
  return lerp(road, terr, sstep(8.3,11.5,n.d));
}

/* ================= canvas textures ================= */
function canvasTex(w,h,draw){
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  draw(c.getContext('2d'),w,h);
  const t=new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.colorSpace=THREE.SRGBColorSpace; t.anisotropy=4;
  return t;
}
const asphaltTex = canvasTex(512,512,(g,w,h)=>{
  g.fillStyle='#34373c'; g.fillRect(0,0,w,h);
  for(let i=0;i<9000;i++){ const v=rand(38,86)|0; g.fillStyle=`rgb(${v},${v+3},${v+7})`; g.fillRect(rand(0,w),rand(0,h),2,2); }
  for(let i=0;i<26;i++){ g.fillStyle='rgba(0,0,0,0.10)'; g.beginPath(); g.ellipse(rand(0,w),rand(0,h),rand(8,34),rand(5,16),rand(0,3),0,7); g.fill(); }
  g.fillStyle='#e8e6df'; g.fillRect(10,0,7,h); g.fillRect(w-17,0,7,h);
  g.fillStyle='#f5c542'; g.fillRect(w/2-4,60,8,150);
  g.fillStyle='rgba(255,255,255,0.10)'; g.fillRect(w/2-52,0,2,h); g.fillRect(w/2+50,0,2,h);
});
function buildingTexture(base,lit){
  return canvasTex(256,512,(g,w,h)=>{
    g.fillStyle=base; g.fillRect(0,0,w,h);
    for(let y=12;y<h-16;y+=26) for(let x=12;x<w-14;x+=24){
      g.fillStyle = Math.random()<lit ? 'rgba(255,214,140,0.92)' : 'rgba(18,26,38,0.92)';
      g.fillRect(x,y,15,17);
    }
  });
}
const checkerTex = canvasTex(256,64,(g,w,h)=>{
  const s=16;
  for(let y=0;y<h/s;y++) for(let x=0;x<w/s;x++){ g.fillStyle=(x+y)%2?'#111':'#f2f2f2'; g.fillRect(x*s,y*s,s,s); }
});
function boardTexture(txt,bg,fg,sub){
  return canvasTex(512,160,(g,w,h)=>{
    g.fillStyle=bg; g.fillRect(0,0,w,h);
    g.strokeStyle=fg; g.lineWidth=8; g.strokeRect(8,8,w-16,h-16);
    g.fillStyle=fg; g.textAlign='center';
    g.font='900 58px Arial'; g.fillText(txt,w/2,sub?78:100);
    if(sub){ g.font='700 30px Arial'; g.fillText(sub,w/2,124); }
  });
}
function groundTexture(){
  const c=document.createElement('canvas'); c.width=c.height=256;
  const g=c.getContext('2d'); g.fillStyle='#cfdcc0'; g.fillRect(0,0,256,256);
  for(let i=0;i<2600;i++){ const v=rand(120,205)|0; g.fillStyle=`rgb(${v-18},${v},${v-45})`; g.fillRect(rand(0,256),rand(0,256),rand(1,4),rand(1,3)); }
  const t=new THREE.CanvasTexture(c); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(90,90); t.colorSpace=THREE.SRGBColorSpace; return t;
}

/* ================= world build ================= */
const colliders=[]; // {x,z,r}
/* terrain */
{
  const geo=new THREE.PlaneGeometry(2600,2600,170,170);
  geo.rotateX(-Math.PI/2);
  const pos=geo.attributes.position;
  const colors=new Float32Array(pos.count*3);
  const cDry=new THREE.Color(0x6da34c), cSand=new THREE.Color(0xb3a06e), cDirt=new THREE.Color(0x9a7c52), cRock=new THREE.Color(0x7e7668), tmp=new THREE.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i);
    const h=terrainH(x,z);
    pos.setY(i,h);
    const n=nearestTrack(x,z);
    const nv=vnoise(x*0.03+40,z*0.03+9);
    tmp.copy(cDry).lerp(cSand, sstep(0.35,0.75,nv));
    tmp.lerp(cDirt, (1-sstep(10,42,n.d))*0.75);
    tmp.lerp(cRock, sstep(26,60,h));
    const v=0.9+vnoise(x*0.3,z*0.3)*0.2;
    colors[i*3]=tmp.r*v; colors[i*3+1]=tmp.g*v; colors[i*3+2]=tmp.b*v;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors,3));
  geo.computeVertexNormals();
  const ground=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({map:groundTexture(),vertexColors:true,roughness:1,metalness:0}));
  ground.receiveShadow=true; scene.add(ground);
}
/* road ribbons */
function ribbon(width, yOff, mat){
  const verts=[], uvs=[], idx=[];
  for(let i=0;i<=NS;i++){
    const p=samplePts[i%NS];
    const pn=samplePts[(i+1)%NS], pp=samplePts[(i-1+NS)%NS];
    let tx=pn.x-pp.x, tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl; tz/=tl;
    const nx=-tz, nz=tx;
    verts.push(p.x+nx*width/2, p.y+yOff, p.z+nz*width/2,  p.x-nx*width/2, p.y+yOff, p.z-nz*width/2);
    uvs.push(0, i*0.42, 1, i*0.42);
    if(i<NS){ const a=i*2; idx.push(a,a+2,a+1, a+1,a+2,a+3); }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts,3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs,2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const m=new THREE.Mesh(geo,mat); m.receiveShadow=true; scene.add(m); return m;
}
ribbon(16.6, 0.10, new THREE.MeshStandardMaterial({color:0x77684f,roughness:1}));
ribbon(14, 0.18, new THREE.MeshStandardMaterial({map:asphaltTex,roughness:0.94,metalness:0.02}));
/* barriers */
{
  const geo=new THREE.BoxGeometry(8.4,0.55,0.35);
  const mat=new THREE.MeshStandardMaterial({roughness:0.6,metalness:0.1});
  const inst=new THREE.InstancedMesh(geo,mat,NS*2);
  const M=new THREE.Matrix4(), Qt=new THREE.Quaternion(), E=new THREE.Euler(), S=new THREE.Vector3(1,1,1), V=new THREE.Vector3();
  const cRed=new THREE.Color(0xd8232a), cWhite=new THREE.Color(0xf2f2f2), tc=new THREE.Color();
  let k=0;
  for(let i=0;i<NS;i++){
    const p=samplePts[i], pn=samplePts[(i+1)%NS], pp=samplePts[(i-1+NS)%NS];
    const yaw=Math.atan2(pn.x-pp.x, pn.z-pp.z);
    let tx=pn.x-pp.x, tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl; tz/=tl;
    for(const side of [1,-1]){
      V.set(p.x+(-tz)*side*8.9, p.y+0.48, p.z+(tx)*side*8.9);
      E.set(0,yaw+Math.PI/2,0); Qt.setFromEuler(E);
      M.compose(V,Qt,S); inst.setMatrixAt(k,M);
      tc.copy(((i>>1)%2===0)?cRed:cWhite); if(side<0) tc.copy(((i>>1)%2===0)?cWhite:cRed);
      inst.setColorAt(k,tc); k++;
    }
  }
  inst.castShadow=true; inst.receiveShadow=true; scene.add(inst);
}
/* start gantry + lights + checker line */
const gantryLights=[];
{
  const g=new THREE.Group();
  const p0=samplePts[0], pn=samplePts[1], pp=samplePts[NS-1];
  let tx=pn.x-pp.x, tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl; tz/=tl;
  const nx=-tz, nz=tx;
  const steel=new THREE.MeshStandardMaterial({color:0x39414c,roughness:0.45,metalness:0.7});
  [-8.6,8.6].forEach(off=>{
    const leg=new THREE.Mesh(new THREE.CylinderGeometry(0.35,0.45,7.4,12),steel);
    leg.position.set(p0.x+nx*off,p0.y+3.7,p0.z+nz*off); leg.castShadow=true; g.add(leg);
    colliders.push({x:p0.x+nx*off,z:p0.z+nz*off,r:1.1});
  });
  const beam=new THREE.Mesh(new THREE.BoxGeometry(19,1.1,0.7),steel);
  beam.position.set(p0.x,p0.y+7.3,p0.z); beam.rotation.y=Math.atan2(nx,nz)+Math.PI/2; beam.castShadow=true; g.add(beam);
  const bannerTex=boardTexture('APEX RIDE','#101722','#ffb35c','★ HYPER BIKE RACING ★');
  const bannerSideMat=new THREE.MeshStandardMaterial({color:0x101722,roughness:0.7});
  const bannerFaceMat=new THREE.MeshStandardMaterial({map:bannerTex,roughness:0.7});
  const banner=new THREE.Mesh(new THREE.BoxGeometry(11,2.6,0.35),[bannerSideMat,bannerSideMat,bannerSideMat,bannerSideMat,bannerFaceMat,bannerFaceMat]);
  banner.position.set(p0.x,p0.y+6.1,p0.z); banner.rotation.y=Math.atan2(nx,nz)+Math.PI/2; g.add(banner);
  for(let i=-1;i<=1;i++){
    const lm=new THREE.MeshStandardMaterial({color:0x220a0a,emissive:0xff2211,emissiveIntensity:0});
    const bulb=new THREE.Mesh(new THREE.SphereGeometry(0.42,14,10),lm);
    bulb.position.set(p0.x+nx*i*1.7 - tx*0.6, p0.y+7.3, p0.z+nz*i*1.7 - tz*0.6);
    g.add(bulb); gantryLights.push(lm);
  }
  const line=new THREE.Mesh(new THREE.PlaneGeometry(14,2.4),new THREE.MeshStandardMaterial({map:checkerTex,roughness:0.9}));
  line.rotation.x=-Math.PI/2; line.rotation.z=-(Math.atan2(tx,tz));
  line.position.set(p0.x,p0.y+0.2,p0.z); line.receiveShadow=true; g.add(line);
  scene.add(g);
}
function setGantryLights(mode){
  gantryLights.forEach((m,i)=>{
    if(mode==='off'){ m.emissive.setHex(0x331111); m.emissiveIntensity=0.2; }
    else if(mode==='red'){ m.emissive.setHex(0xff2211); m.emissiveIntensity=2.4; }
    else { m.emissive.setHex(0x22ff66); m.emissiveIntensity=2.4; }
  });
}
setGantryLights('off');
/* tire stacks */
{
  const geo=new THREE.TorusGeometry(0.34,0.14,8,16); geo.rotateX(Math.PI/2);
  const mat=new THREE.MeshStandardMaterial({roughness:0.9});
  const spots=[];
  for(let i=8;i<NS;i+=9){ const p=samplePts[i]; const pn=samplePts[(i+1)%NS], pp=samplePts[(i-1+NS)%NS]; let tx=pn.x-pp.x,tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl;tz/=tl; const side=(i%18<9)?1:-1; spots.push([p.x+(-tz)*side*10.2,p.y,p.z+tx*side*10.2]); }
  const inst=new THREE.InstancedMesh(geo,mat,spots.length*3);
  const M=new THREE.Matrix4(), cols=[new THREE.Color(0x17181a),new THREE.Color(0xd8232a),new THREE.Color(0xf2f2f2)];
  let k=0;
  spots.forEach((s,si)=>{
    for(let j=0;j<3;j++){
      M.makeTranslation(s[0],s[1]+0.16+j*0.27,s[2]); inst.setMatrixAt(k,M); inst.setColorAt(k,cols[(si+j)%3]); k++;
    }
  });
  inst.castShadow=true; scene.add(inst);
}
/* trees + rocks (instanced) */
{
  const dummy=new THREE.Object3D();
  const treePos=[];
  let guard=0;
  while(treePos.length<340 && guard++<4000){
    const x=rand(-1050,1050), z=rand(-1050,1050);
    const n=nearestTrack(x,z);
    if(n.d<17||n.d>1000) continue;
    const h=terrainH(x,z);
    if(h>55) continue;
    treePos.push([x,h,z,rand(0.8,1.7),rand(0,6.28)]);
  }
  const trunkGeo=new THREE.CylinderGeometry(0.16,0.3,2.4,7); trunkGeo.translate(0,1.2,0);
  const fol1=new THREE.ConeGeometry(1.7,4.4,8); fol1.translate(0,4.4,0);
  const fol2=new THREE.ConeGeometry(1.2,3.2,8); fol2.translate(0,6.4,0);
  const trunkMat=new THREE.MeshStandardMaterial({color:0x6b4a2f,roughness:1});
  const folMat=new THREE.MeshStandardMaterial({color:0x3f6132,roughness:1,flatShading:true});
  const trunks=new THREE.InstancedMesh(trunkGeo,trunkMat,treePos.length);
  const f1=new THREE.InstancedMesh(fol1,folMat,treePos.length);
  const f2=new THREE.InstancedMesh(fol2,folMat,treePos.length);
  treePos.forEach((t,i)=>{
    dummy.position.set(t[0],t[1]-0.1,t[2]); dummy.rotation.set(0,t[4],0); dummy.scale.setScalar(t[3]); dummy.updateMatrix();
    trunks.setMatrixAt(i,dummy.matrix); f1.setMatrixAt(i,dummy.matrix); f2.setMatrixAt(i,dummy.matrix);
    colliders.push({x:t[0],z:t[2],r:0.6*t[3]});
  });
  trunks.castShadow=f1.castShadow=f2.castShadow=true;
  scene.add(trunks,f1,f2);
  const rockGeo=new THREE.DodecahedronGeometry(1,0);
  const rockMat=new THREE.MeshStandardMaterial({color:0x7d7668,roughness:1,flatShading:true});
  const rocks=new THREE.InstancedMesh(rockGeo,rockMat,90);
  let placed=0; guard=0;
  while(placed<90 && guard++<2000){
    const x=rand(-1000,1000), z=rand(-1000,1000); const n=nearestTrack(x,z); if(n.d<13) continue;
    const s=rand(0.5,2.3);
    dummy.position.set(x,terrainH(x,z)+s*0.3,z); dummy.rotation.set(rand(0,3),rand(0,3),rand(0,3)); dummy.scale.setScalar(s); dummy.updateMatrix();
    rocks.setMatrixAt(placed++,dummy.matrix);
  }
  rocks.count=placed; rocks.castShadow=true; scene.add(rocks);
}
/* city buildings */
{
  const texA=buildingTexture('#54687e',0.30), texB=buildingTexture('#6b6156',0.20);
  function buildingMesh(tex){
    const m=new THREE.MeshStandardMaterial({map:tex,roughness:0.85,emissive:0xffca7a,emissiveMap:tex,emissiveIntensity:0.35});
    return new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),m,14);
  }
  const sets=[buildingMesh(texA),buildingMesh(texB)];
  const dummy=new THREE.Object3D(); const counts=[0,0];
  let guard=0, total=0;
  while(total<26 && guard++<900){
    const x=560+rand(-190,190), z=-140+rand(-210,210);
    const n=nearestTrack(x,z); if(n.d<34) continue;
    const w=rand(14,26), d=rand(14,26), hgt=rand(14,48);
    const si=counts[0]<14&&Math.random()<0.55?0:1;
    if(counts[si]>=14) continue;
    dummy.position.set(x,terrainH(x,z)+hgt/2-0.5,z); dummy.rotation.set(0,rand(0,0.6)-0.3,0); dummy.scale.set(w,hgt,d); dummy.updateMatrix();
    sets[si].setMatrixAt(counts[si]++,dummy.matrix);
    colliders.push({x,z,r:Math.max(w,d)*0.58});
    total++;
  }
  sets.forEach((s,i)=>{ s.count=counts[i]; scene.add(s); });
}
/* billboards + lamps */
{
  const texts=[['APEX RIDE','#101722','#ffb35c','★ HYPER BIKE RACING ★'],['NITRO','#082a3d','#7fd4ff','FEEL THE BOOST'],['BRAKE!','#3d0d0d','#ffb0a0','HAIRPIN AHEAD'],['TURBO','#0d2b16','#9fe8b0','FULL SEND'],['GO GO GO','#101722','#ffffff',''],['1250m','#2b2108','#ffd97a','APEX GP']];
  const postMat=new THREE.MeshStandardMaterial({color:0x3a4149,roughness:0.6,metalness:0.5});
  texts.forEach((t,ti)=>{
    const i=18+ti*47; const p=samplePts[i%NS]; const pn=samplePts[(i+1)%NS], pp=samplePts[(i-1+NS)%NS];
    let tx=pn.x-pp.x,tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl;tz/=tl;
    const side=ti%2?1:-1; const bx=p.x+(-tz)*side*13, bz=p.z+tx*side*13, by=terrainH(bx,bz);
    const grp=new THREE.Group(); grp.position.set(bx,by,bz); grp.rotation.y=Math.atan2(-(-tz)*side,-tx*side)+Math.PI/2;
    const post=new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.18,4.6,8),postMat); post.position.y=2.3; post.castShadow=true; grp.add(post);
    const board=new THREE.Mesh(new THREE.PlaneGeometry(7.4,2.3),new THREE.MeshStandardMaterial({map:boardTexture(t[0],t[1],t[2],t[3]),roughness:0.7,side:THREE.DoubleSide}));
    board.position.y=4.6; board.castShadow=true; grp.add(board);
    scene.add(grp);
  });
  for(let i=0;i<NS;i+=24){
    const p=samplePts[i]; const pn=samplePts[(i+1)%NS], pp=samplePts[(i-1+NS)%NS];
    let tx=pn.x-pp.x,tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl;tz/=tl;
    const side=(i/24)%2?1:-1; const bx=p.x+(-tz)*side*10.4, bz=p.z+tx*side*10.4, by=terrainH(bx,bz);
    const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.09,0.13,7,7),postMat);
    pole.position.set(bx,by+3.5,bz); pole.castShadow=true; scene.add(pole);
    const head=new THREE.Mesh(new THREE.BoxGeometry(0.9,0.18,0.3),new THREE.MeshStandardMaterial({color:0x222222,emissive:0xfff2cc,emissiveIntensity:0.7}));
    head.position.set(bx-(-tz)*side*0.8,by+7,bz-tx*side*0.8); head.rotation.y=Math.atan2(tx,tz); scene.add(head);
    colliders.push({x:bx,z:bz,r:0.5});
  }
}
/* distant mountains */
{
  const mat=new THREE.MeshStandardMaterial({color:0x66785f,roughness:1,flatShading:true});
  const mat2=new THREE.MeshStandardMaterial({color:0x596b57,roughness:1,flatShading:true});
  for(let i=0;i<12;i++){
    const a=i/12*Math.PI*2+rand(-0.15,0.15), r=rand(980,1280);
    const rad=rand(210,360), seed=rand(0,20);
    const geo=new THREE.IcosahedronGeometry(rad,2);
    const pp=geo.attributes.position;
    for(let vi=0;vi<pp.count;vi++){
      const vx=pp.getX(vi), vy=pp.getY(vi), vz=pp.getZ(vi);
      const hh=Math.sin(vx*0.011+seed*7.3+vy*0.007)*Math.sin(vz*0.009-seed*3.1+vy*0.005)*Math.sin(vy*0.013+seed);
      const sc=1+hh*0.36;
      const ny=vy<0?vy*sc*0.30:vy*sc*0.66;
      pp.setXYZ(vi,vx*sc,ny,vz*sc);
    }
    geo.computeVertexNormals();
    const m=new THREE.Mesh(geo, i%2?mat:mat2);
    m.position.set(Math.cos(a)*r,rand(-15,20),Math.sin(a)*r);
    m.rotation.y=rand(0,3); m.scale.set(rand(0.9,1.35),1,rand(0.6,0.95));
    scene.add(m);
  }
}

/* ================= materials / small builders ================= */
const M = {
  steelDark:new THREE.MeshStandardMaterial({color:0x3c434b,roughness:0.42,metalness:0.8}),
  chrome:new THREE.MeshStandardMaterial({color:0xc9ced4,roughness:0.18,metalness:0.95}),
  black:new THREE.MeshStandardMaterial({color:0x15171a,roughness:0.72,metalness:0.25}),
  tire:new THREE.MeshStandardMaterial({color:0x111214,roughness:0.95}),
  glassDark:new THREE.MeshStandardMaterial({color:0x10161f,roughness:0.12,metalness:0.6}),
  skin:new THREE.MeshStandardMaterial({color:0xc9a07a,roughness:0.8}),
  suit:new THREE.MeshStandardMaterial({color:0x22262e,roughness:0.85}),
  suitAccent:new THREE.MeshStandardMaterial({color:0xff8c1a,roughness:0.6})
};
function box(w,h,d,mat,x=0,y=0,z=0,parent){
  const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);
  m.position.set(x,y,z); m.castShadow=true; if(parent)parent.add(m); return m;
}
function cyl(rt,rb,h,mat,x=0,y=0,z=0,parent,seg=14){
  const m=new THREE.Mesh(new THREE.CylinderGeometry(rt,rb,h,seg),mat);
  m.position.set(x,y,z); m.castShadow=true; if(parent)parent.add(m); return m;
}
function limbBetween(a,b,r,mat,parent){
  const dir=new THREE.Vector3().subVectors(b,a); const len=dir.length();
  const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r*0.9,len,10),mat);
  m.position.copy(a).addScaledVector(dir,0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir.normalize());
  m.castShadow=true; if(parent)parent.add(m); return m;
}
function makeFallbackBike(accentHex){
  const g=new THREE.Group();
  const accent=new THREE.MeshStandardMaterial({color:accentHex,roughness:0.28,metalness:0.35});
  function wheel(z){
    const wg=new THREE.Group(); wg.position.set(0,0.33,z); g.add(wg);
    const tire=new THREE.Mesh(new THREE.TorusGeometry(0.255,0.095,10,28),M.tire);
    tire.rotation.y=Math.PI/2; tire.castShadow=true; wg.add(tire);
    const rim=cyl(0.17,0.17,0.07,M.chrome,0,0,0,wg,18); rim.rotation.z=Math.PI/2;
    for(let i=0;i<3;i++){ const sp=box(0.05,0.44,0.045,M.steelDark,0,0,0,wg); sp.rotation.x=i*Math.PI/3; }
    return wg;
  }
  wheel(0.72); wheel(-0.68);
  box(0.34,0.3,0.72,M.black,0,0.44,-0.02,g);                       // engine
  const tank=new THREE.Mesh(new THREE.SphereGeometry(0.5,18,12),accent);
  tank.scale.set(0.34,0.24,0.62); tank.position.set(0,0.76,0.14); tank.castShadow=true; g.add(tank);
  const seat=box(0.3,0.1,0.52,M.black,0,0.8,-0.34,g); seat.rotation.x=0.08;
  const tail=box(0.26,0.09,0.42,accent,0,0.92,-0.62,g); tail.rotation.x=-0.28;
  const fair=box(0.42,0.52,0.16,accent,0,0.8,0.6,g); fair.rotation.x=-0.38;
  const shield=new THREE.Mesh(new THREE.PlaneGeometry(0.34,0.34),new THREE.MeshStandardMaterial({color:0x9fd0e8,roughness:0.1,metalness:0.4,transparent:true,opacity:0.55,side:THREE.DoubleSide}));
  shield.position.set(0,1.08,0.52); shield.rotation.x=-0.5; g.add(shield);
  const hl=box(0.2,0.09,0.04,new THREE.MeshStandardMaterial({color:0xfff6d8,emissive:0xffedb8,emissiveIntensity:1.6}),0,0.78,0.7,g);
  [-1,1].forEach(s=>{
    limbBetween(new THREE.Vector3(s*0.07,0.98,0.5),new THREE.Vector3(s*0.07,0.33,0.72),0.028,M.chrome,g);
    limbBetween(new THREE.Vector3(s*0.07,0.9,0.46),new THREE.Vector3(s*0.26,1.0,0.44),0.02,M.black,g);
    box(0.16,0.09,0.03,M.black,s*0.3,1.12,0.42,g);
  });
  const bar=cyl(0.022,0.022,0.56,M.steelDark,0,1.0,0.45,g); bar.rotation.z=Math.PI/2;
  const ex=cyl(0.045,0.055,0.66,M.chrome,0.17,0.36,-0.55,g); ex.rotation.x=Math.PI/2;
  return g;
}
const helmetChoice = {color:0xd8232a, visor:'dark'};
let helmetMats = null;
const VISORS = {
  dark:{color:0x11151c,roughness:0.08,metalness:0.7,opacity:1,transparent:false},
  clear:{color:0xa8cfe0,roughness:0.05,metalness:0.1,opacity:0.35,transparent:true},
  gold:{color:0xd9a41e,roughness:0.14,metalness:0.95,opacity:1,transparent:false},
  red:{color:0xc01428,roughness:0.1,metalness:0.85,opacity:1,transparent:false}
};
function makeHelmet(){
  const g=new THREE.Group();
  const shellMat=new THREE.MeshStandardMaterial({color:helmetChoice.color,roughness:0.22,metalness:0.35});
  const shell=new THREE.Mesh(new THREE.SphereGeometry(0.168,28,22),shellMat);
  shell.scale.set(1,1.06,1.16); shell.castShadow=true; g.add(shell);
  const visorMat=new THREE.MeshStandardMaterial({color:0x11151c,roughness:0.08,metalness:0.7});
  const visor=new THREE.Mesh(new THREE.SphereGeometry(0.173,28,18),visorMat);
  visor.scale.set(0.92,0.52,0.62); visor.position.set(0,0.015,0.105); g.add(visor);
  const stripe=new THREE.Mesh(new THREE.BoxGeometry(0.07,0.012,0.3),new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.3}));
  stripe.position.set(0,0.173,-0.01); stripe.rotation.x=0.12; g.add(stripe);
  helmetMats={shellMat,visorMat};
  applyHelmetChoice();
  return g;
}
function applyHelmetChoice(){
  if(!helmetMats) return;
  helmetMats.shellMat.color.setHex(helmetChoice.color);
  const v=VISORS[helmetChoice.visor]||VISORS.dark;
  helmetMats.visorMat.color.setHex(v.color);
  helmetMats.visorMat.roughness=v.roughness; helmetMats.visorMat.metalness=v.metalness;
  helmetMats.visorMat.opacity=v.opacity; helmetMats.visorMat.transparent=v.transparent;
  helmetMats.visorMat.needsUpdate=true;
}
function makeFallbackRider(){
  const g=new THREE.Group();
  const V=(x,y,z)=>new THREE.Vector3(x,y,z);
  [-1,1].forEach(s=>{
    limbBetween(V(s*0.17,0.98,-0.06),V(s*0.25,0.82,0.36),0.075,M.suit,g);       // thigh
    limbBetween(V(s*0.25,0.82,0.36),V(s*0.21,0.42,0.08),0.06,M.suit,g);          // shin
    box(0.11,0.09,0.26,M.black,s*0.21,0.38,0.14,g);                              // boot
    limbBetween(V(s*0.26,1.34,0.10),V(s*0.30,1.12,0.38),0.055,M.suit,g);         // upper arm
    limbBetween(V(s*0.30,1.12,0.38),V(s*0.26,1.0,0.5),0.048,M.suit,g);           // forearm
    const acc=box(0.13,0.16,0.2,M.suitAccent,s*0.26,1.3,0.02,g); acc.rotation.x=0.3;
  });
  const torso=box(0.42,0.58,0.26,M.suit,0,1.22,0.02,g); torso.rotation.x=0.32;
  const helm=makeHelmet(); helm.position.set(0,1.56,0.24); helm.rotation.x=0.18; g.add(helm);
  g.traverse(o=>{ if(o.isMesh) o.castShadow=true; });
  return g;
}
function makeFallbackCar(kind){
  const g=new THREE.Group();
  if(kind==='tuktuk'){
    const green=new THREE.MeshStandardMaterial({color:0x1d7a4a,roughness:0.5,metalness:0.2});
    const yellow=new THREE.MeshStandardMaterial({color:0xf2b51e,roughness:0.5,metalness:0.2});
    box(1.3,0.5,2.2,green,0,0.55,0,g);
    box(1.24,0.75,1.25,yellow,0,1.25,-0.3,g);
    const shield=box(1.1,0.5,0.06,M.glassDark,0,1.15,0.75,g); shield.rotation.x=-0.25;
    [[-0.55,0.8],[0.55,0.8],[-0.55,-0.85],[0.55,-0.85]].forEach(p=>{ const w=cyl(0.26,0.26,0.12,M.tire,p[0],0.26,p[1],g,14); w.rotation.z=Math.PI/2; });
    return g;
  }
  const suv = kind==='merc';
  const paint=new THREE.MeshStandardMaterial({color:suv?0x15171a:0xb8bcc2,roughness:0.35,metalness:0.5});
  box(1.82,suv?0.72:0.5,4.4,paint,0,suv?0.68:0.55,0,g);
  box(1.66,0.55,suv?2.4:2.0,M.glassDark,0,suv?1.28:0.98,suv?0.1:-0.15,g);
  [[-0.82,1.45],[0.82,1.45],[-0.82,-1.45],[0.82,-1.45]].forEach(p=>{ const w=cyl(0.34,0.34,0.2,M.tire,p[0],0.34,p[1],g,16); w.rotation.z=Math.PI/2; });
  box(0.34,0.1,0.05,new THREE.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb8,emissiveIntensity:1.2}),-0.55,0.72,2.21,g);
  box(0.34,0.1,0.05,new THREE.MeshStandardMaterial({color:0xfff2cc,emissive:0xffedb8,emissiveIntensity:1.2}),0.55,0.72,2.21,g);
  box(0.34,0.09,0.05,new THREE.MeshStandardMaterial({color:0xff2a22,emissive:0xff2216,emissiveIntensity:1.2}),-0.55,0.72,-2.21,g);
  box(0.34,0.09,0.05,new THREE.MeshStandardMaterial({color:0xff2a22,emissive:0xff2216,emissiveIntensity:1.2}),0.55,0.72,-2.21,g);
  return g;
}

/* ================= model loading ================= */
const EMBEDDED_MODELS = globalThis.EMBEDDED_MODELS || null;
const gltfLoader = new GLTFLoader();
const templates = {}; const templateFailed = {};
let settledModels = 0;
const TOTAL_MODELS = 7;
function glbArrayBuffer(name){
  const b64 = EMBEDDED_MODELS && EMBEDDED_MODELS[name];
  if(!b64) return null;
  const bin = atob(b64); const bytes = new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  return bytes.buffer;
}
function loadGLB(name){
  const buf = glbArrayBuffer(name);
  if(buf) return new Promise((res,rej)=>gltfLoader.parse(buf,'',(gg)=>res(gg),(e)=>rej(e)));
  return gltfLoader.loadAsync('models/'+name+'.glb');
}
function fitHolder(inner,{target,axis,ground=true}){
  const holder=new THREE.Group(); holder.add(inner);
  holder.updateMatrixWorld(true);
  inner.traverse(o=>{ if(o.isSkinnedMesh){ o.frustumCulled=false; try{ o.computeBoundingBox(); }catch(e){} } });
  holder.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(holder,true);
  const size=box.getSize(new THREE.Vector3()); const ctr=box.getCenter(new THREE.Vector3());
  const dims={x:size.x,y:size.y,z:size.z};
  const s=target/(dims[axis]||1);
  inner.scale.setScalar(s);
  inner.position.set(-ctr.x*s, -(ground?box.min.y:ctr.y)*s, -ctr.z*s);
  holder.userData.fitSize=new THREE.Vector3(size.x*s,size.y*s,size.z*s);
  return holder;
}
function shadowify(obj){
  obj.traverse(o=>{ if(o.isMesh){ o.castShadow=true; o.receiveShadow=false; if(o.isSkinnedMesh) o.frustumCulled=false; } });
}
function onModelSettled(){
  settledModels++;
  if(settledModels>=TOTAL_MODELS) el.loadLine.textContent='All models loaded ✓';
  else el.loadLine.textContent=`Loading real 3D models… ${settledModels}/${TOTAL_MODELS}`;
}

/* ================= bike / rider rig ================= */
const BIKES = [
  {id:'ducati', name:'V4R Panigale', model:'ducati', axis:'x', target:2.08, rotY:Math.PI/2, rider:'coolman', riderY:0.10, riderZ:0.16, top:84, accel:27, grip:1.12, brake:36, accent:0xd8232a, exhaust:[0,0.42,-1.02]},
  {id:'combo', name:'Cruiser Custom', model:'combo', axis:'z', target:2.05, rotY:0, rider:null, top:60, accel:21, grip:0.95, brake:30, accent:0xb06a2c, exhaust:[0.24,0.36,-0.95]},
  {id:'concept', name:'Volt X-Concept', model:'conceptbike', axis:'z', target:2.25, rotY:Math.PI, rider:'coolman', riderY:0.10, riderZ:0.16, top:90, accel:34, grip:1.02, brake:36, accent:0x3a86d9, exhaust:[0,0.4,-1.08]}
];
let selectedBike = 0;
const vehicleGroup = new THREE.Group(); scene.add(vehicleGroup);
const leanGroup = new THREE.Group(); vehicleGroup.add(leanGroup);
let riderState = null;
let flameMesh = null;
let bikeRealNow = false, riderRealNow = false;

const BONE_RE={upLegL:/LeftUpLeg/,legL:/LeftLeg/,footL:/LeftFoot/,armL:/LeftArm/,foreL:/LeftForeArm/,upLegR:/RightUpLeg/,legR:/RightLeg/,footR:/RightFoot/,armR:/RightArm/,foreR:/RightForeArm/,spine:/Spine2/,head:/Head/};
const _bq1=new THREE.Quaternion(), _bq2=new THREE.Quaternion(), _bq3=new THREE.Quaternion(), _bv1=new THREE.Vector3(), _bv2=new THREE.Vector3(), _bvX=new THREE.Vector3(1,0,0);
function boneRotX(bone,base,rx){
  if(!bone||!base) return;
  _bq3.setFromAxisAngle(_bvX,rx||0);
  bone.quaternion.copy(base).multiply(_bq3);
}
function boneAim(root,bone,base,dx,dy,dz){
  if(!bone||!base||!bone.parent) return;
  bone.quaternion.copy(base); bone.updateWorldMatrix(true,false);
  root.getWorldQuaternion(_bq1); bone.parent.getWorldQuaternion(_bq2);
  _bv1.set(dx,dy,dz).normalize().applyQuaternion(_bq1).applyQuaternion(_bq3.copy(_bq2).invert());
  _bv2.set(0,1,0).applyQuaternion(base).normalize();
  bone.quaternion.setFromUnitVectors(_bv2,_bv1).multiply(base);
}
function poseRider(rs, steerSm, speedNorm, nitroOn){
  const B=rs.bones, Q=rs.baseQ, root=rs.group;
  if(!B.upLegL) return;
  boneRotX(B.spine,Q.spine, 0.30 + speedNorm*0.12 + (nitroOn?0.05:0));
  boneAim(root,B.upLegL,Q.upLegL, 0.08,-0.34,0.93);  boneAim(root,B.upLegR,Q.upLegR,-0.08,-0.34,0.93);
  boneAim(root,B.legL,Q.legL, 0.05,-0.78,-0.52);     boneAim(root,B.legR,Q.legR,-0.05,-0.78,-0.52);
  boneAim(root,B.footL,Q.footL, 0.03,-0.05,1.0);     boneAim(root,B.footR,Q.footR,-0.03,-0.05,1.0);
  boneAim(root,B.armL,Q.armL, 0.30,-0.58,0.75);      boneAim(root,B.armR,Q.armR,-0.30,-0.58,0.75);
  boneAim(root,B.foreL,Q.foreL, 0.14,-0.32,0.92);    boneAim(root,B.foreR,Q.foreR,-0.14,-0.32,0.92);
  const hy=steerSm*0.5;
  boneAim(root,B.head,Q.head, Math.sin(hy)*0.95, 0.30, Math.cos(hy)*0.95);
}
function makeRealRider(cfg){
  const clone=SkeletonUtils.clone(templates.coolman.scene);
  clone.traverse(o=>{ if(o.isMesh){ o.castShadow=true; o.receiveShadow=false; o.frustumCulled=false; } });
  const holder=fitHolder(clone,{target:1.78,axis:'y',ground:true});
  const B={};
  clone.traverse(o=>{ if(o.isBone){ for(const k in BONE_RE) if(BONE_RE[k].test(o.name) && !B[k]) B[k]=o; } });
  const mx=new THREE.AnimationMixer(clone);
  const sit=(templates.coolman.animations||[]).find(a=>a.name.toLowerCase().includes('sit'));
  let baseQ={};
  if(sit){ const act=mx.clipAction(sit); act.play(); mx.setTime(0.05); act.paused=true; }
  clone.updateMatrixWorld(true);
  for(const k in B) baseQ[k]=B[k].quaternion.clone();
  const rs={group:holder, inner:clone, bones:B, baseQ, mixer:mx, helmet:null};
  if(B.head){
    const helm=makeHelmet();
    helm.position.set(0,0.085,0.01);
    B.head.add(helm); rs.helmet=helm;
  }
  holder.position.set(0,cfg.riderY||0,cfg.riderZ||0);
  poseRider(rs,0,0,false);
  return rs;
}
function buildVehicle(idx){
  const cfg=BIKES[idx];
  if(riderState && riderState.mixer){ try{ riderState.mixer.stopAllAction(); }catch(e){} }
  riderState=null; helmetMats=null;
  while(leanGroup.children.length) leanGroup.remove(leanGroup.children[0]);
  bikeRealNow=false; riderRealNow=false;
  // bike body
  if(templates[cfg.model]){
    const inner=templates[cfg.model].scene.clone(true);
    const holder=fitHolder(inner,{target:cfg.target,axis:cfg.axis,ground:true});
    holder.rotation.y=cfg.rotY;
    shadowify(holder);
    leanGroup.add(holder);
    bikeRealNow=true;
  } else {
    leanGroup.add(makeFallbackBike(cfg.accent));
  }
  // rider
  if(cfg.rider==='coolman'){
    if(templates.coolman){
      riderState=makeRealRider(cfg);
      leanGroup.add(riderState.group);
      riderRealNow=true;
    } else {
      const fr=makeFallbackRider();
      fr.position.set(0,cfg.riderY||0,cfg.riderZ||0);
      leanGroup.add(fr);
    }
  }
  else if(!bikeRealNow){
    const fr=makeFallbackRider();
    fr.position.set(0,0.02,0.08);
    leanGroup.add(fr);
  }
  // nitro flame
  const flameMat=new THREE.MeshBasicMaterial({color:0x66c4ff,transparent:true,opacity:0.85,blending:THREE.AdditiveBlending,depthWrite:false});
  flameMesh=new THREE.Mesh(new THREE.ConeGeometry(0.09,0.85,12),flameMat);
  flameMesh.rotation.x=-Math.PI/2; // cone apex +Y -> -Z (backward)
  flameMesh.position.set(cfg.exhaust[0],cfg.exhaust[1],cfg.exhaust[2]-0.3);
  flameMesh.visible=false;
  leanGroup.add(flameMesh);
  leanGroup.rotation.set(0,0,0); leanGroup.position.y=0;
}

/* ================= traffic ================= */
const TRAFFIC_CFG = [
  {type:'merc', model:'merc', axis:'z', target:4.5, rotY:0, speed:[13,17]},
  {type:'classic', model:'classiccar', axis:'x', target:4.5, rotY:-Math.PI/2, speed:[11,15]},
  {type:'tuktuk', model:'tuktuk', axis:'z', target:2.6, rotY:0, speed:[9,13]}
];
const trafficTemplatesFitted = {};
const trafficAgents = [];
function makeTrafficAgent(i){
  const cfg=TRAFFIC_CFG[i%3];
  const group=new THREE.Group(); scene.add(group);
  const holder=makeFallbackCar(cfg.type); group.add(holder);
  const agent={group, holder, cfg, u:rand(0,1), lane:Math.random()<0.5?-3.4:3.4, speed:rand(cfg.speed[0],cfg.speed[1]), real:false};
  trafficAgents.push(agent);
  return agent;
}
for(let i=0;i<9;i++) makeTrafficAgent(i);
function swapTrafficReal(type){
  const cfg=TRAFFIC_CFG.find(c=>c.type===type);
  if(!cfg || !templates[cfg.model]) return;
  const inner=templates[cfg.model].scene.clone(true);
  const fitted=fitHolder(inner,{target:cfg.target,axis:cfg.axis,ground:true});
  fitted.rotation.y=cfg.rotY;
  shadowify(fitted);
  trafficTemplatesFitted[type]=fitted;
  for(const a of trafficAgents){
    if(a.cfg.type!==type || a.real) continue;
    const clone=fitted.clone(true);
    a.group.remove(a.holder); a.group.add(clone); a.holder=clone; a.real=true;
  }
}
const _carP=new THREE.Vector3(), _carT=new THREE.Vector3(), _carR=new THREE.Vector3();
function updateTraffic(dt){
  for(const a of trafficAgents){
    a.u=(a.u + a.speed*dt/curveLen)%1;
    curve.getPointAt(a.u,_carP); curve.getTangentAt(a.u,_carT);
    _carR.set(-_carT.z,0,_carT.x);
    a.group.position.set(_carP.x+_carR.x*a.lane, _carP.y+0.16, _carP.z+_carR.z*a.lane);
    a.group.rotation.y=Math.atan2(_carT.x,_carT.z);
    a.group.updateMatrixWorld();
  }
}

/* ================= audio (synth) ================= */
const AU = {
  ctx:null, muted:false,
  init(){
    if(this.ctx) { if(this.ctx.state==='suspended') this.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if(!C) return;
    this.ctx=new C();
    const ctx=this.ctx;
    this.master=ctx.createGain(); this.master.gain.value=0.9; this.master.connect(ctx.destination);
    // engine
    this.engGain=ctx.createGain(); this.engGain.gain.value=0.0;
    this.engFilter=ctx.createBiquadFilter(); this.engFilter.type='lowpass'; this.engFilter.frequency.value=900;
    this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
    this.osc1=ctx.createOscillator(); this.osc1.type='sawtooth';
    this.osc2=ctx.createOscillator(); this.osc2.type='sawtooth';
    this.osc3=ctx.createOscillator(); this.osc3.type='square';
    const g2=ctx.createGain(); g2.gain.value=0.5;
    const g3=ctx.createGain(); g3.gain.value=0.55;
    this.osc1.connect(this.engFilter); this.osc2.connect(g2); g2.connect(this.engFilter);
    this.osc3.connect(g3); g3.connect(this.engFilter);
    this.osc1.start(); this.osc2.start(); this.osc3.start();
    // noise buffer
    const len=ctx.sampleRate*2; this.noiseBuf=ctx.createBuffer(1,len,ctx.sampleRate);
    const d=this.noiseBuf.getChannelData(0);
    for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
    // wind
    const wind=ctx.createBufferSource(); wind.buffer=this.noiseBuf; wind.loop=true;
    const wf=ctx.createBiquadFilter(); wf.type='bandpass'; wf.frequency.value=520; wf.Q.value=0.4;
    this.windGain=ctx.createGain(); this.windGain.gain.value=0;
    wind.connect(wf); wf.connect(this.windGain); this.windGain.connect(this.master); wind.start();
    // skid
    const skid=ctx.createBufferSource(); skid.buffer=this.noiseBuf; skid.loop=true; skid.playbackRate.value=0.7;
    const sf=ctx.createBiquadFilter(); sf.type='bandpass'; sf.frequency.value=950; sf.Q.value=1.6;
    this.skidGain=ctx.createGain(); this.skidGain.gain.value=0;
    skid.connect(sf); sf.connect(this.skidGain); this.skidGain.connect(this.master); skid.start();
    // nitro hiss
    const nz=ctx.createBufferSource(); nz.buffer=this.noiseBuf; nz.loop=true; nz.playbackRate.value=1.3;
    const nf=ctx.createBiquadFilter(); nf.type='highpass'; nf.frequency.value=1800;
    this.nitroGain=ctx.createGain(); this.nitroGain.gain.value=0;
    nz.connect(nf); nf.connect(this.nitroGain); this.nitroGain.connect(this.master); nz.start();
  },
  engine(rpm, throttle, active){
    if(!this.ctx) return;
    const f=46+rpm*265;
    const t=this.ctx.currentTime;
    this.osc1.frequency.setTargetAtTime(f,t,0.03);
    this.osc2.frequency.setTargetAtTime(f*2.01,t,0.03);
    this.osc3.frequency.setTargetAtTime(f/2,t,0.03);
    this.engFilter.frequency.setTargetAtTime(500+rpm*2100+throttle*700,t,0.05);
    this.engGain.gain.setTargetAtTime(active?0.13+throttle*0.1:0.0,t,0.08);
  },
  wind(v){ if(this.ctx) this.windGain.gain.setTargetAtTime(clamp(v*v,0,1)*0.32,this.ctx.currentTime,0.1); },
  skid(v){ if(this.ctx) this.skidGain.gain.setTargetAtTime(clamp(v,0,1)*0.3,this.ctx.currentTime,0.05); },
  nitro(on){ if(this.ctx) this.nitroGain.gain.setTargetAtTime(on?0.22:0,this.ctx.currentTime,0.06); },
  beep(freq=880,dur=0.14,gain=0.16,type='square'){
    if(!this.ctx) return; const ctx=this.ctx,t=ctx.currentTime;
    const o=ctx.createOscillator(), g=ctx.createGain();
    o.type=type; o.frequency.value=freq;
    g.gain.setValueAtTime(gain,t); g.gain.exponentialRampToValueAtTime(0.001,t+dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t+dur+0.02);
  },
  crash(){
    if(!this.ctx) return; const ctx=this.ctx,t=ctx.currentTime;
    const n=ctx.createBufferSource(); n.buffer=this.noiseBuf;
    const f=ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=420;
    const g=ctx.createGain(); g.gain.setValueAtTime(0.55,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.3);
    n.connect(f); f.connect(g); g.connect(this.master); n.start(t); n.stop(t+0.35);
  },
  toggleMute(){
    this.muted=!this.muted;
    if(this.master) this.master.gain.value=this.muted?0:0.9;
    return this.muted;
  }
};

/* ================= particles ================= */
const smoke = (()=>{
  const N=520;
  const pos=new Float32Array(N*3), col=new Float32Array(N*3);
  for(let i=0;i<N;i++){ pos[i*3+1]=-999; }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
  geo.setAttribute('color', new THREE.BufferAttribute(col,3));
  const mat=new THREE.PointsMaterial({size:0.62,map:softTex,transparent:true,opacity:0.42,depthWrite:false,vertexColors:true,sizeAttenuation:true});
  const pts=new THREE.Points(geo,mat); pts.frustumCulled=false; scene.add(pts);
  const vel=new Float32Array(N*3), life=new Float32Array(N), maxLife=new Float32Array(N);
  const baseCol=new Float32Array(N*3);
  let head=0;
  function spawn(p, vx,vy,vz, lifeT, r,g,b){
    const i=head; head=(head+1)%N;
    pos[i*3]=p.x; pos[i*3+1]=p.y; pos[i*3+2]=p.z;
    vel[i*3]=vx; vel[i*3+1]=vy; vel[i*3+2]=vz;
    life[i]=maxLife[i]=lifeT;
    baseCol[i*3]=r; baseCol[i*3+1]=g; baseCol[i*3+2]=b;
    col[i*3]=r; col[i*3+1]=g; col[i*3+2]=b;
  }
  function update(dt){
    for(let i=0;i<N;i++){
      if(life[i]<=0) continue;
      life[i]-=dt;
      if(life[i]<=0){ pos[i*3+1]=-999; continue; }
      pos[i*3]+=vel[i*3]*dt; pos[i*3+1]+=vel[i*3+1]*dt; pos[i*3+2]+=vel[i*3+2]*dt;
      vel[i*3+1]+=0.7*dt;
      const f=life[i]/maxLife[i];
      col[i*3]=baseCol[i*3]*f; col[i*3+1]=baseCol[i*3+1]*f; col[i*3+2]=baseCol[i*3+2]*f;
    }
    geo.attributes.position.needsUpdate=true;
    geo.attributes.color.needsUpdate=true;
  }
  return {spawn,update};
})();
const sparks = (()=>{
  const N=160;
  const pos=new Float32Array(N*3), col=new Float32Array(N*3);
  for(let i=0;i<N;i++){ pos[i*3+1]=-999; col[i*3]=1; col[i*3+1]=0.75; col[i*3+2]=0.3; }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos,3));
  geo.setAttribute('color', new THREE.BufferAttribute(col,3));
  const mat=new THREE.PointsMaterial({size:0.16,map:softTex,transparent:true,opacity:0.95,depthWrite:false,vertexColors:true,blending:THREE.AdditiveBlending,sizeAttenuation:true});
  const pts=new THREE.Points(geo,mat); pts.frustumCulled=false; scene.add(pts);
  const vel=new Float32Array(N*3), life=new Float32Array(N);
  let head=0;
  function burst(p,count=16){
    for(let k=0;k<count;k++){
      const i=head; head=(head+1)%N;
      pos[i*3]=p.x; pos[i*3+1]=p.y; pos[i*3+2]=p.z;
      const th=rand(0,Math.PI*2), ph=rand(-0.3,1.1), sp=rand(2,7);
      vel[i*3]=Math.cos(th)*Math.cos(ph)*sp; vel[i*3+1]=Math.sin(ph)*sp+2; vel[i*3+2]=Math.sin(th)*Math.cos(ph)*sp;
      life[i]=rand(0.25,0.6);
    }
  }
  function update(dt){
    for(let i=0;i<N;i++){
      if(life[i]<=0) continue;
      life[i]-=dt;
      if(life[i]<=0){ pos[i*3+1]=-999; continue; }
      vel[i*3+1]-=9*dt;
      pos[i*3]+=vel[i*3]*dt; pos[i*3+1]+=vel[i*3+1]*dt; pos[i*3+2]+=vel[i*3+2]*dt;
    }
    geo.attributes.position.needsUpdate=true;
  }
  return {burst,update};
})();

/* ================= input ================= */
const input={throttle:0,brake:0,steer:0,handbrake:false,nitro:false,wheelie:false};
const keys={};
const touch={left:false,right:false,gas:false,brake:false,nitro:false};
addEventListener('keydown',e=>{
  if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  keys[e.code]=true;
  if(e.code==='KeyC') cycleCamera();
  if(e.code==='KeyM') toggleMuteBtn();
  if(e.code==='KeyR' && (state==='playing')) resetToRoad();
  if(e.code==='Escape'){ if(state==='playing') pauseGame(); else if(state==='paused') resumeGame(); }
});
addEventListener('keyup',e=>{ keys[e.code]=false; });
function pollInput(){
  input.throttle=(keys.KeyW||keys.ArrowUp||touch.gas)?1:0;
  input.brake=(keys.KeyS||keys.ArrowDown||touch.brake)?1:0;
  const l=(keys.KeyA||keys.ArrowLeft||touch.left)?1:0;
  const r=(keys.KeyD||keys.ArrowRight||touch.right)?1:0;
  input.steer=r-l;
  input.handbrake=!!keys.Space;
  input.nitro=!!(keys.ShiftLeft||keys.ShiftRight||touch.nitro);
  input.wheelie=!!keys.KeyF;
}
function bindHold(id,prop){
  const b=$(id); if(!b) return;
  const on=e=>{ e.preventDefault(); touch[prop]=true; b.classList.add('on'); };
  const off=e=>{ e.preventDefault(); touch[prop]=false; b.classList.remove('on'); };
  b.addEventListener('pointerdown',on);
  b.addEventListener('pointerup',off);
  b.addEventListener('pointerleave',off);
  b.addEventListener('pointercancel',off);
}
bindHold('tLeft','left'); bindHold('tRight','right'); bindHold('tGas','gas'); bindHold('tBrake','brake'); bindHold('tNitro','nitro');

/* ================= game state ================= */
let state='menu';           // menu | countdown | playing | paused | finished
let mode='race';            // race | free
let time=0;
const player={ pos:new THREE.Vector3(), vel:new THREE.Vector3(), heading:0, steerSm:0, speed:0, vfwd:0, vlat:0, offroad:false, distTrack:0, nearI:0 };
let nitroMeter=100, nitroOn=false, wheelieAmt=0, leanSm=0;
let trauma=0;
const CAM_MODES=['Chase','Close','Helmet'];
let camMode=0;
let camYaw=0, camPosSmooth=null;
let cdT=0, lastCdShown=-1;
let raceT=0, lapStartT=0, lapNum=1, nextCp=1, lapTimes=[];
let runT=0, topSpeedRun=0;
const TOTAL_CPS=12, TOTAL_LAPS=3;
let frameErrShown=false;
const clock=new THREE.Clock();

const _v1=new THREE.Vector3(), _v2=new THREE.Vector3(), _v3=new THREE.Vector3(), _q1=new THREE.Quaternion();
function fwdOf(h,out){ return out.set(Math.sin(h),0,Math.cos(h)); }
function placeAtStart(){
  const u=(1-14/curveLen)%1;
  curve.getPointAt(u,_v1); curve.getTangentAt(u,_v2);
  player.pos.copy(_v1);
  player.pos.y=playerGroundY(player.pos.x,player.pos.z);
  player.heading=Math.atan2(_v2.x,_v2.z);
  player.vel.set(0,0,0); player.speed=0; player.vfwd=0; player.vlat=0;
  camYaw=player.heading;
  vehicleGroup.position.copy(player.pos);
  vehicleGroup.rotation.y=player.heading;
  camPosSmooth=null;
}
function resetToRoad(){
  const n=nearestTrack(player.pos.x,player.pos.z);
  const p=samplePts[n.i], pn=samplePts[(n.i+1)%NS], pp=samplePts[(n.i-1+NS)%NS];
  let tx=pn.x-pp.x,tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl;tz/=tl;
  const dirSign = (player.vel.x*tx+player.vel.z*tz)<0?-1:1;
  player.pos.set(p.x,p.y,p.z);
  player.pos.y=playerGroundY(player.pos.x,player.pos.z);
  player.heading=Math.atan2(tx*dirSign,tz*dirSign);
  player.vel.set(0,0,0);
  camYaw=player.heading; camPosSmooth=null;
  showToast('↺ Back on track');
  AU.beep(660,0.12,0.12);
}

/* checkpoint beacon */
const beacon=new THREE.Group();
{
  const pillar=new THREE.Mesh(new THREE.CylinderGeometry(1.6,1.6,60,20,1,true),
    new THREE.MeshBasicMaterial({color:0x35d0ff,transparent:true,opacity:0.16,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
  pillar.position.y=30; beacon.add(pillar);
  const ring=new THREE.Mesh(new THREE.TorusGeometry(5.2,0.28,10,40),
    new THREE.MeshBasicMaterial({color:0x35d0ff,transparent:true,opacity:0.85}));
  ring.rotation.x=Math.PI/2; ring.position.y=0.5; beacon.add(ring);
  beacon.userData.ring=ring;
  beacon.visible=false; scene.add(beacon);
}
function checkpointPos(idx,out){
  const u=((idx%TOTAL_CPS)+TOTAL_CPS)%TOTAL_CPS/TOTAL_CPS;
  return curve.getPointAt(u,out);
}

/* ================= physics ================= */
function updatePlayer(dt){
  const cfg=BIKES[selectedBike];
  pollInput();
  const locked = state!=='playing';
  const thr = locked?0:input.throttle;
  const brk = locked?0:input.brake;
  const steerIn = locked?0:input.steer;
  player.steerSm = lerp(player.steerSm, steerIn, 1-Math.exp(-dt*7));

  const n=nearestTrack(player.pos.x,player.pos.z);
  player.nearI=n.i; player.distTrack=n.d;
  player.offroad = n.d>8.3;

  fwdOf(player.heading,_v1);            // forward
  _v2.set(_v1.z,0,-_v1.x);              // left? right = (cos,0,-sin) -> use below
  const rightX=Math.cos(player.heading), rightZ=-Math.sin(player.heading);
  let vfwd=player.vel.x*_v1.x+player.vel.z*_v1.z;
  let vlat=player.vel.x*rightX+player.vel.z*rightZ;

  nitroOn = !locked && input.nitro && nitroMeter>1 && (thr>0||vfwd>1);
  if(nitroOn) nitroMeter=Math.max(0,nitroMeter-34*dt);
  else nitroMeter=Math.min(100,nitroMeter+3.2*dt);
  const topEff=cfg.top*(nitroOn?1.22:1)*(player.offroad?0.55:1);

  // engine / brake forces (along forward)
  let force=0;
  if(thr>0) force += cfg.accel*(nitroOn?1.85:1)*clamp(1-Math.max(vfwd,0)/topEff,0,1);
  if(brk>0){
    if(vfwd>0.6) force -= cfg.brake;
    else force -= 11*clamp(1-Math.abs(vfwd)/10,0,1);   // reverse
  }
  player.vel.addScaledVector(_v1, force*dt);
  // drag + rolling + offroad drag
  const dragK=0.32+Math.abs(vfwd)*0.0016+(player.offroad?1.5:0);
  const dragF=Math.exp(-dragK*dt);
  player.vel.multiplyScalar(dragF);
  // recompute lat after forces
  vfwd=player.vel.x*_v1.x+player.vel.z*_v1.z;
  vlat=player.vel.x*rightX+player.vel.z*rightZ;
  // lateral grip kill (drift when handbrake)
  const gripK=(input.handbrake&&!locked?2.1:9.0)*cfg.grip;
  const latKill=1-Math.exp(-gripK*dt*(player.offroad?0.45:1));
  player.vel.x-=rightX*vlat*latKill;
  player.vel.z-=rightZ*vlat*latKill;
  vfwd=player.vel.x*_v1.x+player.vel.z*_v1.z;
  vlat=player.vel.x*rightX+player.vel.z*rightZ;

  // steering
  const spd=Math.abs(vfwd);
  const auth=clamp(spd/13,0,1);
  const wrestle=1-Math.abs(vfwd)/(cfg.top*2.6);
  const turn = player.steerSm * cfg.grip * 2.25 * auth * clamp(wrestle,0.55,1) * (vfwd<0?-1:1);
  player.heading += turn*dt;
  player.speed=player.vel.length();
  player.vfwd=vfwd; player.vlat=vlat;

  player.pos.addScaledVector(player.vel,dt);
  // barriers
  const n2=nearestTrack(player.pos.x,player.pos.z);
  if(n2.d<16 && n2.d>8.55){
    const p=samplePts[n2.i], pn=samplePts[(n2.i+1)%NS], pp=samplePts[(n2.i-1+NS)%NS];
    let tx=pn.x-pp.x,tz=pn.z-pp.z; const tl=Math.hypot(tx,tz)||1; tx/=tl;tz/=tl;
    const px=-tz,pz=tx;
    const lat=(player.pos.x-p.x)*px+(player.pos.z-p.z)*pz;
    if(Math.abs(lat)>8.55){
      const s=Math.sign(lat);
      player.pos.x-=px*(Math.abs(lat)-8.55)*s;
      player.pos.z-=pz*(Math.abs(lat)-8.55)*s;
      const vOut=player.vel.x*px*s+player.vel.z*pz*s;
      if(vOut>2){
        player.vel.x-=px*vOut*1.25; player.vel.z-=pz*vOut*1.25;
        player.vel.multiplyScalar(0.55);
        if(vOut>7){ trauma=Math.min(1,trauma+vOut*0.05); sparks.burst(_v3.set(player.pos.x,player.pos.y+0.7,player.pos.z),16); AU.crash(); showToast('💥 Barrier hit!'); }
      }
    }
  }
  // prop colliders
  for(const c of colliders){
    const dx=player.pos.x-c.x, dz=player.pos.z-c.z;
    const rr=c.r+0.55;
    if(dx*dx+dz*dz<rr*rr){
      const d=Math.sqrt(dx*dx+dz*dz)||0.01;
      const push=(rr-d);
      player.pos.x+=dx/d*push; player.pos.z+=dz/d*push;
      const vn=(player.vel.x*dx+player.vel.z*dz)/d;
      if(vn<0){
        player.vel.x-=1.7*vn*dx/d; player.vel.z-=1.7*vn*dz/d;
        player.vel.multiplyScalar(0.5);
        if(-vn>6){ trauma=Math.min(1,trauma+(-vn)*0.06); sparks.burst(_v3.set(player.pos.x,player.pos.y+0.8,player.pos.z),18); AU.crash(); showToast('💥 Crash!'); }
      }
    }
  }
  // traffic collisions
  for(const a of trafficAgents){
    const dx=player.pos.x-a.group.position.x, dz=player.pos.z-a.group.position.z;
    const rr=2.6;
    if(dx*dx+dz*dz<rr*rr){
      const d=Math.sqrt(dx*dx+dz*dz)||0.01;
      player.pos.x+=dx/d*(rr-d); player.pos.z+=dz/d*(rr-d);
      player.vel.multiplyScalar(0.35);
      trauma=1;
      sparks.burst(_v3.set(player.pos.x,player.pos.y+0.8,player.pos.z),22);
      AU.crash(); showToast('💥 Traffic hit!');
    }
  }
  // world bound
  const rr2=Math.hypot(player.pos.x,player.pos.z);
  if(rr2>1250){ player.pos.x*=1250/rr2; player.pos.z*=1250/rr2; }

  // ground + slope pitch
  const gy=playerGroundY(player.pos.x,player.pos.z);
  fwdOf(player.heading,_v1);
  const hF=playerGroundY(player.pos.x+_v1.x*1.05,player.pos.z+_v1.z*1.05);
  const hB=playerGroundY(player.pos.x-_v1.x*1.05,player.pos.z-_v1.z*1.05);
  const slopePitch=Math.atan2(hB-hF,2.1);
  player.pos.y=gy;

  // wheelie
  const wantWheelie = !locked && input.wheelie && vfwd>7 && vfwd<48 && thr>0;
  wheelieAmt=lerp(wheelieAmt, wantWheelie?1:0, 1-Math.exp(-dt*5));

  // vehicle transform
  vehicleGroup.position.copy(player.pos);
  vehicleGroup.rotation.y=player.heading;
  const speedNorm=clamp(Math.abs(vfwd)/cfg.top,0,1);
  const leanTarget=-player.steerSm*clamp(Math.abs(vfwd)/46,0,1)*0.62 - (input.handbrake?player.steerSm*0.12:0);
  leanSm=lerp(leanSm,leanTarget,1-Math.exp(-dt*7));
  const rumble=(player.offroad?Math.sin(time*43)*0.028:0)*clamp(player.speed/20,0,1);
  leanGroup.rotation.z=leanSm;
  leanGroup.rotation.x=slopePitch - wheelieAmt*0.34 + (thr>0&&spd<30?0.02:0);
  leanGroup.position.y=Math.sin(time*27)*0.006*speedNorm + rumble;

  // rider pose
  if(riderState) poseRider(riderState, player.steerSm, speedNorm, nitroOn);

  // nitro flame
  if(flameMesh){
    flameMesh.visible=nitroOn;
    if(nitroOn){
      const f=0.85+Math.random()*0.5;
      flameMesh.scale.set(f,f,1.1+Math.random()*0.7);
    }
  }
  // particles emission
  const exhWorld=vehicleGroup.localToWorld(_v3.set(cfg.exhaust[0],cfg.exhaust[1],cfg.exhaust[2]-0.85));
  if(thr>0 && Math.random()<0.55){
    smoke.spawn(exhWorld, rand(-0.4,0.4)-_v1.x*1.5, rand(0.3,0.9), rand(-0.4,0.4)-_v1.z*1.5, rand(0.35,0.7), 0.62,0.62,0.64);
  }
  const rearWheel=vehicleGroup.localToWorld(_v3.set(0,0.25,-0.7));
  const slipping=Math.abs(vlat)>5||(input.handbrake&&player.speed>12);
  if(slipping && Math.random()<0.8){
    smoke.spawn(rearWheel, rand(-0.8,0.8), rand(0.4,1.2), rand(-0.8,0.8), rand(0.5,1.0), 0.78,0.78,0.8);
  }
  if(player.offroad && player.speed>9 && Math.random()<0.7){
    smoke.spawn(rearWheel, rand(-1,1), rand(0.5,1.4), rand(-1,1), rand(0.4,0.8), 0.78,0.68,0.5);
  }
  topSpeedRun=Math.max(topSpeedRun, Math.abs(vfwd)*3.6);
  return {speedNorm, vfwd, vlat, slipping, thr};
}

/* ================= camera ================= */
const _camPos=new THREE.Vector3(), _camTgt=new THREE.Vector3();
function updateCamera(dt, phys){
  const cfg=BIKES[selectedBike];
  trauma=Math.max(0,trauma-dt*1.8);
  const sh=trauma*trauma;
  if(state==='menu' || state==='finished'){
    const a=time*0.24;
    _camPos.set(player.pos.x+Math.sin(a)*6.4, player.pos.y+2.1+Math.sin(time*0.3)*0.3, player.pos.z+Math.cos(a)*6.4);
    camera.position.lerp(_camPos,1-Math.exp(-dt*3));
    _camTgt.set(player.pos.x,player.pos.y+0.85,player.pos.z);
    camera.lookAt(_camTgt);
    camera.fov=lerp(camera.fov,55,1-Math.exp(-dt*3)); camera.updateProjectionMatrix();
    return;
  }
  // smooth heading for camYaw (angle lerp shortest)
  let dh=player.heading-camYaw;
  while(dh>Math.PI)dh-=Math.PI*2; while(dh<-Math.PI)dh+=Math.PI*2;
  camYaw+=dh*(1-Math.exp(-dt*(camMode===2?30:4.2)));
  fwdOf(camYaw,_v1);
  const spdN=phys?phys.speedNorm:0;
  if(camMode===2 && riderState && riderState.helmet){
    riderState.helmet.getWorldPosition(_camPos);
    _camPos.addScaledVector(_v1,0.32); _camPos.y+=0.06;
    _camPos.x+=rand(-1,1)*sh*0.06; _camPos.y+=rand(-1,1)*sh*0.06;
    camera.position.copy(_camPos);
    fwdOf(player.heading,_v2);
    _camTgt.copy(_camPos).addScaledVector(_v2,16); _camTgt.y-=1.7;
    camera.lookAt(_camTgt);
  } else {
    const dist=camMode===1?4.6:8.2+spdN*1.6;
    const hgt=camMode===1?1.65:2.9;
    _camPos.copy(player.pos).addScaledVector(_v1,-dist); _camPos.y+=hgt;
    const gy=playerGroundY(_camPos.x,_camPos.z)+0.7;
    if(_camPos.y<gy)_camPos.y=gy;
    if(!camPosSmooth) camPosSmooth=_camPos.clone();
    camPosSmooth.lerp(_camPos,1-Math.exp(-dt*(camMode===1?9:6)));
    camera.position.copy(camPosSmooth);
    camera.position.x+=rand(-1,1)*sh*0.14; camera.position.y+=rand(-1,1)*sh*0.14;
    _camTgt.copy(player.pos).addScaledVector(_v1,7); _camTgt.y+=1.15;
    camera.lookAt(_camTgt);
  }
  const targetFov=62+spdN*9+(nitroOn?11:0);
  camera.fov=lerp(camera.fov,targetFov,1-Math.exp(-dt*5));
  camera.updateProjectionMatrix();
}
function cycleCamera(){
  camMode=(camMode+1)%3;
  if(camMode===2) showToast('📷 Helmet cam');
  else showToast('📷 '+CAM_MODES[camMode]+' cam');
  camPosSmooth=null;
}

/* ================= audio update ================= */
function gearOf(vfwd,cfg){
  if(state==='countdown') return 'N';
  if(vfwd<-0.6) return 'R';
  const g=clamp(1+Math.floor(Math.abs(vfwd)/(cfg.top/6)),1,6);
  return ''+g;
}
function updateAudio(phys){
  if(!AU.ctx) return;
  const cfg=BIKES[selectedBike];
  const top=cfg.top;
  const v=Math.abs(player.vfwd);
  const gearFrac=(v%(top/6))/(top/6);
  let rpm=0.16+gearFrac*0.72;
  if(state==='countdown') rpm=0.4+(input.throttle?0.35:0);
  else if(input.throttle) rpm=Math.min(1,rpm+0.12);
  if(state==='menu') rpm=0.18;
  AU.engine(rpm, input.throttle, state!=='menu');
  AU.wind(clamp(v/85,0,1));
  AU.skid(player.offroad?0:clamp((Math.abs(player.vlat)-4)/8,0,1)*(phys&&phys.slipping?1:0.4));
  AU.nitro(nitroOn);
}

/* ================= race logic ================= */
function startRace(runMode){
  mode=runMode;
  AU.init();
  buildVehicle(selectedBike);
  placeAtStart();
  nitroMeter=100; nitroOn=false; wheelieAmt=0; leanSm=0; trauma=0;
  raceT=0; lapStartT=0; lapNum=1; nextCp=1; lapTimes=[]; runT=0; topSpeedRun=0;
  el.menu.classList.add('hidden'); el.pausePanel.classList.add('hidden'); el.endPanel.classList.add('hidden');
  el.topLeft.style.display=''; el.topRight.style.display=''; el.speedoWrap.style.display=''; el.mapWrap.style.display='';
  el.modeLab.textContent = mode==='race'?'🏁 TIME TRIAL':'🛣️ FREE RIDE';
  el.lapVal.innerHTML = mode==='race'?'LAP <b>1/3</b>':'';
  el.cpVal.innerHTML = mode==='race'?'CHECKPOINT <b>0/12</b>':'';
  el.lastLapVal.innerHTML='';
  beacon.visible = mode==='race';
  if(mode==='race'){ checkpointPos(nextCp,_v3); beacon.position.set(_v3.x,_v3.y+0.2,_v3.z); }
  state='countdown'; cdT=3.4; lastCdShown=-1;
  setGantryLights('red');
  camPosSmooth=null;
}
function finishRace(){
  state='finished';
  setGantryLights('off');
  beacon.visible=false;
  const total=raceT;
  const bestLap=Math.min(...lapTimes);
  el.endTime.textContent=fmtTime(total);
  el.endBestLap.textContent=fmtTime(bestLap);
  el.endTop.textContent=Math.round(topSpeedRun)+' km/h';
  const key='apex.best.'+BIKES[selectedBike].id;
  const prev=parseFloat(store.get(key)||'NaN');
  let msg='';
  if(!isFinite(prev)||total<prev){ store.set(key,total); msg='★ NEW BEST TIME! ★'; }
  else msg='Best: '+fmtTime(prev);
  el.endBest.textContent=msg;
  el.endPanel.classList.remove('hidden');
  AU.beep(880,0.16,0.16); setTimeout(()=>AU.beep(1174,0.22,0.16),160);
}
function toMenu(){
  state='menu';
  setGantryLights('off');
  beacon.visible=false;
  el.endPanel.classList.add('hidden'); el.pausePanel.classList.add('hidden');
  el.topLeft.style.display='none'; el.topRight.style.display='none'; el.speedoWrap.style.display='none'; el.mapWrap.style.display='none';
  el.menu.classList.remove('hidden');
  buildVehicle(selectedBike);
  placeAtStart();
  updateBestLine();
}
function pauseGame(){
  if(state!=='playing'&&state!=='countdown') return;
  state='paused';
  el.pausePanel.classList.remove('hidden');
  AU.engine(0.15,0,false); AU.wind(0); AU.skid(0); AU.nitro(false);
}
function resumeGame(){
  if(state!=='paused') return;
  state=prevStateBeforePause||'playing';
  el.pausePanel.classList.add('hidden');
}
let prevStateBeforePause=null;
// pause needs to remember countdown vs playing: patch pauseGame via wrapper below
const _pauseGame=pauseGame;
pauseGame=function(){ prevStateBeforePause=state==='countdown'?'countdown':'playing'; _pauseGame(); };

function updateRace(dt){
  if(state==='countdown'){
    cdT-=dt;
    const shown=Math.ceil(cdT);
    if(shown!==lastCdShown && shown>=1 && shown<=3){
      lastCdShown=shown;
      el.countTxt.textContent=shown;
      el.countTxt.style.opacity=1;
      AU.beep(440,0.16,0.18);
      setGantryLights('red');
    }
    if(cdT<=0){
      state='playing';
      el.countTxt.textContent='GO!';
      AU.beep(990,0.3,0.2);
      setGantryLights('green');
      setTimeout(()=>{ el.countTxt.style.opacity=0; setGantryLights('off'); },900);
      showToast(mode==='race'?'🏁 Lap 1 — GO!':'🛣️ Free ride — GO!');
    }
    return;
  }
  if(state!=='playing') return;
  raceT+=dt; runT+=dt;
  if(mode!=='race') return;
  const cp=checkpointPos(nextCp,_v3);
  const dx=player.pos.x-cp.x, dz=player.pos.z-cp.z;
  if(dx*dx+dz*dz<100){
    AU.beep(1174,0.12,0.15);
    nitroMeter=Math.min(100,nitroMeter+25);
    nextCp++;
    if(nextCp>TOTAL_CPS){
      const lapT=raceT-lapStartT;
      lapTimes.push(lapT);
      el.lastLapVal.innerHTML='LAST LAP <b>'+fmtTime(lapT)+'</b>';
      lapStartT=raceT;
      lapNum++;
      nextCp=1;
      if(lapNum>TOTAL_LAPS){ el.cpVal.innerHTML='CHECKPOINT <b>FINISH!</b>'; finishRace(); return; }
      showToast('🏁 LAP '+(lapNum)+' — last '+fmtTime(lapT));
      AU.beep(880,0.18,0.16);
    } else {
      showToast('✔ CHECKPOINT '+nextCp+'/'+TOTAL_CPS);
    }
    el.lapVal.innerHTML='LAP <b>'+Math.min(lapNum,TOTAL_LAPS)+'/'+TOTAL_LAPS+'</b>';
    el.cpVal.innerHTML='CHECKPOINT <b>'+Math.min(nextCp-1,TOTAL_CPS)+'/'+TOTAL_CPS+'</b>';
  }
  checkpointPos(nextCp,_v3);
  beacon.position.set(_v3.x,_v3.y+0.2,_v3.z);
  beacon.userData.ring.scale.setScalar(1+Math.sin(time*4)*0.08);
}

/* ================= HUD ================= */
const sctx=el.speedo.getContext('2d');
function drawSpeedo(phys){
  const g=sctx; const W=210,H=170;
  g.clearRect(0,0,W,H);
  const cx=105, cy=86, R=66;
  const a0=Math.PI*0.78, sweep=Math.PI*1.44;
  const kmh=Math.abs(player.vfwd)*3.6;
  // face
  g.beginPath(); g.arc(cx,cy,R+8,0,Math.PI*2);
  g.fillStyle='rgba(8,12,18,0.82)'; g.fill();
  g.strokeStyle='rgba(255,255,255,0.25)'; g.lineWidth=2; g.stroke();
  // rpm arc
  const cfg=BIKES[selectedBike]; const top=cfg.top;
  const gearFrac=(Math.abs(player.vfwd)%(top/6))/(top/6);
  let rpm=state==='countdown'?0.45:0.16+gearFrac*0.72+(input.throttle?0.1:0);
  rpm=clamp(rpm,0,1);
  g.beginPath(); g.arc(cx,cy,R+3,a0,a0+sweep*rpm);
  const grad=g.createLinearGradient(30,160,180,20);
  grad.addColorStop(0,'#2fd4ff'); grad.addColorStop(0.7,'#ffb35c'); grad.addColorStop(1,'#ff3b30');
  g.strokeStyle=grad; g.lineWidth=5; g.stroke();
  // ticks
  g.fillStyle='#c8d6e4'; g.font='700 10px Arial'; g.textAlign='center'; g.textBaseline='middle';
  for(let v=0;v<=320;v+=20){
    const a=a0+sweep*(v/320);
    const x1=cx+Math.cos(a)*(R-6), y1=cy+Math.sin(a)*(R-6);
    const x2=cx+Math.cos(a)*(R-(v%60===0?15:10)), y2=cy+Math.sin(a)*(R-(v%60===0?15:10));
    g.strokeStyle=v>=280?'#ff6b5e':'#c8d6e4'; g.lineWidth=v%60===0?2.4:1.3;
    g.beginPath(); g.moveTo(x1,y1); g.lineTo(x2,y2); g.stroke();
    if(v%40===0) g.fillText(''+v,cx+Math.cos(a)*(R-24),cy+Math.sin(a)*(R-24));
  }
  // needle
  const na=a0+sweep*clamp(kmh/320,0,1);
  g.strokeStyle=nitroOn?'#7fd4ff':'#ff8c1a'; g.lineWidth=3.4;
  g.beginPath(); g.moveTo(cx,cy); g.lineTo(cx+Math.cos(na)*(R-12),cy+Math.sin(na)*(R-12)); g.stroke();
  g.beginPath(); g.arc(cx,cy,6,0,Math.PI*2); g.fillStyle='#ff8c1a'; g.fill();
  // digital
  g.fillStyle='#fff'; g.font='900 34px Arial';
  g.fillText(Math.round(kmh),cx,cy+30);
  g.font='700 10px Arial'; g.fillStyle='#9fb2c8';
  g.fillText('km/h',cx,cy+47);
  // gear
  const gear=gearOf(player.vfwd,cfg);
  g.fillStyle=nitroOn?'#7fd4ff':'#ffb35c'; g.font='900 26px Arial';
  g.fillText(gear,cx+52,cy+38);
  g.font='700 9px Arial'; g.fillStyle='#9fb2c8';
  g.fillText('GEAR',cx+52,cy+55);
}
let mapBounds=null;
{
  let mnx=1e9,mxx=-1e9,mnz=1e9,mxz=-1e9;
  SX.forEach((x,i)=>{ mnx=Math.min(mnx,x);mxx=Math.max(mxx,x);mnz=Math.min(mnz,SZ[i]);mxz=Math.max(mxz,SZ[i]); });
  const pad=60;
  mapBounds={mnx:mnx-pad,mxx:mxx+pad,mnz:mnz-pad,mxz:mxz+pad};
}
function drawMinimap(){
  const cv=el.minimap, g=cv.getContext('2d'), W=cv.width,H=cv.height;
  g.clearRect(0,0,W,H);
  const sx=x=>(x-mapBounds.mnx)/(mapBounds.mxx-mapBounds.mnx)*W;
  const sy=z=>(z-mapBounds.mnz)/(mapBounds.mxz-mapBounds.mnz)*H;
  g.beginPath();
  for(let i=0;i<=NS;i++){ const j=i%NS; const X=sx(SX[j]),Y=sy(SZ[j]); if(i===0)g.moveTo(X,Y); else g.lineTo(X,Y); }
  g.strokeStyle='rgba(255,255,255,0.28)'; g.lineWidth=6; g.stroke();
  g.strokeStyle='rgba(255,179,92,0.9)'; g.lineWidth=2.4; g.stroke();
  // traffic dots
  g.fillStyle='rgba(255,255,255,0.75)';
  for(const a of trafficAgents){ g.beginPath(); g.arc(sx(a.group.position.x),sy(a.group.position.z),2.2,0,7); g.fill(); }
  // checkpoint
  if(mode==='race'&&(state==='playing'||state==='countdown')){
    checkpointPos(nextCp,_v3);
    g.fillStyle='#35d0ff';
    g.beginPath(); g.arc(sx(_v3.x),sy(_v3.z),3.4+Math.sin(time*5)*1.1,0,7); g.fill();
  }
  // player arrow
  const px=sx(player.pos.x), py=sy(player.pos.z);
  g.save(); g.translate(px,py);
  g.rotate(Math.atan2(Math.cos(player.heading),Math.sin(player.heading)));
  g.beginPath(); g.moveTo(7,0); g.lineTo(-5,-4.5); g.lineTo(-5,4.5); g.closePath();
  g.fillStyle='#ff8c1a'; g.fill();
  g.strokeStyle='#fff'; g.lineWidth=1.2; g.stroke();
  g.restore();
}
function updateHUDTimers(){
  if(state==='playing'||state==='countdown'){
    el.timerVal.textContent = mode==='race'?fmtTime(raceT):fmtTime(runT);
  }
  el.nitroBar.style.width=nitroMeter.toFixed(0)+'%';
  el.nitroBar.classList.toggle('low',nitroMeter<25);
}

/* ================= menu wiring ================= */
function updateBestLine(){
  const key='apex.best.'+BIKES[selectedBike].id;
  const v=store.get(key);
  el.bestVal.textContent = v?('BEST TIME ('+BIKES[selectedBike].name+'): '+fmtTime(parseFloat(v))):'BEST TIME: —  (set one!)';
}
document.querySelectorAll('.bikeCard').forEach(card=>{
  card.addEventListener('click',()=>{
    document.querySelectorAll('.bikeCard').forEach(c=>c.classList.remove('sel'));
    card.classList.add('sel');
    selectedBike=parseInt(card.dataset.bike,10);
    buildVehicle(selectedBike);
    updateBestLine();
    const cfg=BIKES[selectedBike];
    const dis = cfg.rider!=='coolman';
    $('helmetSw').style.opacity=dis?0.35:1;
    $('helmetSw').style.pointerEvents=dis?'none':'auto';
    $('visorSw').style.opacity=dis?0.35:1;
    $('visorSw').style.pointerEvents=dis?'none':'auto';
    AU.beep(700,0.08,0.1);
  });
});
document.querySelectorAll('#helmetSw .sw').forEach(sw=>{
  sw.addEventListener('click',()=>{
    document.querySelectorAll('#helmetSw .sw').forEach(s=>s.classList.remove('sel'));
    sw.classList.add('sel');
    helmetChoice.color=parseInt(sw.dataset.c);
    applyHelmetChoice();
  });
});
document.querySelectorAll('#visorSw .visorBtn').forEach(b=>{
  b.addEventListener('click',()=>{
    document.querySelectorAll('#visorSw .visorBtn').forEach(x=>x.classList.remove('sel'));
    b.classList.add('sel');
    helmetChoice.visor=b.dataset.v;
    applyHelmetChoice();
  });
});
$('startRaceBtn').addEventListener('click',()=>startRace('race'));
$('startFreeBtn').addEventListener('click',()=>startRace('free'));
$('resumeBtn').addEventListener('click',resumeGame);
$('restartBtn').addEventListener('click',()=>startRace(mode));
$('quitBtn').addEventListener('click',toMenu);
$('menuBtn2').addEventListener('click',toMenu);
$('againBtn').addEventListener('click',()=>startRace('race'));
$('pauseBtn').addEventListener('click',()=>{ if(state==='playing'||state==='countdown') pauseGame(); });
$('camBtn').addEventListener('click',cycleCamera);
function toggleMuteBtn(){ const m=AU.toggleMute(); $('muteBtn').textContent=m?'🔇':'🔊'; }
$('muteBtn').addEventListener('click',toggleMuteBtn);

/* ================= load models ================= */
function maybeRebuildVehicle(){
  const cfg=BIKES[selectedBike];
  const wantBikeReal=!!templates[cfg.model];
  const wantRiderReal=cfg.rider==='coolman'&&!!templates.coolman;
  if(wantBikeReal&&!bikeRealNow || wantRiderReal&&!riderRealNow) buildVehicle(selectedBike);
}
['ducati','combo','conceptbike','coolman'].forEach(name=>{
  loadGLB(name).then(g=>{
    templates[name]=g;
    if(name==='coolman') maybeRebuildVehicle();
    else maybeRebuildVehicle();
  }).catch(()=>{ templateFailed[name]=true; }).finally(()=>onModelSettled());
});
['merc','classiccar','tuktuk'].forEach(name=>{
  loadGLB(name).then(g=>{
    templates[name]=g;
    swapTrafficReal(name);
  }).catch(()=>{ templateFailed[name]=true; }).finally(()=>onModelSettled());
});

/* ================= main loop ================= */
placeAtStart();
buildVehicle(0);
updateBestLine();
let mapT=0;
function animate(){
  requestAnimationFrame(animate);
  try{ animateFrame(); }catch(err){ if(!frameErrShown){ frameErrShown=true; try{ showToast('⚠ ERROR: '+err.message); }catch(e2){} console.error(err); } }
}
function animateFrame(){
  const dt=Math.min(clock.getDelta(),0.05);
  time+=dt;
  let phys=null;
  if(state==='playing'||state==='countdown'||state==='finished'){
    if(state==='finished'){
      // coast to stop
      player.vel.multiplyScalar(Math.exp(-1.4*dt));
      player.pos.addScaledVector(player.vel,dt);
      player.pos.y=playerGroundY(player.pos.x,player.pos.z);
      vehicleGroup.position.copy(player.pos);
      vehicleGroup.rotation.y=player.heading;
      phys={speedNorm:0,thr:0};
    } else {
      phys=updatePlayer(dt);
    }
    updateRace(dt);
  } else if(state==='menu'){
    // idle rider sway in menu
    if(riderState) poseRider(riderState,0,0,false);
    vehicleGroup.position.copy(player.pos);
    vehicleGroup.rotation.y=player.heading;
  }
  if(state!=='paused'){
    updateTraffic(dt);
    clouds.forEach(c=>{ c.position.x+=dt*2.2; if(c.position.x>1600)c.position.x=-1600; });
    smoke.update(dt); sparks.update(dt);
  }
  // sun shadow follows player
  sun.position.copy(player.pos).addScaledVector(sunDir,150);
  sun.target.position.copy(player.pos);
  sun.target.updateMatrixWorld();
  updateCamera(dt,phys);
  if(state==='playing'||state==='countdown'){
    updateAudio(phys||{});
    drawSpeedo(phys);
    updateHUDTimers();
    mapT+=dt;
    if(mapT>0.12){ mapT=0; drawMinimap(); }
  } else if(state==='menu'){
    if(AU.ctx) AU.engine(0.16,0,false);
  }
  renderer.render(scene,camera);
}
animate();

addEventListener('resize',()=>{
  camera.aspect=innerWidth/innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth,innerHeight);
});
