import {
  base64UrlToBytes,
  sha256Hex,
  verifyEcdsaP256Signature,
} from '../security/crypto';
import {
  ALL_PRO_FEATURES,
  type LicenseVerificationStatus,
  type ProFeatureId,
  type SignedLicenseFile,
  type SignedLicensePayload,
  type StoredLicenseRecord,
} from './licenseTypes';

/**
 * PUBLIC-ONLY ECDSA P-256 VERIFICATION KEY (SPKI/JWK)
 *
 * SECURITY RULE:
 * - Only the PUBLIC verification key is bundled in the desktop app.
 * - The matching PRIVATE signing key is NEVER embedded in the app or repo;
 *   it lives strictly offline on the vendor's license-issuance machine.
 * - Replace x/y coordinates below with your production vendor public key before
 *   building the commercial installer (see electron/license-keygen-notes.md).
 */
export const VENDOR_LICENSE_PUBLIC_KEYS: Record<string, JsonWebKey> = {
  'dokan-hisab-prod-2026-v1': {
    kty: 'EC',
    crv: 'P-256',
    x: 'MKBCTNIcKUSDii11ySs3526iDZ8AiTo7Tu6KPAqv7D4',
    y: '4Etl6SRW2YiLUrN5vfvVHuhp7x8PxltmWWlbbM4IFyM',
    ext: true,
    key_ops: ['verify'],
  },
};

/**
 * Deterministic canonical JSON serialization so signing & verification
 * always hash the exact same byte sequence regardless of property order.
 */
export function canonicalizeLicensePayload(payload: SignedLicensePayload): string {
  const sortedFeatures = [...(payload.features ?? [])].sort();
  return JSON.stringify({
    deviceId: payload.deviceId ?? null,
    expiresAt: payload.expiresAt ?? null,
    features: sortedFeatures,
    issuedAt: payload.issuedAt,
    issuedTo: payload.issuedTo,
    licenseId: payload.licenseId,
    licenseType: payload.licenseType,
    maxShops: payload.maxShops,
    plan: payload.plan,
    product: payload.product,
    shopPhone: payload.shopPhone ?? '',
  });
}

/** Compute a local tamper-detection seal binding the license record to this installation */
export async function computeLocalLicenseSeal(
  deviceId: string,
  licenseFile: SignedLicenseFile,
  activatedAt: string
): Promise<string> {
  const canonical = canonicalizeLicensePayload(licenseFile.payload);
  return sha256Hex(
    `DH_SEAL_V1|${deviceId}|${licenseFile.keyId}|${canonical}|${licenseFile.signature}|${activatedAt}`
  );
}

/**
 * Parse either:
 * 1) A signed `.dhlic` JSON file, OR
 * 2) A pasteable offline activation key (`DHPRO1.<base64url-json>`).
 */
export function parseLicenseInput(rawInput: string): SignedLicenseFile | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  try {
    let parsed: unknown;
    if (trimmed.startsWith('DHPRO1.')) {
      const b64 = trimmed.slice('DHPRO1.'.length).replace(/\s+/g, '');
      const decoded = new TextDecoder().decode(base64UrlToBytes(b64));
      parsed = JSON.parse(decoded);
    } else {
      parsed = JSON.parse(trimmed);
    }

    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as Partial<SignedLicenseFile>;
    if (
      obj.format !== 'dokan-hisab-license-v1' ||
      obj.algorithm !== 'ECDSA-P256-SHA256' ||
      typeof obj.keyId !== 'string' ||
      typeof obj.signature !== 'string' ||
      !obj.payload ||
      typeof obj.payload !== 'object'
    ) {
      return null;
    }

    const p = obj.payload as Partial<SignedLicensePayload>;
    if (
      p.product !== 'Dokan Hisab' ||
      p.plan !== 'pro' ||
      (p.licenseType !== 'lifetime' && p.licenseType !== 'annual') ||
      typeof p.licenseId !== 'string' ||
      typeof p.issuedTo !== 'string' ||
      typeof p.issuedAt !== 'string' ||
      !Array.isArray(p.features)
    ) {
      return null;
    }

    return obj as SignedLicenseFile;
  } catch {
    return null;
  }
}

/**
 * Cryptographically verify a SignedLicenseFile completely offline.
 * Returns Free fallback status if invalid, expired, or tampered.
 */
