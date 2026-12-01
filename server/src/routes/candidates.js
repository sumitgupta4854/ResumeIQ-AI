import express from 'express';
import {
  searchCandidates,
  toggleShortlist,
  listShortlisted,
  getCandidateResume,
  getCandidateUsage,
  listUploadedCandidateResumes,
  uploadCandidateResumes,
  getUploadedCandidatePdf,
  deleteUploadedCandidateResume,
  screenUploadedCandidates,
  listScreeningHistory,
  getScreeningHistoryItem,
  deleteScreeningHistoryItem
} from '../controllers/candidateController.js';
import { authRequired } from '../middleware/auth.js';
import { guestOrAuth } from '../middleware/guestOrAuth.js';
import { candidateUpload } from '../middleware/candidateUpload.js';
import { validate, validateObjectIdParam } from '../middleware/validate.js';
import { candidateSearchSchema, candidateScreenSchema } from '../utils/validators.js';

const router = express.Router();

// Enhanced Find Candidate routes (guest-accessible with 5 free analyses, unlimited when logged in)
router.get('/usage', guestOrAuth, getCandidateUsage);
router.get('/resumes', guestOrAuth, listUploadedCandidateResumes);
router.post('/upload', guestOrAuth, candidateUpload.array('resumes', 50), uploadCandidateResumes);
router.get('/resumes/:id/pdf', guestOrAuth, validateObjectIdParam('id'), getUploadedCandidatePdf);
router.delete('/resumes/:id', guestOrAuth, validateObjectIdParam('id'), deleteUploadedCandidateResume);
router.post('/screen', guestOrAuth, validate(candidateScreenSchema), screenUploadedCandidates);

// Legacy authenticated candidate pool & screening history endpoints
router.use(authRequired);
router.get('/history', listScreeningHistory);
router.get('/history/:id', validateObjectIdParam('id'), getScreeningHistoryItem);
router.delete('/history/:id', validateObjectIdParam('id'), deleteScreeningHistoryItem);
router.post('/search', validate(candidateSearchSchema), searchCandidates);
router.get('/shortlisted', listShortlisted);
router.get('/:userId/resume', validateObjectIdParam('userId'), getCandidateResume);
router.post('/:userId/shortlist', validateObjectIdParam('userId'), toggleShortlist);

export default router;
