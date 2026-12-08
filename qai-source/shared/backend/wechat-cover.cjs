'use strict';

const {constants} = require('node:fs');
const {lstat, open} = require('node:fs/promises');
const {extname, isAbsolute} = require('node:path');

const maxCoverBytes = 10_000_000;
const jpegStart = Buffer.from('ffd8ff', 'hex');
const jpegEnd = Buffer.from('ffd9', 'hex');
const pngStart = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const pngEnd = Buffer.from('0000000049454e44ae426082', 'hex');

function isCoverFilePath(file) {
  return typeof file === 'string' && !file.includes('\0') && isAbsolute(file)
    && (process.platform !== 'win32' || (/^[A-Za-z]:[\\/]/.test(file) && !file.slice(2).includes(':')))
    && /^\.(?:jpe?g|png)$/i.test(extname(file));
}

async function readCoverFile(file) {
  const expected = await lstat(file);
  if (!expected.isFile() || expected.size < 1 || expected.size > maxCoverBytes) {
    throw new Error('Invalid cover file');
  }

  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  const handle = await open(file, flags);
  try {
    const original = await handle.stat();
    if (!original.isFile() || original.dev !== expected.dev || original.ino !== expected.ino
      || original.size !== expected.size || original.ctimeMs !== expected.ctimeMs) {
      throw new Error('Cover file changed before reading');
    }

    const bytes = Buffer.alloc(original.size);
    let offset = 0;
    while (offset < bytes.length) {
      const {bytesRead} = await handle.read(bytes, offset, bytes.length - offset, offset);
      if (!bytesRead) throw new Error('Cover file changed while reading');
      offset += bytesRead;
    }
    const current = await handle.stat();
    if (current.size !== original.size || current.mtimeMs !== original.mtimeMs || current.ctimeMs !== original.ctimeMs) {
      throw new Error('Cover file changed while reading');
    }
    return bytes;
  } finally {
    await handle.close();
  }
}

async function coverForm(file) {
  const bytes = await readCoverFile(file);
  const png = extname(file).toLowerCase() === '.png';
  const start = png ? pngStart : jpegStart;
  const end = png ? pngEnd : jpegEnd;
  if (bytes.length <= start.length + end.length || !bytes.subarray(0, start.length).equals(start)
    || !bytes.subarray(-end.length).equals(end)) {
    throw new Error('Invalid cover image');
  }

  const form = new FormData();
  form.append('media', new Blob([bytes], {type: png ? 'image/png' : 'image/jpeg'}), png ? 'cover.png' : 'cover.jpg');
  return form;
}

module.exports = {coverForm, isCoverFilePath};
