import dotenv from 'dotenv';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import fs from 'fs';
import path from 'path';

dotenv.config();

const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
let firebaseProjectId = '';
if (fs.existsSync(configPath)) {
  const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (raw.projectId && raw.projectId !== 'remixed-project-id') {
    firebaseProjectId = raw.projectId;
  }
}

const adminApp = firebaseProjectId
  ? (getApps().length ? getApp() : initializeApp({ projectId: firebaseProjectId }))
  : null;

const adminAuth = adminApp ? getAuth(adminApp) : null;
const db = adminApp ? getFirestore(adminApp) : null;

async function runBootstrap() {
  const bootstrapEmail = (process.env.BOOTSTRAP_ADMIN_EMAIL || 'lift884@gmail.com').trim().toLowerCase();
  console.log(`[FESTIVA BOOTSTRAP] Iniciando verificación para super_admin: ${bootstrapEmail}`);

  if (!adminAuth || !db) {
    console.error('[FESTIVA BOOTSTRAP ERROR] Firebase Admin SDK no está configurado.');
    process.exit(1);
  }

  // 1. Check if bootstrap is already locked or any admin exists
  const configDoc = await db.collection('systemConfig').doc('bootstrap').get();
  if (configDoc.exists && configDoc.data()?.locked === true) {
    console.error('[FESTIVA BOOTSTRAP ERROR] El sistema ya está bloqueado. El bootstrap ya fue completado.');
    process.exit(1);
  }

  const existingAdmins = await db.collection('admins').limit(1).get();
  if (!existingAdmins.empty) {
    await db.collection('systemConfig').doc('bootstrap').set({ locked: true }, { merge: true });
    console.error('[FESTIVA BOOTSTRAP ERROR] Ya existen administradores registrados en Firestore. Bootstrap cerrado permanentemente.');
    process.exit(1);
  }

  // 2. Verify target user exists and has verified email
  try {
    const userRecord = await adminAuth.getUserByEmail(bootstrapEmail);
    if (!userRecord.emailVerified) {
      console.error(`[FESTIVA BOOTSTRAP ERROR] La cuenta ${bootstrapEmail} existe pero su correo NO está verificado.`);
      process.exit(1);
    }

    // 3. Assign super_admin claim
    await adminAuth.setCustomUserClaims(userRecord.uid, { super_admin: true, admin: true });

    // 4. Create admin record and lock bootstrap permanently
    await db.collection('admins').doc(userRecord.uid).set({
      uid: userRecord.uid,
      email: userRecord.email,
      grantedBy: 'server_cli_bootstrap',
      createdAt: new Date(),
    }, { merge: true });

    await db.collection('systemConfig').doc('bootstrap').set({
      locked: true,
      initializedByEmail: bootstrapEmail,
      initializedAt: new Date(),
    }, { merge: true });

    // 5. Log operation in adminLogs
    await db.collection('adminLogs').add({
      adminUid: userRecord.uid,
      adminEmail: bootstrapEmail,
      action: 'BOOTSTRAP_SUPER_ADMIN_SUCCESS',
      details: 'Primer super_admin inicializado exitosamente mediante script CLI del servidor',
      createdAt: new Date(),
    });

    console.log(`[FESTIVA BOOTSTRAP EXITO] ¡super_admin asignado correctamente a ${bootstrapEmail} (UID: ${userRecord.uid})! Bootstrap permanentemente bloqueado.`);
    process.exit(0);
  } catch (err) {
    console.error('[FESTIVA BOOTSTRAP ERROR] No se pudo encontrar el usuario o completar la operación:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}

runBootstrap();
