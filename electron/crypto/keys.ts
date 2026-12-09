import crypto from 'crypto';

export interface KeyPair {
  publicKeyHex: string;
  privateKeyHex: string;
}

export function generateKeyPair(): KeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pubDer = publicKey.export({ type: 'spki', format: 'der' });
  const privDer = privateKey.export({ type: 'pkcs8', format: 'der' });

  return {
    publicKeyHex: pubDer.toString('hex'),
    privateKeyHex: privDer.toString('hex'),
  };
}

export function canonicalizePayload(payload: Record<string, unknown>): string {
  const sortedKeys = Object.keys(payload)
    .filter((key) => key !== 'signature')
    .sort();

  const cleanObj: Record<string, unknown> = {};
  for (const key of sortedKeys) {
    cleanObj[key] = payload[key];
  }
  return JSON.stringify(cleanObj);
}

export function signData(payload: Record<string, unknown>, privateKeyHex: string): string {
  const message = Buffer.from(canonicalizePayload(payload), 'utf-8');
  const privateKey = crypto.createPrivateKey({
    key: Buffer.from(privateKeyHex, 'hex'),
    format: 'der',
    type: 'pkcs8',
  });
  return crypto.sign(null, message, privateKey).toString('hex');
}

export function verifySignature(
  payload: Record<string, unknown>,
  signatureHex: string,
  publicKeyHex: string
): boolean {
  try {
    const message = Buffer.from(canonicalizePayload(payload), 'utf-8');
    const publicKey = crypto.createPublicKey({
      key: Buffer.from(publicKeyHex, 'hex'),
      format: 'der',
      type: 'spki',
    });
    return crypto.verify(null, message, publicKey, Buffer.from(signatureHex, 'hex'));
  } catch {
    return false;
  }
}

export function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf-8').digest('hex');
}

export function generateNetworkSecret(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function encryptPacket(plainText: string, secretHex: string): string {
  const key = Buffer.from(secretHex, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf-8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptPacket(cipherLine: string, secretHex: string): string | null {
  try {
    const parts = cipherLine.trim().split(':');
    const ivHex = parts.at(0);
    const tagHex = parts.at(1);
    const dataHex = parts.at(2);
    if (!ivHex || !tagHex || !dataHex) return null;

    const key = Buffer.from(secretHex, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf-8');
  } catch {
    return null;
  }
}
export function derivePasswordKey(password: string, saltHex: string): {
  hashHex: string;
  encryptionKeyHex: string;
} {
  const derived = crypto.pbkdf2Sync(password, Buffer.from(saltHex, 'hex'), 100000, 64, 'sha512');
  return {
    hashHex: derived.subarray(0, 32).toString('hex'),
    encryptionKeyHex: derived.subarray(32, 64).toString('hex'),
  };
}

export function createPasswordCredentials(password: string): {
  saltHex: string;
  hashHex: string;
  encryptionKeyHex: string;
} {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const { hashHex, encryptionKeyHex } = derivePasswordKey(password, saltHex);
  return { saltHex, hashHex, encryptionKeyHex };
}

export function protectPrivateKeyWithPassword(
  privateKeyHex: string,
  encryptionKeyHex: string
): string {
  return encryptPacket(privateKeyHex, encryptionKeyHex);
}

export function unlockPrivateKeyWithPassword(
  encryptedPrivateKey: string,
  password: string,
  saltHex: string,
  expectedHashHex: string
): string | null {
  const { hashHex, encryptionKeyHex } = derivePasswordKey(password, saltHex);
  if (hashHex !== expectedHashHex) return null;
  return decryptPacket(encryptedPrivateKey, encryptionKeyHex);
}
