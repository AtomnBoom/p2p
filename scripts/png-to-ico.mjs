import fs from 'fs';
import path from 'path';

const pngPath = path.join('build', 'icon.png');
const icoPath = path.join('build', 'icon.ico');

if (!fs.existsSync(pngPath)) {
  throw new Error('File build/icon.png not found');
}

const pngData = fs.readFileSync(pngPath);
// Читаем размеры из IHDR чанка PNG (байты 16..23)
const width = pngData.readUInt32BE(16);
const height = pngData.readUInt32BE(20);

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // Reserved = 0
header.writeUInt16LE(1, 2); // Type = 1 (ICO)
header.writeUInt16LE(1, 4); // Count = 1

const entry = Buffer.alloc(16);
entry.writeUInt8(width >= 256 ? 0 : width, 0);
entry.writeUInt8(height >= 256 ? 0 : height, 1);
entry.writeUInt8(0, 2); // Color palette
entry.writeUInt8(0, 3); // Reserved
entry.writeUInt16LE(1, 4); // Color planes
entry.writeUInt16LE(32, 6); // Bits per pixel
entry.writeUInt32LE(pngData.length, 8); // Image size
entry.writeUInt32LE(22, 12); // Offset (6 + 16)

fs.writeFileSync(icoPath, Buffer.concat([header, entry, pngData]));
console.log(`Valid ICO generated from PNG (${width}x${height}): ${icoPath}`);
