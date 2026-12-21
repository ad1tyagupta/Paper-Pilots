import * as THREE from 'three';
import type { SkinId } from '../config';

// Print once on the unfolded sheet. All overlapping layers share the grain.
const prints = new Map<SkinId, THREE.CanvasTexture>();
export function sheetPrint(id: SkinId) {
  const cached = prints.get(id);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const fill = (color: string) => { c.fillStyle = color; c.fillRect(0, 0, 512, 512); };
  if (id === 'airmail') {
    fill('#fff3cf');
    for (const side of [-1, 1]) {
      c.save();
      c.translate(256, 256);
      c.scale(side, 1);
      c.rotate(0.32);
      c.fillStyle = '#164478';
      c.fillRect(51, -370, 4, 740);
      for (let i = -14; i < 14; i++) {
        c.fillStyle = i % 2 ? '#cb3437' : '#164478';
        c.beginPath();
        c.moveTo(61, i*24);
        c.lineTo(99, i*24-15);
        c.lineTo(99, i*24+1);
        c.lineTo(61, i*24+16);
        c.fill();
      }
      c.restore();
    }
    c.fillStyle = '#164478';
    c.font = 'bold 22px monospace';
    c.textAlign = 'center';
    c.scale(-1, 1);
    c.fillText('PP-01', -256, 358);
  } else if (id === 'blueprint') {
    fill('#175094');
    for (let i=0; i<512; i+=16) {
      c.fillStyle = i%64 ? '#b4edff55' : '#b4edffbd';
      c.fillRect(i,0,1,512);
      c.fillRect(0,i,512,1);
    }
    c.strokeStyle = '#d8f8ff';
    c.lineWidth = 2;
    for (const x of [176,336]) {
      for (const r of [17,24]) {
        c.beginPath(); c.arc(x,328,r,0,Math.PI*2); c.stroke();
      }
      c.strokeRect(x-32,328,64,0);
      c.strokeRect(x,296,0,64);
    }
  } else if (id === 'sunset') {
    const sky = c.createLinearGradient(0,100,0,420);
    ['#ffcf50','#ff7331','#e73357','#3c1954'].forEach((color,i)=>sky.addColorStop(i/3,color));
    c.fillStyle = sky; c.fillRect(0,0,512,512);
    c.fillStyle = '#ffed90';
    c.beginPath(); c.arc(256,268,56,0,Math.PI*2); c.fill();
    for(let i=0;i<3;i++) {
      c.fillStyle = ['#b32750','#632356','#311c4c'][i];
      c.beginPath(); c.moveTo(0,512);
      for(let x=0;x<=512;x+=16) c.lineTo(x,289+i*29+Math.sin(x*0.065+i)*14+Math.cos(x*0.13)*6);
      c.lineTo(512,512); c.fill();
    }
  } else if (id === 'jade') {
    fill('#064642');
    c.strokeStyle = '#ffdf8e';
    c.lineWidth = 1.7;
    for(let row=0;row<28;row++) for(let x=(row%2)*24;x<=536;x+=48) {
      for(const r of [24,18,12,6]) {
        c.beginPath(); c.arc(x,row*20,r,Math.PI,2*Math.PI);
        c.fillStyle = row%2 ? '#0c7165' : '#07504d'; c.fill(); c.stroke();
      }
    }
  } else if (id === 'race' || id === 'berry') {
    const race = id === 'race';
    fill(race ? '#fff9d8' : '#ffe2dc');
    for (let i=0;i<18;i++) for (let j=0;j<18;j++) {
      c.fillStyle = race ? (i+j)%2 ? '#152032' : '#fff9d8' : ['#ffe2dc','#fa8091','#b10a42'][i%2+j%2];
      c.fillRect(i*30,j*30,30,30);
    }
    for (const x of [166,346]) {
      c.fillStyle = race ? '#f33a12' : '#fffadf';
      c.fillRect(x-12,0,24,512);
      c.fillRect(x+17,0,4,512);
    }
  } else if (id === 'lemon') {
    fill('#007966');
    for (let i=0;i<7;i++) for (let j=0;j<7;j++) {
      c.save(); c.translate(i*86+(j%2)*43,j*76);
      c.fillStyle='#fff6c7'; c.beginPath(); c.arc(0,0,34,0,2*Math.PI); c.fill();
      c.fillStyle=(i+j)%2 ? '#ff8823' : '#ffd32d';
      for(let k=0;k<8;k++) {
        c.rotate(Math.PI/4); c.beginPath(); c.moveTo(4,1); c.arc(0,0,29,0.05,0.73); c.fill();
      }
      c.restore();
    }
  } else if (id === 'tiger' || id === 'viper') {
    const tiger = id === 'tiger';
    fill(tiger ? '#ff8123' : '#11251a');
    for(const side of [-1,1]) {
      c.save(); c.translate(256,0); c.scale(side,1);
      for(let i=0;i<12;i++) {
        c.save(); c.translate(0,i*49);
        c.fillStyle=tiger ? '#291516' : '#a9f224';
        c.fill(new Path2D(tiger ? 'M0 0 L135 60 62 40 85 60 0 24Z M210 10 L94 25 200 38Z' : 'M0 0 L180 105 170 112 0 25Z'));
        c.restore();
      }
      c.restore();
    }
  } else if (id === 'frost') {
    const ice=['#a5f4ff','#428aca','#2ab0e2','#e7ffff','#2074ab'];
    for(let i=0;i<9;i++) for(let j=0;j<9;j++) {
      c.save(); c.translate(i*60,j*60);
      c.fillStyle=ice[(i+3*j)%5]; c.fillRect(0,0,60,60);
      c.fillStyle=ice[(i*2+j+2)%5]; c.fill(new Path2D('M0 60 L60 0 60 60Z')); c.restore();
    }
  } else if (id === 'cosmos') {
    const sky=c.createLinearGradient(105,0,420,512);
    ['#130e36','#352888','#a648be','#260f58','#090d39'].forEach((v,i)=>sky.addColorStop(i/4,v));
    c.fillStyle=sky; c.fillRect(0,0,512,512);
    c.fillStyle='#fffad7';
    for(let i=1;i<490;i++) {
      c.save(); c.translate((i*197)%512,(i*i*37+i*5)%509);
      if(i%13) c.fillRect(0,0,2,2);
      else c.fill(new Path2D('M0 -13 L2 -2 10 0 2 2 0 13 -2 2 -10 0 -2 -2Z'));
      c.restore();
    }
  } else if (id === 'koi') {
    fill('#ffeece');
    for(let i=0;i<58;i++) {
      c.fillStyle=i%3 ? '#db3922' : '#16223b';
      c.beginPath(); c.ellipse(i*173%512,i*i*23%511,18+i%27,15+i%19,i,0,Math.PI*2); c.fill();
    }
    c.strokeStyle='#e7b05a'; c.lineWidth=2;
    for(let j=0;j<24;j++) for(let i=0;i<12;i++){
      c.beginPath(); c.arc(i*48+(j%2)*24,j*22,24,0,Math.PI); c.stroke();
    }
  } else if (id === 'circuit' || id === 'deco') {
    const wire=id==='circuit';
    fill(wire ? '#062443' : '#161221');
    c.strokeStyle=wire ? '#17ffcd' : '#ffcd66';
    for(const side of [-1,1]) {
      c.save(); c.translate(256,0); c.scale(side,1);
      for(let i=0;i<17;i++) {
        c.save(); c.translate(0,i*32-85);
        c.lineWidth=i%3 ? 2 : 5;
        c.stroke(new Path2D(wire ? 'M0 0 H44 L84 40 H145 L190 85 H256' : 'M0 0 L85 90 140 35 220 115 256 79'));
        c.beginPath(); c.arc(wire?145:85,wire?40:90,6,0,Math.PI*2); c.stroke();
        c.restore();
      }
      c.restore();
    }
  } else if (id !== 'plain') {
    const [base,shade,trim] = {
      dart:['#90132c','#fc4936','#fff5cc'], glider:['#1166ab','#81dcff','#fffdf1'],
      stealth:['#080d1d','#502893','#ffd47a'], heavy:['#103433','#436557','#ffbd69'],
      swift:['#702450','#e96988','#ffe4e6'], manta:['#062458','#007e99','#69ffe0'],
      comet:['#800f35','#ff5023','#ffe26d'], falcon:['#18104b','#4247b7','#ffdc84']
    }[id];
    const sky = c.createLinearGradient(0,130,0,402);
    sky.addColorStop(0,shade); sky.addColorStop(.65,base); sky.addColorStop(1,shade);
    c.fillStyle=sky; c.fillRect(0,0,512,512);
    const pen = (path:string, width=0, color=trim) => {
      const line = new Path2D(path);
      if (width) { c.strokeStyle=color; c.lineWidth=width; c.stroke(line); }
      else { c.fillStyle=color; c.fill(line); }
    };
    for (const side of [-1,1]) {
      c.save(); c.translate(256,0); c.scale(side,1);
      if (id==='stealth') {
        for(let j=0;j<70;j++) {
          c.fillStyle=j%2 ? '#af8eff' : trim;
          c.fillRect(128*Math.sin(20*j)**2,180+j*3,1+j%3,1+j%3);
        }
        pen('M0 114 L9 260 83 343 25 308 116 427 0 332Z',0,'#110e28');
        pen('M0 134 L9 260 83 343 25 308 116 427',3);
        pen('M106 317 L48 212 127 331 81 385Z',0,'#996dff');
        pen('M75 305 A28 28 0 1 1 38 267 A26 26 0 0 0 75 305');
        pen('M58 265 L61 279 70 282 61 285 58 300 55 285 46 282 55 279Z');
      } else if (id==='swift') {
        pen('M0 120 Q20 321 150 407 M48 291 L112 304',4);
        for(const [x,y,r] of [[41,260,12],[72,327,17],[96,305,10],[102,365,13],[26,218,7]]) {
          for(let j=0;j<5;j++){
            c.save();c.translate(x,y);c.rotate(j*Math.PI*.4);
            c.fillStyle=trim;c.beginPath();c.ellipse(0,r*.58,r*.39,r*.6,0,0,Math.PI*2);c.fill();c.restore();
          }
        }
      } else if (id==='manta' || id==='glider') {
        for(let i=0;i<6;i++){
          c.translate(0,21);
          pen(id==='manta'?'M0 220 C82 123 64 286 238 186':'M0 247 Q91 265 220 147',i%3===0?9:2);
        }
      } else if (id==='comet') {
        pen('M0 473 L9 153 24 364 47 220 44 390 96 290 67 416 110 366 116 480Z');
        pen('M0 470 L21 337 27 414 73 350 41 460Z',0,'#fff8df');
      } else if (id==='falcon') {
        for(let i=0;i<5;i++){
          c.translate(0,23);
          pen('M4 203 L160 302 111 289 25 236Z',0,i%2? '#fff6db':trim);
        }
        pen('M0 110 L22 272 0 320Z');
      } else if(id==='heavy') {
        for(let i=0;i<5;i++){
          c.translate(0,41);pen('M0 138 L63 176 145 158 205 180',4);
          pen('M63 176 l7 7 -7 7 -7 -7Z');
        }
        pen('M15 94 V465 M123 140 V450',9);
      } else {
        pen('M0 98 L86 418 121 418Z M0 123 L11 422 0 422Z');
        pen('M0 80 L75 422',3);
        pen('M102 304 L108 321 126 321 112 332 117 350 102 339 87 350 92 332 78 321 96 321Z');
      }
      c.restore();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  prints.set(id, texture);
  return texture;
}
