import { DoctorRepository } from './doctor.repository';
import { BadRequestError, ConflictError, NotFoundError, ForbiddenError, QrTokenUsedError } from '@shared/utils/errors';
import { verifyQrToken, markQrTokenUsed } from '@shared/utils/qr';
import { AccessService } from '@modules/access/access.service';
import prisma from '@shared/database/prisma';
import { normalizeCameroonPhone } from '@shared/utils/phone';

export class DoctorService {
  private repository = new DoctorRepository();
  private accessService = new AccessService();

  async getAll(institutionId?: string) {
    return this.repository.findAll(institutionId);
  }

  async getById(id: string) {
    const doctor = await this.repository.findById(id);
    if (!doctor) throw new NotFoundError('Doctor not found');
    return doctor;
  }

  async register(userId: string, data: {
    firstName?: string;
    lastName?: string;
    specialty: string;
    licenseNumber: string;
    yearsOfExperience?: number;
    consultationFee?: number;
    bio?: string;
    title?: string;
    languages?: string[];
    city?: string;
    region?: string;
  }) {
    const existing = await this.repository.findByLicenseNumber(data.licenseNumber);
    if (existing) {
      throw new ConflictError('License number already registered');
    }
    const doctor = await this.repository.create({
      firstName: data.firstName ?? '',
      lastName: data.lastName ?? '',
      ...data,
      userId,
    });
    return doctor;
  }

  async getProfile(userId: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return doctor;
  }