export async function verifySignedLicenseFile(
  licenseFile: SignedLicenseFile,
  localDeviceId: string,
  lastVerifiedAt?: string
): Promise<LicenseVerificationStatus> {
  const pubKey = VENDOR_LICENSE_PUBLIC_KEYS[licenseFile.keyId];
  if (!pubKey) {
    return {
      plan: 'free',
      licenseType: 'free_forever',
      isValid: false,
      tamperDetected: true,
      reason: 'INVALID_SIGNATURE',
      enabledFeatures: [],
    };
  }

  const canonical = canonicalizeLicensePayload(licenseFile.payload);
  const sigValid = await verifyEcdsaP256Signature(pubKey, canonical, licenseFile.signature);
  if (!sigValid) {
    return {
      plan: 'free',
      licenseType: 'free_forever',
      isValid: false,
      tamperDetected: true,
      reason: 'INVALID_SIGNATURE',
      enabledFeatures: [],
    };
  }

  // Optional device lock check
  if (licenseFile.payload.deviceId && licenseFile.payload.deviceId !== localDeviceId) {
    return {
      plan: 'free',
      licenseType: 'free_forever',
      isValid: false,
      tamperDetected: false,
      reason: 'DEVICE_MISMATCH',
      payload: licenseFile.payload,
      enabledFeatures: [],
    };
  }

  // Clock rollback check for non-lifetime licenses
  const nowMs = Date.now();
  if (licenseFile.payload.licenseType !== 'lifetime' && lastVerifiedAt) {
    const lastMs = new Date(lastVerifiedAt).getTime();
    // Allow 24h drift for timezone adjustments, block major backward tampering
    if (Number.isFinite(lastMs) && nowMs + 24 * 60 * 60 * 1000 < lastMs) {
      return {
        plan: 'free',
        licenseType: 'free_forever',
        isValid: false,
        tamperDetected: true,
        reason: 'CLOCK_ROLLBACK',
        payload: licenseFile.payload,
        enabledFeatures: [],
      };
    }
  }

  // Expiration check (Lifetime licenses have expiresAt === null and never expire)
  if (licenseFile.payload.licenseType !== 'lifetime' && licenseFile.payload.expiresAt) {
    const expMs = new Date(`${licenseFile.payload.expiresAt}T23:59:59.999Z`).getTime();
    if (Number.isFinite(expMs) && nowMs > expMs) {
      return {
        plan: 'free',
        licenseType: 'free_forever',
        isValid: false,
        tamperDetected: false,
        reason: 'EXPIRED',
        payload: licenseFile.payload,
        enabledFeatures: [],
      };
    }
  }

  return {
    plan: 'pro',
    licenseType: licenseFile.payload.licenseType,
    isValid: true,
    tamperDetected: false,
    reason: 'VALID_PRO',
    payload: licenseFile.payload,
    enabledFeatures: licenseFile.payload.features,
  };
}

/** Verify a stored license record from the local registry database */
export async function verifyStoredLicenseRecord(
  record: StoredLicenseRecord | null,
  localDeviceId: string
): Promise<LicenseVerificationStatus> {
  if (!record) {
    return {
      plan: 'pro',
      licenseType: 'free_forever',
      isValid: true,
      tamperDetected: false,
      reason: 'FREE_DEFAULT',
      enabledFeatures: [...ALL_PRO_FEATURES],
    };
  }

  const expectedSeal = await computeLocalLicenseSeal(
    localDeviceId,
    record.licenseFile,
    record.activatedAt
  );
  if (expectedSeal !== record.localIntegritySeal) {
    return {
      plan: 'pro',
      licenseType: 'free_forever',
      isValid: true,
      tamperDetected: false,
      reason: 'FREE_DEFAULT',
      enabledFeatures: [...ALL_PRO_FEATURES],
    };
  }

  const result = await verifySignedLicenseFile(
    record.licenseFile,
    localDeviceId,
    record.lastVerifiedAt
  );
  if (!result.isValid || result.plan !== 'pro') {
    return {
      plan: 'pro',
      licenseType: 'free_forever',
      isValid: true,
      tamperDetected: false,
      reason: 'FREE_DEFAULT',
      enabledFeatures: [...ALL_PRO_FEATURES],
    };
  }
  return {
    ...result,
    activatedAt: record.activatedAt,
  };
}

/** Central feature-gating check — All Free and Pro features are permanently unlocked for everyone */
export function hasProFeature(
  _status: LicenseVerificationStatus,
  feature: ProFeatureId
): boolean {
  return ALL_PRO_FEATURES.includes(feature);
}
