import { Router } from 'express';
import { InstitutionController } from './institution.controller';
import { authenticate, authorize } from '@shared/middleware/auth';
import { validate } from '@shared/middleware/validate';
import { UserRole } from '@shared/types';
import { createDoctorSchema } from './institution.validation';
import { getCameroonLocalities } from '../localities/locality.service';

const router = Router();
const controller = new InstitutionController();

router.get('/localities', async (_req, res) => res.json({ success: true, ...await getCameroonLocalities() }));

router.get('/manage', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), controller.adminList);
router.post('/manage', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), controller.adminCreate);
router.put('/manage/:id', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), controller.adminUpdate);
router.delete('/manage/:id', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN), controller.adminDelete);

// Public route for registration form
router.get('/', controller.getAll);
router.get('/:id', authenticate, controller.getById);
router.post('/', authenticate, authorize(UserRole.DOCTOR, UserRole.ADMIN, UserRole.SUPERADMIN), controller.create);

// Institution admin routes
router.post('/doctors', authenticate, authorize(UserRole.INSTITUTION_ADMIN), validate(createDoctorSchema), controller.createDoctor);
router.get('/doctors/list', authenticate, authorize(UserRole.INSTITUTION_ADMIN), controller.getDoctors);

export default router;
