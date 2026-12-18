// Copies ONLY the assets the game needs from the read-only staging folder
// "./Paper Pilots/" into public/assets/, downscaling large textures on the way.
// Run with: npm run assets
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const staging = path.join(root, 'Paper Pilots');
const out = path.join(root, 'public', 'assets');

const office = path.join(staging, 'Office Pack-glb');
const kenney = path.join(staging, 'furniture-kit-glb-pack-140-free-cc0-3d-models-glb', 'models_glb');

// 12 hand-picked lightweight props: [source, served name]
const models = [
  [path.join(office, 'Desk.glb'), 'desk.glb'],
  [path.join(office, 'Office Chair.glb'), 'office-chair.glb'],
  [path.join(office, 'Computer Screen.glb'), 'computer-screen.glb'],
  [path.join(office, 'File Cabinet.glb'), 'file-cabinet.glb'],
  [path.join(office, 'Medium Book Shelf.glb'), 'bookshelf.glb'],
  [path.join(office, 'Potted Plant.glb'), 'potted-plant.glb'],
  [path.join(office, 'Lamp.glb'), 'desk-lamp.glb'],
  [path.join(office, 'Mug.glb'), 'mug.glb'],
  [path.join(office, 'Air Vent.glb'), 'air-vent.glb'],
  [path.join(kenney, 'kitchenBar.glb'), 'kitchen-bar.glb'],
  [path.join(kenney, 'kitchenCoffeeMachine.glb'), 'coffee-machine.glb'],
  [path.join(kenney, 'ceilingFan.glb'), 'ceiling-fan.glb'],
];

const textures = [
  // [source, target, maxSize]
  [path.join(staging, 'Cardboard004_2K-JPG', 'Cardboard004_2K-JPG_Color.jpg'), 'cardboard_color.jpg', 1024],
  [path.join(staging, 'Cardboard004_2K-JPG', 'Cardboard004_2K-JPG_NormalGL.jpg'), 'cardboard_normal.jpg', 1024],
  [path.join(staging, 'Cardboard004_2K-JPG', 'Cardboard004_2K-JPG_Roughness.jpg'), 'cardboard_roughness.jpg', 1024],
  [path.join(staging, 'Paper001_1K-JPG', 'Paper001_1K-JPG_Color.jpg'), 'paper_color.jpg', 1024],
  [path.join(staging, 'Paper001_1K-JPG', 'Paper001_1K-JPG_NormalGL.jpg'), 'paper_normal.jpg', 1024],
  [path.join(staging, 'Paper001_1K-JPG', 'Paper001_1K-JPG_Roughness.jpg'), 'paper_roughness.jpg', 1024],
];

for (const dir of ['models', 'textures', 'env', 'audio']) fs.mkdirSync(path.join(out, dir), { recursive: true });

for (const [src, name] of models) {
  fs.copyFileSync(src, path.join(out, 'models', name));
  console.log('model   ', name);
}
for (const [src, name, size] of textures) {
  await sharp(src).resize(size, size, { fit: 'inside' }).jpeg({ quality: 84, mozjpeg: true }).toFile(path.join(out, 'textures', name));
  console.log('texture ', name, `${size}px`);
}
fs.copyFileSync(path.join(staging, 'small_empty_room_2_1k.exr'), path.join(out, 'env', 'small_empty_room_2_1k.exr'));
console.log('env      small_empty_room_2_1k.exr');
