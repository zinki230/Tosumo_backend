import { Response, NextFunction } from 'express';
import { AuthService } from './auth.service';
import { AuthenticatedRequest } from '@shared/types';
import { registerSchema, loginSchema, refreshTokenSchema, sendOtpSchema, verifyOtpSchema, emailOtpSchema, changePasswordSchema, resetPasswordSchema, checkPhoneSchema, registerDoctorSchema, registerInstitutionSchema } from './auth.validation';
import { AuditService } from '../audit/audit.service';

const authService = new AuthService();
const auditService = new AuditService();

export class AuthController {
  async register(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = registerSchema.parse(req.body);
      const result = await authService.register(input);
      await auditService.log({
        userId: result.user.id,
        action: 'register',
        entity: result.user.role === 'patient' ? 'patient' : result.user.role,
        entityId: result.user.role === 'patient' ? (result.user.patientId ?? result.user.id) : result.user.id,
        description: `Création du compte ${result.user.role}`,
        ipAddress: req.ip,
        userAgent: req.get('user-agent')?.slice(0, 512),
        metadata: { role: result.user.role, channel: 'mobile_or_api', ...(result.user.patientId ? { patientId: result.user.patientId } : {}) },
      });
      res.status(201).json({ success: true, message: 'Registration successful', data: result });
    } catch (error) {
      next(error);
    }
  }

  async login(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = loginSchema.parse(req.body);
      const result = await authService.login(input);
      if (result.user.role === 'admin' || result.user.role === 'superadmin' || result.user.role === 'institution_admin') {
        await auditService.logRequest(req, {
          userId: result.user.id,
          institutionId: result.user.role === 'institution_admin' ? result.user.institutionId ?? undefined : undefined,
          action: 'login',
          entity: 'auth',
          description: 'Connexion à l’espace d’administration',
          metadata: { role: result.user.role },
        });
      }
      res.json({ success: true, message: 'Login successful', data: result });
    } catch (error) {
      next(error);
    }
  }

  async otpLogin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { phone, code } = verifyOtpSchema.parse(req.body);
      const result = await authService.otpLogin(phone, code);
      res.json({ success: true, message: 'Login successful', data: result });
    } catch (error) {
      next(error);
    }
  }

  async refresh(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = refreshTokenSchema.parse(req.body);
      const tokens = await authService.refresh(refreshToken);
      res.json({ success: true, data: tokens });
    } catch (error) {
      next(error);
    }
  }

  async logout(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      await authService.logout(req.user!.userId);
      if (req.user!.role === 'admin' || req.user!.role === 'superadmin' || req.user!.role === 'institution_admin') {
        await auditService.logRequest(req, {
          userId: req.user!.userId,
          institutionId: req.user!.role === 'institution_admin' ? req.user!.institutionId : undefined,
          action: 'logout',
          entity: 'auth',
          description: 'Déconnexion de l’espace d’administration',
          metadata: { role: req.user!.role },
        });
      }
      res.json({ success: true, message: 'Logged out successfully' });
    } catch (error) {
      next(error);
    }
  }

  async getProfile(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const profile = await authService.getProfile(req.user!.userId);
      res.json({ success: true, data: profile });
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
      await authService.changePassword(req.user!.userId, currentPassword, newPassword);
      res.json({ success: true, message: 'Password changed successfully' });
    } catch (error) {
      next(error);
    }
  }

  async updateFcmToken(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { fcmToken } = req.body;
      await authService.updateFcmToken(req.user!.userId, fcmToken);
      res.json({ success: true, message: 'FCM token updated' });
    } catch (error) {
      next(error);
    }
  }

  async checkPhone(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { phone } = checkPhoneSchema.parse(req.body);
      const result = await authService.checkPhone(phone);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  async sendOtp(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { phone } = sendOtpSchema.parse(req.body);
      const result = await authService.sendOtp(phone);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  async verifyOtp(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { phone, code } = verifyOtpSchema.parse(req.body);
      const result = await authService.verifyOtp(phone, code);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  async sendEmailOtp(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try { const { email, purpose } = emailOtpSchema.parse(req.body); res.json({ success: true, data: await authService.sendEmailOtp(email, purpose) }); }
    catch (error) { next(error); }
  }

  async verifyEmailOtp(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try { const { email, code, purpose } = emailOtpSchema.required({ code: true }).parse(req.body); res.json({ success: true, data: await authService.verifyEmailOtp(email, code!, purpose) }); }
    catch (error) { next(error); }
  }

  async resetPassword(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const { phone, code, newPassword } = resetPasswordSchema.parse(req.body);
      const result = await authService.resetPassword(phone, code, newPassword);
      res.json({ success: true, data: result });
    } catch (error) {
      next(error);
    }
  }

  async registerDoctor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = registerDoctorSchema.parse(req.body);
      const result = await authService.registerDoctor(input);
      res.status(201).json({ 
        success: true, 
        message: 'Doctor registration successful', 
        data: result 
      });
    } catch (error) {
      next(error);
    }
  }

  async registerInstitution(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const input = registerInstitutionSchema.parse(req.body);
      const result = await authService.registerInstitution(input);
      res.status(201).json({ 
        success: true, 
        message: 'Institution registration submitted', 
        data: result 
      });
    } catch (error) {
      next(error);
    }
  }
}
