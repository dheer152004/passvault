/**
 * Zero-Knowledge Encryption Utilities
 * 
 * Uses Web Crypto API for:
 * - PBKDF2 key derivation from master password
 * - AES-256-GCM encryption/decryption
 * 
 * The master password never leaves the client. Only encrypted data is stored.
 */

const PBKDF2_ITERATIONS = 600000; // OWASP recommended minimum
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const KEY_LENGTH = 256;

// Convert string to Uint8Array
function stringToBytes(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

// Convert Uint8Array to string
function bytesToString(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

// Convert ArrayBuffer to base64
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

// Convert base64 to Uint8Array
function base64ToBuffer(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// Generate a cryptographic salt
export async function generateSalt(): Promise<string> {
  try {
    console.log("🔐 [CRYPTO DEBUG] Generating salt...");
    const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
    const base64Salt = bufferToBase64(salt.buffer as ArrayBuffer);
    console.log("✅ Salt generated successfully", {
      length: SALT_LENGTH,
      base64: base64Salt.substring(0, 8) + "...",
    });
    return base64Salt;
  } catch (error) {
    console.error("❌ [CRYPTO ERROR] Failed to generate salt:", error);
    throw error;
  }
}

// Derive encryption key from master password using PBKDF2
export async function deriveKey(
  password: string,
  salt: string
): Promise<CryptoKey> {
  try {
    console.log("🔐 [CRYPTO DEBUG] Deriving encryption key...", {
      passwordLength: password.length,
      salt: salt.substring(0, 8) + "...",
      iterations: PBKDF2_ITERATIONS,
    });
    
    const passwordBytes = stringToBytes(password);
    const saltBytes = base64ToBuffer(salt);

    // Import password as key material
    console.log("🔄 Importing password as key material...");
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      passwordBytes.buffer as ArrayBuffer,
      'PBKDF2',
      false,
      ['deriveBits', 'deriveKey']
    );
    console.log("✅ Key material imported");

    // Derive AES-GCM key
    console.log("🔄 Deriving AES-GCM key with PBKDF2...");
    const startTime = performance.now();
    const key = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: saltBytes.buffer as ArrayBuffer,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: KEY_LENGTH },
      false,
      ['encrypt', 'decrypt']
    );
    const endTime = performance.now();
    console.log("✅ AES-GCM key derived successfully", {
      keyLength: KEY_LENGTH,
      timeTaken: `${(endTime - startTime).toFixed(2)}ms`,
    });
    
    return key;
  } catch (error) {
    console.error("❌ [CRYPTO ERROR] Failed to derive key:", error);
    throw error;
  }
}

// Hash password for authentication (separate from encryption key)
export async function hashPassword(password: string, salt: string): Promise<string> {
  try {
    console.log("🔐 [CRYPTO DEBUG] Hashing password...", {
      passwordLength: password.length,
      salt: salt.substring(0, 8) + "...",
    });
    
    const passwordBytes = stringToBytes(password);
    const saltBytes = base64ToBuffer(salt);

    console.log("🔄 Importing password as key material...");
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      passwordBytes.buffer as ArrayBuffer,
      'PBKDF2',
      false,
      ['deriveBits']
    );
    console.log("✅ Key material imported");

    console.log("🔄 Deriving password hash bits...");
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: saltBytes.buffer as ArrayBuffer,
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    
    const hash = bufferToBase64(derivedBits);
    console.log("✅ Password hashed successfully", {
      hash: hash.substring(0, 8) + "...",
    });
    
    return hash;
  } catch (error) {
    console.error("❌ [CRYPTO ERROR] Failed to hash password:", error);
    throw error;
  }
}

// Encrypt plaintext with AES-GCM
export async function encrypt(
  plaintext: string,
  key: CryptoKey
): Promise<string> {
  if (!plaintext) return '';
  
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const plaintextBytes = stringToBytes(plaintext);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    plaintextBytes.buffer as ArrayBuffer
  );

  // Combine IV + ciphertext and encode as base64
  const combined = new Uint8Array(iv.length + ciphertext.byteLength);
  combined.set(iv);
  combined.set(new Uint8Array(ciphertext), iv.length);

  return bufferToBase64(combined.buffer as ArrayBuffer);
}

// Decrypt ciphertext with AES-GCM
export async function decrypt(
  encryptedData: string,
  key: CryptoKey
): Promise<string> {
  if (!encryptedData) return '';
  
  try {
    const combined = base64ToBuffer(encryptedData);
    
    // Extract IV and ciphertext
    const iv = combined.slice(0, IV_LENGTH);
    const ciphertext = combined.slice(IV_LENGTH);

    const plaintextBytes = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext.buffer as ArrayBuffer
    );

    return bytesToString(new Uint8Array(plaintextBytes));
  } catch (error) {
    console.error('Decryption failed:', error);
    return '[Decryption failed]';
  }
}

// Encrypt an object's sensitive fields
export async function encryptObject<T extends object>(
  obj: T,
  key: CryptoKey,
  sensitiveFields: readonly (keyof T)[]
): Promise<T> {
  const encrypted = { ...obj };
  const source = obj as Record<string, unknown>;
  
  for (const field of sensitiveFields) {
    const value = source[field as string];
    if (typeof value === 'string' && value) {
      (encrypted as Record<string, unknown>)[field as string] = await encrypt(value, key);
    }
  }
  
  return encrypted;
}

// Decrypt an object's sensitive fields
export async function decryptObject<T extends object>(
  obj: T,
  key: CryptoKey,
  sensitiveFields: readonly (keyof T)[]
): Promise<T> {
  const decrypted = { ...obj };
  const source = obj as Record<string, unknown>;
  
  for (const field of sensitiveFields) {
    const value = source[field as string];
    if (typeof value === 'string' && value) {
      (decrypted as Record<string, unknown>)[field as string] = await decrypt(value, key);
    }
  }
  
  return decrypted;
}

// Encrypt an array of objects
export async function encryptArray<T extends object>(
  arr: T[],
  key: CryptoKey,
  sensitiveFields: readonly (keyof T)[]
): Promise<T[]> {
  return Promise.all(arr.map(obj => encryptObject(obj, key, sensitiveFields)));
}

// Decrypt an array of objects
export async function decryptArray<T extends object>(
  arr: T[],
  key: CryptoKey,
  sensitiveFields: readonly (keyof T)[]
): Promise<T[]> {
  return Promise.all(arr.map(obj => decryptObject(obj, key, sensitiveFields)));
}
