import multer from 'multer';
import path from 'node:path';

function pdfFilter(req, file, cb) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();
  const validMime = mime === 'application/pdf';
  const validExtWithSafeMime = ext === '.pdf' && (!mime || mime === 'application/octet-stream' || !/^(image|video|audio|text\/html)\//i.test(mime));
  if (validMime || validExtWithSafeMime) {
    return cb(null, true);
  }
  cb(Object.assign(new Error(`Only PDF files are allowed (${file.originalname})`), { status: 400 }));
}

export const candidateUpload = multer({
  storage: multer.memoryStorage(),
  fileFilter: pdfFilter,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB per PDF
    files: 50
  }
});

