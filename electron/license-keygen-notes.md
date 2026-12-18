# Dokan Hisab — Offline Pro License Signing & Windows Installer Guide

## 1. Zero Private Keys in the Desktop App
Dokan Hisab verifies Pro licenses offline using **ECDSA P-256 (SHA-256)**.
- **Public Key (`VENDOR_LICENSE_PUBLIC_KEYS`)**: Bundled in `src/licensing/licenseService.ts`. Safe to distribute in every Windows installer.
- **Private Signing Key**: Generated once and stored **strictly offline** on your vendor machine (never committed to git, never bundled inside the Electron installer).

## 2. Generating Your Vendor ECDSA P-256 Keypair (Offline Node.js)
Run this once on your secure vendor computer:

```js
// generate-vendor-keypair.mjs (run ONLY on your private vendor machine)
import { webcrypto } from 'node:crypto';
const { publicKey, privateKey } = await webcrypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify']
);
console.log('PUBLIC JWK (paste into src/licensing/licenseService.ts):');
console.log(JSON.stringify(await webcrypto.subtle.exportKey('jwk', publicKey), null, 2));
console.log('PRIVATE JWK (KEEP SECRET OFFLINE — NEVER COMMIT):');
console.log(JSON.stringify(await webcrypto.subtle.exportKey('jwk', privateKey), null, 2));
```

## 3. Issuing a Signed Pro License (.dhlic or DHPRO1 Key)
Sign the canonical JSON string returned by `canonicalizeLicensePayload(payload)` with your offline private key using ECDSA P-256 + SHA-256, Base64URL-encode the 64-byte IEEE P1363 signature, and distribute either:
- A `.dhlic` JSON file matching `SignedLicenseFile`, or
- A pasteable `DHPRO1.<base64url(JSON.stringify(licenseFile))>` key.

Set `"licenseType": "lifetime"` and `"expiresAt": null` for permanent Lifetime licenses.

## 4. Building the Windows 10 / 11 Installer (`Dokan Hisab Setup.exe`)
1. Run `npm run build` to generate the offline Vite bundle in `dist/`.
2. Compile Electron TypeScript files (`electron/main.ts`, `electron/preload.ts`, `electron/sqlite-migrations.ts`) to `electron/dist/`.
3. Run `npx electron-builder --win --config electron-builder.yml`.
4. Output installer: `release/Dokan Hisab Setup.exe` (Windows 10 & Windows 11, zero cloud dependencies).
