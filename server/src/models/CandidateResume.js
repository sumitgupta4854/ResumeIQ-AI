import mongoose from 'mongoose';

const candidateResumeSchema = new mongoose.Schema({
  ownerKey: { type: String, required: true, index: true },
  filename: { type: String, required: true, trim: true },
  sizeBytes: { type: Number, required: true },
  mimeType: { type: String, default: 'application/pdf' },
  extractedText: { type: String, required: true },
  pdfData: { type: Buffer, required: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 * 24 * 7 }
});

export const CandidateResume = mongoose.model('CandidateResume', candidateResumeSchema);

