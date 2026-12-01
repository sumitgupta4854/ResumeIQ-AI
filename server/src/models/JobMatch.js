import mongoose from 'mongoose';

const jobMatchSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  resumeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Resume', required: true },
  jobTitle: { type: String, default: '', maxlength: 140 },
  jobDescriptionHash: { type: String, default: '' },
  // Privacy-conscious: store truncated JD unless user opts in via retain flag
  jobDescriptionExcerpt: { type: String, default: '', maxlength: 2000 },
  matchScore: { type: Number, required: true, min: 0, max: 100 },
  eligibilityScore: { type: Number, default: null, min: 0, max: 100 },
  verdict: { type: String, default: '' },
  scoreExplanation: { type: String, default: '' },
  matchedSkills: { type: [String], default: [] },
  missingSkills: { type: [String], default: [] },
  mandatorySatisfied: { type: [String], default: [] },
  mandatoryMissing: { type: [String], default: [] },
  experienceMatch: { type: mongoose.Schema.Types.Mixed, default: null },
  educationMatch: { type: mongoose.Schema.Types.Mixed, default: null },
  missingKeywords: { type: [String], default: [] },
  recommendations: { type: [String], default: [] }
}, { timestamps: true });

jobMatchSchema.index({ userId: 1, createdAt: -1 });

export const JobMatch = mongoose.model('JobMatch', jobMatchSchema);
