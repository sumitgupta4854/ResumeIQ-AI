import mongoose from 'mongoose';

const guestUsageSchema = new mongoose.Schema({
  guestId: { type: String, required: true, unique: true, index: true },
  analysesUsed: { type: Number, default: 0, min: 0 },
  atsAnalysesUsed: { type: Number, default: 0, min: 0 },
  updatedAt: { type: Date, default: Date.now }
});

export const GuestUsage = mongoose.model('GuestUsage', guestUsageSchema);

