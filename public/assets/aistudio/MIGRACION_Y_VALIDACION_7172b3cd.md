# FESTIVA — Correcciones aplicadas y pasos obligatorios antes de desplegar

## Cambios aplicados en esta copia

- Comisión comercial para nuevas contrataciones: 10% (`0.10`) en el motor de contratos, documentos nuevos, PDF, pantallas y reglas de creación de contratos/versiones.
- Los contratos históricos con tasa `0.07` se siguen aceptando en validadores de esquema y conservan su tasa; no se reescriben ni se recalculan retroactivamente.
- La participación de FESTIVA sobre una penalización retenida por cancelación permanece separada en 7% (`0.07`), con 93% para el proveedor, conforme al modelo de cancelación que ya estaba codificado. No es la comisión comercial del 10% sobre una contratación completada y pagada.
- Nuevos registros solo pueden ser `client` (organizador) o `provider` (proveedor). El tipo de cuenta queda inmutable después del alta.
- Se retiró el selector para convertir una cuenta de organizador en proveedor y la alternancia de entornos desde una cuenta `both`.
- Los documentos antiguos con `accountType: 'both'` se conservan para no perder datos. Requieren migración manual individual: crear/autenticar una cuenta separada y reasignar únicamente los registros comerciales correspondientes tras verificar propiedad y referencias. No se ejecutó ninguna migración de datos.
- La autorización administrativa ahora usa Firebase Auth custom claims (`admin: true` o `super_admin: true`); las operaciones reservadas al superadministrador requieren `super_admin: true`. Se eliminó la dependencia de una dirección de correo fija.
- Se añadió `scripts/grant-super-admin.mjs` para asignar el primer claim de superadministrador con credenciales de Firebase Admin.
- El servidor ya no considera que la mera presencia de una llave de pasarela signifique que Mercado Pago está integrado. Los pagos con tarjeta permanecen deshabilitados hasta que exista creación real de preferencia, webhook firmado y conciliación.
- La generación/validación de sellos de contratos exige `CONTRACT_SEAL_SECRET` persistente de al menos 16 caracteres; ya no usa una clave aleatoria que invalide sellos tras reiniciar el servidor.
- Eslogan unificado: **Todo lo que imaginas, en un solo lugar.**
- Se añadió una prueba automatizada del motor de contratos y cancelaciones.

## Validaciones ejecutadas

- 31 archivos TypeScript/TSX transpilan sin errores de sintaxis.
- Prueba del motor: comisión del 10%, importes de anticipo/saldo, redondeo y desglose de cancelación cuadrado.
- La compilación completa (`tsc --noEmit` y `vite build`) no pudo ejecutarse porque el ZIP no contiene `node_modules` y la instalación de dependencias no terminó en este entorno.
- No se desplegaron reglas ni se modificó Firebase.

## Pasos obligatorios antes de desplegar

1. **Asignar `super_admin` antes de publicar las reglas nuevas.** Configura `GOOGLE_APPLICATION_CREDENTIALS` con una cuenta de servicio autorizada y ejecuta `node scripts/grant-super-admin.mjs <FIREBASE_UID>`. El usuario debe cerrar sesión y volver a entrar. Si se publican las reglas antes de esto, el administrador actual perderá los permisos que dependían del correo fijo.
2. Configurar `CONTRACT_SEAL_SECRET` con una clave persistente y privada (mínimo 16 caracteres). No reutilizar una clave pública ni incluirla en el frontend.
3. Ejecutar `bun install --frozen-lockfile` en el entorno del proyecto, después `bun run lint`, `bun run build` y `bun run test:contract-engine`.
4. Probar reglas en Firebase Emulator antes de publicar `firestore.rules`.
5. Migrar cuentas `both` de una en una, verificando proveedores, publicaciones, cotizaciones, contratos y notificaciones asociados.
6. Completar la integración real de Mercado Pago: crear preferencias, validar firma `x-signature` de Webhooks, consultar el pago directamente a Mercado Pago, hacer idempotencia, registrar estados en servidor y probar reintentos. Hasta entonces, pagos con tarjeta siguen deshabilitados.
7. Completar el flujo de cancelación con solicitud del usuario y autorización administrativa antes de procesar reembolsos. El flujo actual de cancelación todavía necesita esa intervención; no debe considerarse conforme a la política aprobada hasta implementarla.

## No incluido en esta corrección

- No se ejecutó migración de cuentas ni de documentos en Firebase.
- No se implementó ni se activó Mercado Pago.
- No se completó el flujo administrativo de aprobación de reembolsos/cancelaciones.
- No se completó el modelo de permisos granulares de todos los módulos de administración.
- No se desplegó nada a producción.
