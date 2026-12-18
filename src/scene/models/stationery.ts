import * as THREE from 'three';
import { merge, normalize } from '../geometry';

// Coordinates are measured from the desk surface. Each arrangement shares one mesh.
export function stationery() {
  const box = (w:number, h:number, d:number, x:number, y:number, z:number, color:number) =>
    normalize(new THREE.BoxGeometry(w,h,d).translate(x,y,z), color);
  const round = (top:number, base:number, h:number, y:number, color:number) =>
    normalize(new THREE.CylinderGeometry(top,base,h,16).translate(0,y,0),color);
  const files: THREE.BufferGeometry[] = [];
  for (const [i,color] of [0x284d70,0xb24434,0xd59b36].entries()) {
    const x = (i-1)*0.38, h = 1.54 - i*0.085;
    files.push(box(0.35,h,1.12,x,h/2,0,color),
      box(0.29,h-0.06,1.06,x,h/2,0.01,0xe8deca),
      box(0.24,0.54,0.01,x,h-0.39,0.563,0xfbf4df),
      normalize(new THREE.TorusGeometry(0.073,0.014,5,12).translate(x,0.32,0.57),0xbbbabb),
      normalize(new THREE.CircleGeometry(0.066,12).translate(x,0.32,0.571),0x292529));
    for(let j=0;j<4;j++) files.push(box(0.17,0.015,0.01,x,h-0.24-j*0.076,0.57,0x635e56));
  }
  const coffee = merge([round(0.325,0.237,0.86,0.43,0xfff8e9),round(0.31,0.27,0.38,0.45,0xb18155),
    round(0.356,0.36,0.07,0.87,0xfaf5e6),round(0.31,0.33,0.07,0.94,0xece7dc),
    box(0.11,0.006,0.05,0,0.977,0.24,0x382721)]);
  const plant = [round(0.43,0.32,0.58,0.29,0xe7ded0),round(0.45,0.45,0.1,0.555,0xfef8e8),
    round(0.39,0.39,0.02,0.61,0x53392a)];
  for(let i=0;i<15;i++) {
    const angle = 2.4*i, lean = 1.25-i*0.077;
    plant.push(normalize(new THREE.OctahedronGeometry(1).scale(0.165,0.48,0.075)
      .translate(0,0.39,0).rotateX(lean).rotateY(angle).translate(0,0.63,0),
      [0x397451,0x659446,0x91ae5b][i%3]));
  }
  return [merge(files),coffee,merge(plant)];
}
