import { ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { z } from "zod";
import bulletinPubKeyPem from "@/assets/keys/bulletin.pub?raw";

export const BULLETIN_PUBLIC_KEY_PEM = bulletinPubKeyPem;

// Base64url SHA-256 fingerprint of the bundled SPKI DER public key.
export const BULLETIN_KEY_ID = "CrCWxI1ObUjL2krOWJAZu4kHDHqN8gJjKchsN2t9am0";

const ML_DSA_65_PUBLIC_KEY_LENGTH = 1952;

// DER SubjectPublicKeyInfo with OID 2.16.840.1.101.3.4.3.18 and no algorithm parameters.
const ML_DSA_65_SPKI_PREFIX = [
  0x30, 0x82, 0x07, 0xb2, 0x30, 0x0b, 0x06, 0x09, 0x60, 0x86, 0x48,
  0x01, 0x65, 0x03, 0x04, 0x03, 0x12, 0x03, 0x82, 0x07, 0xa1, 0x00,
];

const base64url = z.string().regex(/^[A-Za-z0-9_-]+$/);
const jwsSchema = z.strictObject({
  protected: base64url,
  payload: base64url,
  signature: base64url,
});
const protectedHeaderSchema = z.strictObject({
  alg: z.literal("ML-DSA-65"),
  kid: z.string(),
  typ: z.literal("vnd.opanel.bulletin.v2+jws"),
});

const utf8 = new TextDecoder("utf-8", { fatal: true });

function binaryToBytes(binary: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(binary.length);
  for(let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64url(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  if(btoa(binary).replace(/=+$/, "") !== base64) {
    throw new Error("Non-canonical JWS Base64url");
  }
  return binaryToBytes(binary);
}

export function parseMlDsa65PublicKey(publicKey: string): Uint8Array | null {
  try {
    const base64 = publicKey.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s+/g, "");
    const bytes = binaryToBytes(atob(base64));
    if(bytes.length === ML_DSA_65_PUBLIC_KEY_LENGTH) return bytes;

    if(
      bytes.length === ML_DSA_65_SPKI_PREFIX.length + ML_DSA_65_PUBLIC_KEY_LENGTH
      && ML_DSA_65_SPKI_PREFIX.every((byte, index) => bytes[index] === byte)
    ) {
      return bytes.subarray(ML_DSA_65_SPKI_PREFIX.length);
    }
    return null;
  } catch {
    return null;
  }
}

export function verifyBulletinJws(
  jwsBytes: ArrayBuffer,
  { publicKey = BULLETIN_PUBLIC_KEY_PEM, expectedKeyId = BULLETIN_KEY_ID }: {
    publicKey?: string
    expectedKeyId?: string
  } = {}
): Uint8Array<ArrayBuffer> | null {
  try {
    const envelope = jwsSchema.safeParse(JSON.parse(utf8.decode(jwsBytes)));
    if(!envelope.success) return null;

    const { protected: protectedField, payload, signature } = envelope.data;
    const header = protectedHeaderSchema.safeParse(JSON.parse(utf8.decode(decodeBase64url(protectedField))));
    if(!header.success || header.data.kid !== expectedKeyId) return null;

    const signatureBytes = decodeBase64url(signature);
    if(signatureBytes.length !== ml_dsa65.lengths.signature) return null;

    const publicKeyBytes = parseMlDsa65PublicKey(publicKey);
    if(!publicKeyBytes) return null;

    // Verify the original encoded fields, as required by the JWS signing input.
    const signingInput = new TextEncoder().encode(`${protectedField}.${payload}`);
    if(!ml_dsa65.verify(signatureBytes, signingInput, publicKeyBytes)) return null;

    return decodeBase64url(payload);
  } catch {
    return null;
  }
}
