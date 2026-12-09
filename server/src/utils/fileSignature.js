import path from 'node:path';

/**
 * Validates raw uploaded file buffer & metadata before sending to the AI extractor.
 * Catches empty files, spoofed extensions, and corrupted headers immediately.
 */
export function validateUploadedFileBuffer(file, { allowDocx = true } = {}) {
  if (!file || !file.buffer) {
    return { valid: false, status: 400, message: 'No file data received.' };
  }

  const size = file.size ?? file.buffer.length;
  if (size === 0 || file.buffer.length < 16) {
    return { valid: false, status: 422, message: 'Uploaded file is empty (0 bytes).' };
  }

  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  const isDocx = ext === '.docx' || mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const isPdf = ext === '.pdf' || mime === 'application/pdf';

  if (isDocx && !allowDocx) {
    return {
      valid: false,
      status: 400,
      message: `Only PDF resumes are supported here (${file.originalname || 'file'}).`
    };
  }

  if (!isPdf && !isDocx) {
    return {
      valid: false,
      status: 400,
      message: allowDocx ? 'Only PDF and DOCX files are allowed.' : 'Only PDF files are allowed.'
    };
  }

  if (isPdf && (!allowDocx || ext !== '.docx')) {
    // PDF spec allows leading whitespace/BOM before %PDF- within first 1024 bytes
    const head = file.buffer.subarray(0, 1024).toString('latin1');
    if (!head.includes('%PDF-')) {
      return {
        valid: false,
        status: 422,
        message: 'Invalid or corrupted PDF file (missing PDF signature). Please upload a valid PDF.'
      };
    }
    return { valid: true, ext: 'pdf' };
  }

  if (isDocx) {
    const b = file.buffer;
    const isZip = b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 0x03 || b[2] === 0x05) && (b[3] === 0x04 || b[3] === 0x06);
    if (!isZip) {
      return {
        valid: false,
        status: 422,
        message: 'Invalid or corrupted DOCX file. Please upload a valid .docx document.'
      };
    }
    return { valid: true, ext: 'docx' };
  }

  return { valid: false, status: 400, message: 'Unsupported file format.' };
}
