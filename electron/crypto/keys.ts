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
