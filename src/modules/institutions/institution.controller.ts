import { Response, NextFunction } from 'express';
import { InstitutionService } from './institution.service';
import { AuthenticatedRequest } from '@shared/types';
import prisma from '@shared/database/prisma';
import { AuditService } from '../audit/audit.service';

const institutionService = new InstitutionService();
const auditService = new AuditService();

export class InstitutionController {
  async adminList(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try { res.json({ success: true, data: await institutionService.listForAdmin() }); } catch (error) { next(error); }
  }

  async adminCreate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const name = String(req.body?.name ?? '').trim();
      const type = String(req.body?.type ?? '').trim();
      if (!name || !['hospital', 'clinic', 'health_center', 'polyclinic', 'pharmacy', 'lab'].includes(type)) {
        return res.status(400).json({ success: false, message: 'Nom et type d’établissement valides obligatoires' });
      }
      const institution = await institutionService.create({
        name, type, phone: req.body.phone || null, email: req.body.email || null,
        address: req.body.address || null, city: req.body.city || null,
        region: req.body.region || null, isVerified: Boolean(req.body.isVerified),
      });
      await auditService.logRequest(req, { userId: req.user!.userId, action: 'create_institution', entity: 'institution', entityId: institution.id, description: `Création de l’établissement ${institution.name}` });
      res.status(201).json({ success: true, data: institution });
    } catch (error) { next(error); }
  }

  async adminUpdate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const institution = await institutionService.updateForAdmin(String(req.params.id), req.body);
      await auditService.logRequest(req, { userId: req.user!.userId, action: 'update_institution', entity: 'institution', entityId: institution.id, description: `Modification de l’établissement ${institution.name}` });
      res.json({ success: true, data: institution });
    } catch (error) { next(error); }
  }

  async adminDelete(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const institution = await institutionService.deleteForAdmin(String(req.params.id));
      await auditService.logRequest(req, { userId: req.user!.userId, action: 'delete_institution', entity: 'institution', entityId: institution.id, description: `Archivage de l’établissement ${institution.name}` });
      res.json({ success: true, data: institution });
    } catch (error) { next(error); }
  }

  async getAll(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const filters = req.query as { type?: string; city?: string; region?: string };
      const institutions = await institutionService.getAll(filters);
      res.json({ success: true, data: institutions });
    } catch (error) { next(error); }
  }

  async getById(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const institution = await institutionService.getById(req.params.id as string);
      res.json({ success: true, data: institution });
    } catch (error) { next(error); }
  }

  async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const institution = await institutionService.create(req.body);
      res.status(201).json({ success: true, data: institution });
    } catch (error) { next(error); }
  }

  async createDoctor(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      const result = await institutionService.createDoctor(req.user!.userId, req.body);
      await auditService.logRequest(req, {
        userId: req.user!.userId,
        institutionId: result.institutionId,
        action: 'create_doctor',
        entity: 'doctor',
        entityId: result.doctor.id,
        description: `Création du compte médecin Dr ${result.doctor.firstName} ${result.doctor.lastName}`,
        metadata: { specialty: result.doctor.specialty },
      });
      res.status(201).json({ 
        success: true, 
        data: result.doctor,
        credentials: result.credentials,
        message: 'Doctor account created successfully. Please save the temporary password and share it with the doctor.'
      });
    } catch (error) { next(error); }
  }

  async getDoctors(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    try {
      // Get institution ID from the authenticated user
      const user = await prisma.user.findUnique({
        where: { id: req.user!.userId },
        include: { createdInstitutions: true }
      });

      if (!user || !user.createdInstitutions || user.createdInstitutions.length === 0) {
        return res.json({ success: true, data: [] });
      }

      const institutionId = user.createdInstitutions[0].id;
      const doctors = await institutionService.getDoctorsByInstitution(institutionId);
      res.json({ success: true, data: doctors });
    } catch (error) { next(error); }
  }
}
