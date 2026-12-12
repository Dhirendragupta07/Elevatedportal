import { Router } from 'express';
import { requireRole, limit } from '../middleware/security.js';
import { upload } from '../services/files.js';
import * as c from '../controllers/employerController.js';
const router = Router(),
  employer = requireRole('employer'),
  admin = requireRole('admin');
router.use(requireRole('employer', 'admin'));
router.get('/company', employer, c.getCompany);
router.put('/company', employer, limit(30), upload.single('logo'), c.updateCompany);
router.get('/companies/:id', admin, c.getCompany);
router.put('/companies/:id', admin, upload.single('logo'), c.updateCompany);
router.patch('/companies/:id', admin, c.moderateCompany);
router.get('/jobs', c.jobs);
router.post('/jobs', employer, limit(50), c.writeJob);
router.get('/jobs/:id', c.job);
router.put('/jobs/:id', c.writeJob);
router.patch('/jobs/:id', c.patchJob);
router.delete('/jobs/:id', c.removeJob);
export default router;
