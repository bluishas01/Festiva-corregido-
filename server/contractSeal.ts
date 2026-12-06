import crypto from 'crypto';

export const MIN_CONTRACT_SEAL_SECRET_LENGTH = 32;

const KNOWN_PLACEHOLDER_PATTERNS = [
  'MY_CONTRACT_SEAL_SECRET',
  'CONTRACT_SEAL_SECRET',
  'CHANGE_ME',
  'CHANGEME',
  'PLACEHOLDER',
  'REPLACE_ME',
  'YOUR_SECRET',
  'SECRET_KEY',
  'DEFAULT_SECRET',
];

let cachedEphemeralDevSecret: string | null = null;
let loggedDevWarning = false;

export interface ContractSealKeyConfig {
  activeSecret: string;
  previousSecrets: string[];
  isEphemeral: boolean;
}

export interface ContractHmacVerificationResult {
  valid: boolean;
  matchedCurrentKey: boolean;
  matchedPreviousKey: boolean;
  matchedKeyIndex: number | null;
}

export function isWeakOrPlaceholderSecret(secret: string): boolean {
  const trimmed = secret.trim();
  if (trimmed.length < MIN_CONTRACT_SEAL_SECRET_LENGTH) {
    return true;
  }

  const upper = trimmed.toUpperCase();
  if (KNOWN_PLACEHOLDER_PATTERNS.some((pattern) => upper.includes(pattern))) {
    return true;
  }

  // Reject trivial repeated characters / ultra-low character diversity
  if (new Set(trimmed).size < 8) {
    return true;
  }

  return false;
}

export function parsePreviousContractSecrets(
  rawPrevious: string | undefined,
  activeSecret: string,
  strictValidation: boolean
): string[] {
  if (!rawPrevious || !rawPrevious.trim()) {
    return [];
  }

  const candidates = rawPrevious
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  const unique: string[] = [];
  for (const candidate of candidates) {
    if (candidate === activeSecret || unique.includes(candidate)) {
      continue;
    }
    if (isWeakOrPlaceholderSecret(candidate)) {
      if (strictValidation) {
        throw new Error(
          `[FESTIVA SECURITY] Error de arranque en producción: uno de los secretos históricos en CONTRACT_SEAL_PREVIOUS_SECRETS es inválido o menor a ${MIN_CONTRACT_SEAL_SECRET_LENGTH} caracteres. Verifica los secretos retirados en Secret Manager.`
        );
      }
      continue;
    }
    unique.push(candidate);
  }

  return unique;
}

export function resolveContractSealConfig(
  env: Record<string, string | undefined> = process.env
): ContractSealKeyConfig {
  const isProduction = env.NODE_ENV === 'production';
  const rawActive = env.CONTRACT_SEAL_SECRET?.trim() || '';

  if (isProduction) {
    if (!rawActive) {
      throw new Error(
        `[FESTIVA SECURITY] Error de arranque en producción: falta la variable de entorno CONTRACT_SEAL_SECRET. Configura un secreto aleatorio persistente (>= ${MIN_CONTRACT_SEAL_SECRET_LENGTH} caracteres, ej. 'openssl rand -hex 32') en Google Cloud Secret Manager y móntalo en el servicio antes de iniciar.`
      );
    }

    if (isWeakOrPlaceholderSecret(rawActive)) {
      throw new Error(
        `[FESTIVA SECURITY] Error de arranque en producción: CONTRACT_SEAL_SECRET no cumple con la entropía o longitud mínima (${MIN_CONTRACT_SEAL_SECRET_LENGTH} caracteres aleatorios, distinto a valores de ejemplo). Genera un nuevo secreto en Secret Manager.`
      );
    }

    const previousSecrets = parsePreviousContractSecrets(
      env.CONTRACT_SEAL_PREVIOUS_SECRETS,
      rawActive,
      true
    );

    return {
      activeSecret: rawActive,
      previousSecrets,
      isEphemeral: false,
    };
  }

  if (rawActive && !isWeakOrPlaceholderSecret(rawActive)) {
    const previousSecrets = parsePreviousContractSecrets(
      env.CONTRACT_SEAL_PREVIOUS_SECRETS,
      rawActive,
      false
    );
    return {
      activeSecret: rawActive,
      previousSecrets,
      isEphemeral: false,
    };
  }

  if (!cachedEphemeralDevSecret) {
    cachedEphemeralDevSecret = crypto.randomBytes(32).toString('hex');
  }
  if (!loggedDevWarning && env.NODE_ENV !== 'test') {
    loggedDevWarning = true;
    console.warn(
      `[FESTIVA DEV] CONTRACT_SEAL_SECRET no configurado o menor a ${MIN_CONTRACT_SEAL_SECRET_LENGTH} caracteres; usando clave efímera de desarrollo (solo local, prohibido en producción).`
    );
  }

  const previousSecrets = parsePreviousContractSecrets(
    env.CONTRACT_SEAL_PREVIOUS_SECRETS,
    cachedEphemeralDevSecret,
    false
  );

  return {
    activeSecret: cachedEphemeralDevSecret,
    previousSecrets,
    isEphemeral: true,
  };
}

function timingSafeEqualHex(expectedHex: string, actualHex: string): boolean {
  const normalizedExpected = expectedHex.trim().toLowerCase();
  const normalizedActual = actualHex.trim().toLowerCase();
  if (
    normalizedExpected.length === 0 ||
    normalizedExpected.length !== normalizedActual.length ||
    !/^[0-9a-f]+$/.test(normalizedActual)
  ) {
    return false;
  }

  const expectedBuf = Buffer.from(normalizedExpected, 'hex');
  const actualBuf = Buffer.from(normalizedActual, 'hex');
  if (expectedBuf.length === 0 || expectedBuf.length !== actualBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function computeHmacWithSecret(secret: string, scope: string, payload: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(`${scope}:${payload}`, 'utf8')
    .digest('hex');
}

export function signContractHmacWithConfig(
  config: ContractSealKeyConfig,
  scope: string,
  payload: string
): string {
  return computeHmacWithSecret(config.activeSecret, scope, payload);
}

export function verifyContractHmacWithConfig(
  config: ContractSealKeyConfig,
  scope: string,
  payload: string,
  storedSeal: string
): ContractHmacVerificationResult {
  if (typeof storedSeal !== 'string' || !storedSeal.trim()) {
    return {
      valid: false,
      matchedCurrentKey: false,
      matchedPreviousKey: false,
      matchedKeyIndex: null,
    };
  }

  const expectedCurrent = computeHmacWithSecret(config.activeSecret, scope, payload);
  if (timingSafeEqualHex(expectedCurrent, storedSeal)) {
    return {
      valid: true,
      matchedCurrentKey: true,
      matchedPreviousKey: false,
      matchedKeyIndex: 0,
    };
  }

  for (let i = 0; i < config.previousSecrets.length; i += 1) {
    const candidateExpected = computeHmacWithSecret(config.previousSecrets[i], scope, payload);
    if (timingSafeEqualHex(candidateExpected, storedSeal)) {
      return {
        valid: true,
        matchedCurrentKey: false,
        matchedPreviousKey: true,
        matchedKeyIndex: i + 1,
      };
    }
  }

  return {
    valid: false,
    matchedCurrentKey: false,
    matchedPreviousKey: false,
    matchedKeyIndex: null,
  };
}
