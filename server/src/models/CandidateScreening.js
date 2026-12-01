import mongoose from 'mongoose';

const candidateScreeningSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  jobTitle: { type: String, required: true, trim: true, maxlength: 140 },
  requirements: { type: mongoose.Schema.Types.Mixed, default: {} },
  uploadedFilenames: { type: [String], default: [] },
  totalAnalyzed: { type: Number, default: 0 },
  returnedCount: { type: Number, default: 0 },
  candidates: { type: [mongoose.Schema.Types.Mixed], default: [] },
  method: { type: String, default: '' }
}, { timestamps: true });

candidateScreeningSchema.index({ userId: 1, createdAt: -1 });

export const CandidateScreening = mongoose.model('CandidateScreening', candidateScreeningSchema);
