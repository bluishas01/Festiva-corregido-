# FESTIVA 1.0 — Especificación de Seguridad (Phase 0 TDD)

## 1. Invariantes de Datos (The Eight Pillars)

1. **Aislamiento de PII (Pilar 6)**: `/users/{userId}` y `/notifications/{notifId}` contienen datos personales y solo pueden ser leídos/escritos por su propietario (`request.auth.uid == userId`) o un administrador verificado.
2. **Puerta Maestra Relacional y Sin `get()` en `list` (Pilares 1 y 8)**: Todas las subcolecciones de eventos (`/events/{eventId}/tasks`, `/expenses`, `/guests`, `/tables`) validan el propietario del evento padre mediante `get()` en `create` y almacenan `ownerId` inmutable para permitir consultas `list` seguras sin lecturas O(n).
3. **Anti-Escalamiento de Privilegios (Pilares 2 y 4)**: Ningún usuario puede auto-asignarse rol de administrador en `/users`, destacar su propio perfil (`isFeatured: true`) ni reactivar un perfil suspendido/rechazado en `/providers`. Solo un administrador verificado (`email_verified == true` + registro en `/admins` o correo maestro) puede suspender/rechazar/destacar proveedores, moderar reseñas/fotos o gestionar categorías.
4. **Integridad Temporal y Documental (Pilar 4.13)**: Todos los `createdAt` y `updatedAt` deben coincidir estrictamente con `request.time` del servidor; los IDs de documento cumplen `^[a-zA-Z0-9_\-]+$` con longitud máxima de 128 caracteres.
5. **Bloqueo de Estados Terminales**: Eventos `completed`/`cancelled`, cotizaciones `rejected`/`cancelled`, y reportes `resolved`/`dismissed` quedan bloqueados ante ediciones de usuarios no administradores.
6. **Validación de Esquema en Updates**: Todo bloque `allow update` inicia con `isValid[Entity](incoming())` y valida llaves modificadas con `affectedKeys().hasOnly(...)`.

## 2. "Dirty Dozen" Payloads (Pruebas de Rechazo Obligatorio)

1. **Shadow Field Injection on User**: Crear `/users/u1` incluyendo `isAdmin: true` -> Rechazado por `hasOnly`.
2. **Email Spoofing**: Intentar acción administrativa con `email: 'lift884@gmail.com'` y `email_verified: false` -> Rechazado por `isVerifiedUser()`.
3. **Self-Featuring / Un-Suspend Provider**: Crear `/providers/p1` con `isFeatured: true` o `approvalStatus: 'suspended'` o intentar cambiar `approvalStatus` propio en update -> Rechazado.
4. **ID Poisoning**: Escribir `/events/../../evil` o ID > 128 caracteres -> Rechazado por `isValidId()`.
5. **Orphan Subcollection Write**: Crear tarea en `/events/no-existe/tasks/t1` -> Rechazado por `exists()` / `get()` en el padre.
6. **Cross-Owner Event Hijack**: Crear gasto en `/events/ev1/expenses/ex1` perteneciente a otro usuario -> Rechazado por Master Gate.
7. **Timestamp Forgery**: Crear evento con `createdAt` en el pasado en lugar de `request.time` -> Rechazado.
8. **Blanket User Scrape**: Listar `/users` como usuario autenticado normal -> Rechazado (sin `allow list` abierto).
9. **Terminal Quote Tampering**: Cambiar estado de cotización `rejected` a `hired` -> Rechazado por Terminal State Locking.
10. **Client Hijacking Provider Proposal**: Cliente intenta escribir `proposedAmount` en una cotización `requested` -> Rechazado por Action-Based Update.
11. **Oversized Array / Denial of Wallet**: Proveedor intenta guardar > 20 servicios o string > 1500 caracteres -> Rechazado por límites estrictos.
12. **Public RSVP Scraping**: Visitante anónimo intenta `list` en `/invitations/inv1/rsvps` -> Rechazado (solo `create` público; lectura exclusiva para dueño).

## 3. Contratos Digitales FESTIVA (Colecciones Inmutables y Privacidad)

7. **Aislamiento de Partes en Contratos**: Solo el cliente (`clientId == request.auth.uid`), el proveedor propietario (`providerOwnerId == request.auth.uid`) o un administrador verificado pueden leer (`get`/`list`) documentos de `contracts`, `contractVersions`, `contractAcceptances` y `contractEvents`.
8. **Inmutabilidad Post-Primera Aceptación**: Una vez que `clientAcceptedVersion == currentVersion` o `providerAcceptedVersion == currentVersion` (o `status in ['formalized', 'completed', 'cancelled']`), queda prohibido alterar condiciones comerciales o el `currentSha256` en la misma versión; cualquier cambio requiere emitir `currentVersion + 1` con reinicio obligatorio de `clientAcceptedVersion = 0` y `providerAcceptedVersion = 0`.
9. **Colecciones Append-Only**: `contractVersions`, `contractAcceptances` y `contractEvents` prohíben `update` y `delete` (`allow update, delete: if false`). Cada aceptación exige `checkboxConfirmed == true`, `expressConsentConfirmed == true`, coincidencia exacta de `documentSha256` con la versión vigente y `acceptedAt == request.time`.
10. **Comisión Comercial Fija (10%)**: `commissionRate` debe ser exactamente `0.10` en creación y enmiendas, y el modelo dividido de cancelación registra montos separados para cliente, proveedor y plataforma.

### Casos Adicionales "Dirty Dozen" de Contratos

13. **Cross-User Contract Read**: Un tercero autenticado intenta leer `/contracts/{contractId}` donde no es ni `clientId` ni `providerOwnerId` -> Rechazado.
14. **Post-Acceptance Document Tampering**: Cliente o proveedor intenta editar `totalAmount`, `serviceDescription` o `currentSha256` sin incrementar `currentVersion` tras la primera aceptación -> Rechazado.
15. **Acceptance Forgery / Impersonation**: Cliente intenta crear un `contractAcceptances` con `partyRole: 'provider'` o `acceptedByUid != request.auth.uid` -> Rechazado.
16. **Acceptance Record Tampering**: Usuario intenta actualizar o borrar un registro en `/contractAcceptances` o `/contractVersions` -> Rechazado (`if false`).
17. **Commission Rate Tampering**: Usuario intenta crear o modificar contrato con `commissionRate != 0.10` -> Rechazado.
18. **Unchecked Acceptance**: Usuario intenta registrar aceptación con `checkboxConfirmed: false` o `documentSha256` distinto al del contrato vigente -> Rechazado.


## FESTIVA role and account separation updates

- New user documents accept only `accountType: 'client'` or `accountType: 'provider'`.
- `accountType` is immutable in self-service profile updates. Legacy `both` documents remain readable during controlled migration, but cannot be created as new accounts.
- Administrative authorization is based on verified Firebase Auth custom claims: `admin: true` or `super_admin: true`. Broad list operations and super-administrator management require `super_admin: true`.
- Do not deploy the updated rules until the initial super administrator has been assigned with `scripts/grant-super-admin.mjs`.
