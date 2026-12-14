import '../register-aliases';
import prisma from '@shared/database/prisma';
import { hashPassword } from '@shared/utils/password';
import { normalizeCameroonPhone } from '@shared/utils/phone';

const LOCK_KEY = 'tosumo-initial-superadmin-bootstrap';

async function main() {
  const email = process.env.BOOTSTRAP_SUPERADMIN_EMAIL?.trim().toLowerCase();
  const phone = normalizeCameroonPhone(process.env.BOOTSTRAP_SUPERADMIN_PHONE ?? '');
  const password = process.env.BOOTSTRAP_SUPERADMIN_PASSWORD ?? '';

  if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error('BOOTSTRAP_SUPERADMIN_EMAIL must be a valid email address.');
  }
  if (!phone) {
    throw new Error('BOOTSTRAP_SUPERADMIN_PHONE must be a valid Cameroon phone number.');
  }
  if (password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('BOOTSTRAP_SUPERADMIN_PASSWORD must be at least 12 characters and contain uppercase, lowercase and numeric characters.');
  }

  const user = await prisma.$transaction(async (tx) => {
    // Serialize concurrent bootstrap attempts so only one can create the first system admin.
    await tx.$queryRaw`
      WITH lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(hashtext(${LOCK_KEY})::bigint)
      )
      SELECT true AS locked FROM lock
    `;

    const existingAdmin = await tx.user.findFirst({
      where: { role: { in: ['admin', 'superadmin'] }, deletedAt: null },
      select: { id: true },
    });
    if (existingAdmin) {
      throw new Error('A system administrator already exists; bootstrap is disabled.');
    }

    return tx.user.create({
      data: {
        email,
        phone,
        passwordHash: await hashPassword(password),
        role: 'superadmin',
        isActive: true,
        isDemoAccount: false,
      },
      select: { id: true, role: true },
    });
  });

  console.log(`Created initial ${user.role} account (${user.id}). You can now sign in to the admin panel.`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Superadmin bootstrap failed.');
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
