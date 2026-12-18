import * as THREE from 'three';
import { planeGeometry } from '../scene/models/planes';
import { sound } from '../audio/soundManager';
import type { Player } from './player';

const ease = THREE.MathUtils.smootherstep;
const height = 310;
const pieces = 210;
const tau = Math.PI * 2;

// A pocket of sky high above the office. Both shots use the real plane and
// the same renderer, without a video download, extra lights or post passes.
export class Flyby {
  readonly root = new THREE.Group();
  private foil = new THREE.Color();
  private night = { value: 0 };
  private focus = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private tmp = new THREE.Object3D();
  private paper: THREE.InstancedMesh;
  private streaks = new THREE.BufferGeometry();
  private strips = new THREE.BufferAttribute(new Float32Array(6 * 49 * 6), 3);
  private savedGlow = new THREE.Color();
  private repaired = false;

  private escorts = new THREE.Group();

  constructor() {
    const ivory = new THREE.MeshStandardMaterial({color:0xffedca,side:THREE.DoubleSide,roughness:.86,vertexColors:true});
    for(let i=0;i<4;i++) this.escorts.add(new THREE.Mesh(planeGeometry('dart'),ivory));
    this.root.add(this.escorts);
    this.root.position.y = height;
    this.root.visible = false;
    let seed = 248;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const noise = new THREE.DataTexture(Uint8Array.from({ length: 256 ** 2 }, () => random() * 255), 256, 256, THREE.RedFormat);
    noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
    noise.minFilter = noise.magFilter = THREE.LinearFilter;
    noise.needsUpdate = true;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(160, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { grain: { value: noise }, night: this.night },
      vertexShader: `varying vec3 v;
        void main(){ vec4 wp=modelMatrix*vec4(position,1.); v=wp.xyz-cameraPosition;
          gl_Position=projectionMatrix*viewMatrix*wp; }`,
      fragmentShader: `varying vec3 v;
        uniform sampler2D grain; uniform float night;
        float n(vec2 p){return texture2D(grain,p/256.).r;}
        void main(){
          vec3 d=normalize(v);
          vec3 sun=normalize(vec3(-.56,.075,-.835));
          float dist=length(d-sun);
          float y=max(0.,d.y);
          vec3 horizon=mix(vec3(1.,.68,.37),vec3(.94,.35,.2),night);
          vec3 zenith=mix(vec3(.075,.24,.38),vec3(.026,.043,.14),night);
          vec3 sky=mix(horizon, zenith,smoothstep(-.09,.52,y));
          vec2 p=vec2(atan(d.x,-d.z)*6.,y*37.);
          float layer=n(p)*.51+n(p*2.07)*.26+n(p*4.13)*.15+n(p*8.2)*.08;
          float clouds=smoothstep(.49,.68,layer)*smoothstep(0.,.12,y);
          vec3 lit=mix(vec3(.98,.54,.30),zenith,smoothstep(.04,.62,y));
          sky=mix(sky,lit+vec3(.42,.23,.1)*(1.-smoothstep(.52,.62,layer)),clouds*.93);
          sky+=vec3(1.,.74,.32)*(.62*exp(-4.5*dist)+.55*exp(-11.*dist));
          sky+=vec3(.9,.93,1.)*(1.-smoothstep(.067,.069,dist));
          sky+=vec3(1.,.68,.25)*.48*exp(-100.*abs(d.y-sun.y))*exp(-2.*dist);
          sky+=step(.997,n(floor(gl_FragCoord.xy)))*smoothstep(.12,.45,y)*.7;
          sky-=(.5-n(gl_FragCoord.xy))*.037;
          gl_FragColor=vec4(sky,1.);
        }`,
    }));
    sky.renderOrder = -2;
    this.root.add(sky);

    // Parallax rows of paper towers with warm little office windows.
    const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.ShaderMaterial({
      uniforms: { night: this.night },
      vertexShader: `varying vec3 place; varying vec3 face; varying float haze;
        void main(){
          vec4 p=instanceMatrix*vec4(position,1.); place=p.xyz; face=normal;
          haze=smoothstep(5.,95.,length(p.xz));
          gl_Position=projectionMatrix*modelViewMatrix*p;
        }`,
      fragmentShader: `varying vec3 place; varying vec3 face; varying float haze; uniform float night;
        void main(){
          vec2 cell=vec2(place.x+place.z,place.y)*vec2(1.5,1.8);
          vec2 f=fract(cell);
          float light=fract(sin(dot(floor(cell),vec2(65.3,23.7)))*513.3);
          float pane=step(.32,f.x)*step(.42,f.y)*step(.63,light)*(1.-abs(face.y));
          vec3 c=mix(vec3(.04,.09,.17),vec3(.29,.23,.3),face.x*.27+face.y*.42+.46);
          c+=vec3(.55,.32,.14)*pane*light;
          c=mix(c,mix(vec3(.99,.59,.34),vec3(.68,.23,.21),night),.86*haze);
          gl_FragColor=vec4(c,1.);
        }`,
    }), 560);
    for (let i=0;i<280;i++) {
      const a = i*2.39996, r = 16 + 83*random(), w = 2 + random()*6;
      const top = -5 - random()*14 + (r>36 ? random()*r*.105 : 0);
      const x = Math.cos(a)*r, z = Math.sin(a)*r;
      this.tmp.position.set(x,top-26,z);
      this.tmp.scale.set(w,52,w*.82);
      this.tmp.updateMatrix();
      towers.setMatrixAt(i*2,this.tmp.matrix);
      this.tmp.position.y = top + .34;
      this.tmp.scale.set(w*.48,.68,w*.5);
      this.tmp.updateMatrix();
      towers.setMatrixAt(i*2+1,this.tmp.matrix);
    }
    this.root.add(towers);

    this.paper = new THREE.InstancedMesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide, fog: false, toneMapped: false,
    }), pieces);
    this.paper.frustumCulled = false;
    this.paper.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.paper);

    const indices: number[] = [], colors: number[] = [];
    for (let k=0;k<6;k++) {
      for (let j=0;j<=48;j++) {
        const id = 2*(49*k+j);
        const fade = (1-j/48)**2;
        for (let edge=0;edge<2;edge++) colors.push(fade,fade*(k<2?.83:.42),fade*.16);
        if (j<48) indices.push(id,id+1,id+2,id+2,id+1,id+3);
      }
    }
    this.streaks.setAttribute('position', this.strips.setUsage(THREE.DynamicDrawUsage));
    this.streaks.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    this.streaks.setIndex(indices);
    const ribbons = new THREE.Mesh(this.streaks, new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide, fog:false, toneMapped:false, vertexColors:true, transparent:true,
      depthWrite:false, blending:THREE.AdditiveBlending,
    }));
    ribbons.frustumCulled = false;
    this.root.add(ribbons);
  }

  begin(p: Player, triple: boolean, finale = false) {
    this.savedGlow.copy(p.material.emissive);
    this.night.value = +triple;
    this.paper.visible = true;
    this.repaired = false;
    this.root.visible = true;
    this.escorts.visible = finale;
    sound.play(finale ? 'homecoming' : triple ? 'triple' : 'salute');
  }

  end(p: Player) {
    this.root.visible = false;
    p.material.emissive.copy(this.savedGlow);
    p.syncModel();
  }

  // Chase the squadron toward the sun. The outer pair sweep in past the lens.
  homecoming(p: Player, camera: THREE.PerspectiveCamera, u: number) {
    const depart = ease(u,.37,1);
    const yaw = Math.PI + .59;
    const bank = .64*(1-ease(u,0,.52)) - .15*Math.sin(u*tau);
    const distance = 2.7 + 2*u + 9*depart;
    const plane = p.model.root;
    this.focus.set(-8*u,height+1.5*u+depart,-12*u);
    plane.position.copy(this.focus);
    plane.rotation.set(-.1,yaw,bank,'YXZ');
    p.model.body.rotation.z = 0;
    this.escorts.position.copy(this.focus);
    this.escorts.position.y -= height;
    this.escorts.rotation.y = yaw;
    this.escorts.children.forEach((wing,i)=>{
      const side = i%2 ? 1 : -1, rank = 1+Math.floor(i/2);
      const join = ease(u,.06+.13*i,.48+.12*i);
      wing.position.set(side*rank*(1.91+.31*depart),-.59*rank-1.5*(1-join),-rank*1.65-7*(1-join));
      wing.rotation.set(-.1,0,side*(1-join)*.83);
    });
    const arc = .59-.89*(1-ease(u,0,.75));
    camera.position.set(distance*Math.sin(arc),1.45-1.84*ease(u,.04,.85),distance*Math.cos(arc)).add(this.focus);
    camera.lookAt(this.focus);
    camera.rotateZ(-.21*(1-ease(u,0,.6)));
    camera.fov = 51-12*depart;
    camera.updateProjectionMatrix();
    this.paper.visible = false;
    // Six luminous contrails, tapering to hairlines near the camera.
    for(let i=0;i<6;i++) for(let j=0;j<=48;j++){
      const rank=Math.floor(i/2), side=i%2?1:-1, v=j/48;
      const ship=rank ? this.escorts.children[i-2] : null;
      const x=ship ? ship.position.x : side*.68*Math.cos(bank);
      const y=ship ? ship.position.y : side*.68*Math.sin(bank);
      const z=(ship?.position.z ?? 0)-.72-v*12;
      const w=.034*(1-v);
      const k=2*(49*i+j);
      const px=this.focus.x+x*Math.cos(yaw)+z*Math.sin(yaw);
      const py=this.focus.y-height+y-.93*v;
      const pz=this.focus.z-x*Math.sin(yaw)+z*Math.cos(yaw);
      this.strips.setXYZ(k,px-w,py-w,pz);
      this.strips.setXYZ(k+1,px+w,py+w,pz);
    }
    this.strips.needsUpdate=true;
  }

  frame(p: Player, camera: THREE.PerspectiveCamera, u: number) {
    const triple = this.night.value === 1;
    const lift = ease(u,.18,.94);
    const sweep = ease(u,0,1);
    const flight = -5 + 9*u + 6*ease(u,.7,1);
    const blast = Math.exp(-((u-.53)**2)*155);
    this.focus.set(0, height + 1.35*lift, flight);
    const plane = p.model.root;
    plane.position.copy(this.focus);
    const bank = triple ? .4 + tau*ease(u,.05,.8) : -.48 + .76*sweep;
    plane.rotation.set(-.12-.18*Math.sin(Math.PI*u),0,bank,'YXZ');
    p.model.body.rotation.z = 0;
    if (!triple && !this.repaired && u >= .51) {
      p.heal(p.maxIntegrity);
      this.repaired = true;
      sound.play('glint',.8);
    }
    p.material.emissive.setRGB(blast*.46, .22*blast,.042*blast);
    const yaw = triple ? 1.54 - 1.84*sweep : 2.12 - 2.16*sweep;
    const distance = (triple ? 4.1 : 3.55) - .89*Math.sin(Math.PI*u) + 1.55*ease(u,.72,1);
    this.eye.set(Math.sin(yaw)*distance, .24 + .58*Math.cos(u*Math.PI) + .32*Math.sin(u*Math.PI), Math.cos(yaw)*distance);
    camera.position.copy(this.focus).add(this.eye);
    camera.lookAt(this.focus);
    camera.rotateZ((triple ? -.18 : .13)*Math.sin(tau*u));
    camera.fov = 46 + 9*ease(u,.62,1);
    camera.updateProjectionMatrix();

    const tmp = this.tmp;
    const color = this.foil;
    for (let i=0;i<pieces;i++) {
      const burst = i%3;
      const a = i*2.39996 + u*(triple ? .48 : 2.4);
      const t = triple ? Math.max(0,u-.07-burst*.215) : u-.51;
      const d = triple ? t*(5.3+4*Math.sin(i*83)**2) : .32+Math.abs(t)*(6+i%9);
      const x = triple ? (burst-1)*1.35 : 0;
      tmp.position.set(x+Math.sin(a)*d, 1.35*lift + Math.cos(a)*d*.74 - t*t*2,
        flight - .86 + Math.sin(23*i)*d*.5 - (triple ? 2.6*t : 0));
      const size = (.026+.045*(i%7)/6) * (triple ? Math.min(1,t*35) : 1) * (1-ease(u,.78,1));
      tmp.scale.set(size*1.85,size,1);
      tmp.rotation.set(a+t*8,i*2+t*10,i+u*7);
      tmp.updateMatrix();
      this.paper.setMatrixAt(i,tmp.matrix);
      const shine = Math.sin(i*52+t*11)**6;
      this.paper.setColorAt(i,color.setRGB(1,.38+.62*shine,.025+.75*shine));
    }
    this.paper.instanceMatrix.needsUpdate = true;
    this.paper.instanceColor!.needsUpdate = true;
    // Draw luminous wingtip streamers from the preceding portion of the roll.
    for (let i=0;i<6;i++) for (let j=0;j<=48;j++) {
      const v=j/48, side=i%2 ? 1 : -1;
      const past=Math.max(0,u-v*.56);
      const angle=triple ? .4+tau*ease(past,.05,.8) : -.48+.76*ease(past,0,1);
      const spread = side * ((p.id==='manta'?1.32:p.id==='glider'||p.id==='falcon'||p.id==='swift'?1.04:p.id==='stealth'||p.id==='comet'?.67:.85) + v*(i*.16+.7));
      const x=spread*Math.cos(angle);
      const y=spread*Math.sin(angle)+.03+1.35*ease(past,.18,.94)+.22*Math.sin(v*5+i*.3)*v;
      const w=(i<2?.021:.009)*(1-v);
      const id=2*(49*i+j);
      this.strips.setXYZ(id,x-w,y-w,flight-.7-v*8);
      this.strips.setXYZ(id+1,x+w,y+w,flight-.7-v*8);
    }
    this.strips.needsUpdate=true;
  }
}
