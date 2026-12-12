import { Router } from 'express';
import { limit, requireRole } from '../middleware/security.js';
import { upload } from '../services/files.js';
import * as c from '../controllers/userController.js';
const router = Router(),
  seeker = requireRole('seeker');
router.get('/profile', seeker, c.getProfile);
router.put('/profile', seeker, c.editProfile);
router.post(
  '/profile/uploads',
  seeker,
  limit(25),
  upload.fields([
    { name: 'avatar', maxCount: 1 },
    { name: 'resume', maxCount: 1 },
  ]),
  c.profileUploads
);
router.get('/images/:id', c.image);
router.get('/resumes', seeker, c.listResumes);
router.get('/resumes/:id', requireRole(), c.downloadResume);
router.get('/saved', seeker, c.saved);
router.put('/saved/:id', seeker, c.save);
router.get('/notifications', requireRole(), c.notifications);
router.patch('/notifications/read', requireRole(), c.read);
export default router;
