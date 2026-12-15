import { raw } from 'express';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';

export const mediaDirectory = () => resolve(process.env.UPLOAD_PATH || 'data/uploads');
const supported = ['jpeg', 'png', 'webp'];

export function registerMediaUpload(router) {
  router.post(
    '/media',
    raw({ type: 'application/octet-stream', limit: '5mb', inflate: false }),
    async (req, res) => {
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        return res.status(400).json({ message: 'Hãy chọn tệp JPG, PNG hoặc WebP.' });
      let output;
      try {
        const input = sharp(req.body, { limitInputPixels: 24000000 });
        const { format } = await input.metadata();
        if (!supported.includes(format)) throw new Error('Unsupported image');
        output = await input
          .rotate()
          .resize(1400, 1800, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 87 })
          .toBuffer();
      } catch {
        return res
          .status(400)
          .json({ message: 'Tệp phải là ảnh JPG, PNG hoặc WebP hợp lệ, tối đa 24 megapixel.' });
      }
      const directory = mediaDirectory();
      await mkdir(directory, { recursive: true });
      const filename = randomUUID() + '.webp';
      await writeFile(resolve(directory, filename), output, { flag: 'wx' });
      res.status(201).json({ image: '/api/media/' + filename });
    },
  );
}
