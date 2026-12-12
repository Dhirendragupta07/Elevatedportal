import multer from 'multer';
import sharp from 'sharp';
import { PDFDocument, PDFDict } from 'pdf-lib';
import { randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { check, HttpError } from './validation.js';
import { sql } from '../config/database.js';

const MB = 1024 * 1024;
const supportedImages = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * MB, files: 2, fields: 30, fieldSize: 45000 },
  fileFilter(req, file, cb) {
    const ext = extname(file.originalname).toLowerCase();
    if (file.fieldname === 'resume') {
      if (ext !== '.pdf' || file.mimetype !== 'application/pdf')
        return cb(new HttpError(422, 'Only PDF résumés are accepted.'));
    } else if (!Object.hasOwn(supportedImages, ext) || supportedImages[ext] !== file.mimetype) {
      return cb(new HttpError(422, 'Choose a JPEG, PNG or WebP image.'));
    }
    cb(null, true);
  },
});

export async function validateResume(file) {
  const data = file.buffer;
  check(
    data.length > 32 &&
      /^%PDF-[12]\.\d/.test(data.subarray(0, 10).toString('ascii')) &&
      data.subarray(-1024).includes('%%EOF'),
    'Choose a valid PDF résumé.'
  );
  try {
    const pdf = await PDFDocument.load(data, { updateMetadata: false, throwOnInvalidObject: true });
    check(
      !pdf.isEncrypted && pdf.getPageCount() > 0 && pdf.getPageCount() <= 50,
      'Choose an unencrypted PDF with 1–50 pages.'
    );
    for (const [, object] of pdf.context.enumerateIndirectObjects()) {
      if (object instanceof PDFDict) {
        for (const key of object.keys())
          check(
            !['JavaScript', 'JS', 'Launch', 'EmbeddedFiles', 'OpenAction', 'AA', 'RichMedia', 'XFA'].includes(
              key.decodeText()
            ),
            'Export a simple PDF without embedded files or actions.'
          );
      }
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(422, 'The PDF could not be read. Use a valid, unencrypted PDF.');
  }
  const name = basename(file.originalname)
    .replace(/[^a-zA-Z0-9_.() -]/g, '_')
    .replace(/\.pdf$/i, '')
    .slice(0, 170);
  return { name: (name || 'Resume') + '.pdf', data };
}
export async function addResume(conn, seekerId, pdf) {
  const result = await sql(
    'INSERT INTO resumes(seeker_id,file_name,file_data,byte_size) VALUES(?,?,?,?)',
    [seekerId, pdf.name, pdf.data, pdf.data.length],
    conn
  );
  return result.insertId;
}
export async function processImage(file) {
  check(file.size <= 3 * MB, 'Images may not exceed 3 MB.');
  try {
    const img = sharp(file.buffer, { failOn: 'error', limitInputPixels: 20000000 });
    const info = await img.metadata();
    check(
      ['jpeg', 'png', 'webp'].includes(info.format) && file.mimetype === 'image/' + info.format,
      'Image type does not match its contents.'
    );
    return await img
      .rotate()
      .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 88 })
      .toBuffer();
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(422, 'Choose a valid JPEG, PNG or WebP image up to 20 megapixels.');
  }
}
export async function saveImage(conn, uid, bytes) {
  await sql(
    'INSERT INTO profile_images(owner_id,image_data) VALUES(?,?) ON DUPLICATE KEY UPDATE image_data=?',
    [uid, bytes, bytes],
    conn
  );
  return `/api/images/${uid}?v=${randomUUID()}`;
}
