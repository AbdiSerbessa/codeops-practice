import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

for (const folder of ['uploads/restaurants', 'uploads/dishes']) {
  if (!fs.existsSync(folder)) {
    console.log(`${folder}: folder does not exist`);
    continue;
  }

  const files = fs.readdirSync(folder);
  if (files.length === 0) {
    console.log(`${folder}: empty`);
    continue;
  }

  for (const file of files) {
    const filePath = path.join(folder, file);
    const meta = await sharp(filePath).metadata();
    console.log(filePath, {
      format: meta.format,
      width: meta.width,
      height: meta.height,
      hasExif: Boolean(meta.exif),
    });
  }
}