  async updateProfile(userId: string, data: Record<string, unknown>) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.update(doctor.id, data);
  }

  async adminUpdate(doctorId: string, data: Record<string, unknown>) {
    const doctor = await this.repository.findById(doctorId);
    if (!doctor) throw new NotFoundError('Doctor not found');
    const profileData = { ...data };
    const phone = typeof data.phone === 'string' ? normalizeCameroonPhone(data.phone) : undefined;
    const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : undefined;
    delete profileData.phone;
    delete profileData.email;
    if (typeof data.phone === 'string' && !phone) throw new BadRequestError('Numéro de téléphone camerounais invalide');
    if (email && !email.includes('@')) throw new BadRequestError('Adresse email invalide');
    if (phone && phone !== doctor.user.phone) {
      const other = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
      if (other && other.id !== doctor.userId) throw new ConflictError('Ce téléphone est déjà utilisé');
    }
    if (email && email !== doctor.user.email) {
      const other = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (other && other.id !== doctor.userId) throw new ConflictError('Cet email est déjà utilisé');
    }
    const licenseNumber = typeof data.licenseNumber === 'string' ? data.licenseNumber.trim() : undefined;
    if (licenseNumber && licenseNumber !== doctor.licenseNumber) {
      const other = await this.repository.findByLicenseNumber(licenseNumber);
      if (other && other.id !== doctorId) throw new ConflictError('Ce numéro de licence est déjà utilisé');
      profileData.licenseNumber = licenseNumber;
    }
    if (phone || email) await prisma.user.update({ where: { id: doctor.userId }, data: { ...(phone ? { phone } : {}), ...(email ? { email } : {}) } });
    return this.repository.update(doctorId, profileData);
  }

  async getAvailability(userId: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getAvailability(doctor.id);
  }

  async setAvailability(userId: string, slots: Array<{
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    isAvailable?: boolean;
    slotDuration?: number;
  }>) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    await this.repository.setAvailability(doctor.id, slots);
    return this.repository.getAvailability(doctor.id);
  }

  async getWorkingHours(userId: string, date: Date) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getWorkingHours(doctor.id, date);
  }

  async setWorkingHours(userId: string, hours: Array<{
    date: Date;
    startTime: string;
    endTime: string;
    isAvailable?: boolean;
    reason?: string;
  }>) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    await this.repository.setWorkingHours(doctor.id, hours);
    return this.repository.getWorkingHours(doctor.id, hours[0].date);
  }

  async getAppointments(userId: string, status?: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getAppointments(doctor.id, status);
  }

  async getPatients(userId: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getPatients(doctor.id);
  }

  async searchPatients(userId: string, role: string, query: string) {
    if (role !== 'doctor') throw new ForbiddenError('Only doctors can search patients');
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    const q = (query || '').trim();
    if (!q) return [];
    return this.repository.searchPatients(q);
  }

  async lookupPatientByCard(
    userId: string,
    role: string,
    cardNumber: string,
    token?: string,
  ) {
    if (role !== 'doctor') throw new ForbiddenError('Only doctors can scan patient cards');
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');

    // Preferred path: a signed QR token from the patient app. The token is
    // cryptographically verified (signature + expiry + per-doctor redemption) and the
    // doctor's authenticated identity is required before any patient data is
    // returned. A valid token is treated as in-person consent and creates a
    // temporary, auto-approved access grant for this doctor→patient pair.
    if (token) {
      const decoded = verifyQrToken(token, userId);
      const patient = await this.repository.findPatientByCard(decoded.cardNumber);
      if (!patient) throw new NotFoundError('No patient found for this medical card');

      // Allow each doctor to redeem this patient QR once. Re-scans by the same
      // doctor remain available while their temporary access grant is active.
      if (decoded.used) {
        const activeGrant = await prisma.accessManagement.findFirst({
          where: {
            patientId: patient.id,
            grantedToId: userId,
            isActive: true,
            deletedAt: null,
            OR: [{ endDate: null }, { endDate: { gte: new Date() } }],
          },
        });
        if (!activeGrant) {
          throw new QrTokenUsedError();
        }
      } else {
        const access = await this.accessService.grantScanAccess(patient.id, userId);
        markQrTokenUsed(decoded.jti, userId);
        return { patient, access, scannedVia: 'token' };
      }

      const access = await prisma.accessManagement.findFirst({
        where: {
          patientId: patient.id,
          grantedToId: userId,
          isActive: true,
          deletedAt: null,
          OR: [{ endDate: null }, { endDate: { gte: new Date() } }],
        },
      });
      return { patient, access, scannedVia: 'token' };
    }

    // Backwards-compatible fallback: the raw card number (legacy QR codes).
    const patient = await this.repository.findPatientByCard(cardNumber);
    if (!patient) throw new NotFoundError('No patient found for this medical card');

    const access = await prisma.accessManagement.findFirst({
      where: {
        patientId: patient.id,
        grantedToId: userId,
        isActive: true,
        deletedAt: null,
        OR: [
          { endDate: null },
          { endDate: { gte: new Date() } },
        ],
      },
    });
    return { patient, access };
  }

  async getDashboard(userId: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getDashboard(doctor.id);
  }

  async getStats(userId: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getStats(doctor.id);
  }

  async getReviews(userId: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getReviews(doctor.id);
  }

  async getInstitutions(userId: string) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.getInstitutions(doctor.id);
  }

  async verifyDoctor(doctorId: string, isVerified: boolean, rejectionReason?: string) {
    const doctor = await this.repository.findById(doctorId);
    if (!doctor) throw new NotFoundError('Doctor not found');
    return this.repository.update(doctorId, {
      isVerified,
      verifiedAt: isVerified ? new Date() : null,
      rejectionReason: isVerified ? null : (rejectionReason || null),
    });
  }

  async setAvailabilityStatus(userId: string, isAvailable: boolean) {
    const doctor = await this.repository.findByUserId(userId);
    if (!doctor) throw new NotFoundError('Doctor profile not found');
    return this.repository.update(doctor.id, { isAvailable });
  }

  async changePassword(userId: string, oldPassword: string, newPassword: string) {
    const { verifyPassword } = await import('@shared/utils/password');
    const { hashPassword } = await import('@shared/utils/password');
    
    // Get user
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found');

    // Verify old password
    const isValid = await verifyPassword(oldPassword, user.passwordHash);
    if (!isValid) {
      throw new BadRequestError('Current password is incorrect');
    }

    // Hash new password
    const newPasswordHash = await hashPassword(newPassword);

    // Update password
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash }
    });

    return { success: true, message: 'Password changed successfully' };
  }
}
