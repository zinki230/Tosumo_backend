import { Router } from 'express';
import { DoctorController } from './doctor.controller';
import { authenticate } from '@shared/middleware/auth';
import { validate } from '@shared/middleware/validate';
import { changePasswordSchema } from './doctor.validation';
import { authorize } from '@shared/middleware/auth';
import { UserRole } from '@shared/types';
import { getCameroonLocalities } from '../localities/locality.service';

const router = Router();
const controller = new DoctorController();

router.get('/localities', async (_req, res) => res.json({ success: true, ...await getCameroonLocalities() }));

router.post('/register', authenticate, controller.register);
router.put('/admin/:id', authenticate, authorize(UserRole.ADMIN, UserRole.SUPERADMIN, UserRole.INSTITUTION_ADMIN), controller.adminUpdate);
router.get('/', authenticate, controller.getAll);
router.get('/profile', authenticate, controller.getProfile);
router.put('/profile', authenticate, controller.updateProfile);
router.put('/change-password', authenticate, validate(changePasswordSchema), controller.changePassword);
router.put('/availability-status', authenticate, controller.setAvailabilityStatus);
router.get('/availability', authenticate, controller.getAvailability);
router.put('/availability', authenticate, controller.setAvailability);
router.get('/working-hours', authenticate, controller.getWorkingHours);
router.put('/working-hours', authenticate, controller.setWorkingHours);
router.get('/appointments', authenticate, controller.getAppointments);
router.get('/patients', authenticate, controller.getPatients);
router.get('/patients/search', authenticate, controller.searchPatients);
router.get('/patients/qr', authenticate, controller.lookupPatientByQr);
router.get('/dashboard', authenticate, controller.getDashboard);
router.get('/stats', authenticate, controller.getStats);
router.get('/reviews', authenticate, controller.getReviews);
router.get('/institutions', authenticate, controller.getInstitutions);
router.get('/:id', authenticate, controller.getById);

export default router;
