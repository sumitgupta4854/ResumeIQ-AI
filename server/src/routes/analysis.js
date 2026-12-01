import express from 'express';
import { analyzeResume, getAnalysis, getAtsUsage, history, deleteAnalysis } from '../controllers/analysisController.js';
import { authRequired } from '../middleware/auth.js';
import { guestOrAuth } from '../middleware/guestOrAuth.js';
import { validateObjectIdParam } from '../middleware/validate.js';

const router = express.Router();
router.get('/usage', guestOrAuth, getAtsUsage);
router.get('/history', authRequired, history);
router.post('/:resumeId', guestOrAuth, validateObjectIdParam('resumeId'), analyzeResume);
router.get('/:id', guestOrAuth, validateObjectIdParam('id'), getAnalysis);
router.delete('/:id', authRequired, validateObjectIdParam('id'), deleteAnalysis);
export default router;
