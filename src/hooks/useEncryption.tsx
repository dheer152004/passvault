import { createContext, useContext, useState, useCallback, ReactNode } from "react";
import { deriveKey, generateSalt, hashPassword } from "@/lib/crypto";

interface EncryptionContextType {
  encryptionKey: CryptoKey | null;
  isUnlocked: boolean;
  salt: string | null;
  initializeEncryption: (password: string, existingSalt?: string) => Promise<{ salt: string; passwordHash: string }>;
  lockVault: () => void;
}

const EncryptionContext = createContext<EncryptionContextType | null>(null);

const SALT_STORAGE_KEY = 'digilock_encryption_salt';

export function EncryptionProvider({ children }: { children: ReactNode }) {
  const [encryptionKey, setEncryptionKey] = useState<CryptoKey | null>(null);
  const [salt, setSalt] = useState<string | null>(null);

  // Initialize encryption with master password
  const initializeEncryption = useCallback(async (
    password: string,
    existingSalt?: string
  ): Promise<{ salt: string; passwordHash: string }> => {
    try {
      console.group("🔐 [ENCRYPTION DEBUG] Initializing encryption");
      console.log("🔍 Parameters:", {
        password: password ? "[PROVIDED]" : "[MISSING]",
        passwordLength: password?.length || 0,
        existingSalt: existingSalt ? "[PROVIDED]" : "[NOT PROVIDED - will generate new]",
      });

      // Use existing salt or generate new one
      console.log("🔄 Step 1: Salt handling...");
      let encSalt: string;
      if (existingSalt) {
        console.log("♻️ Using existing salt");
        encSalt = existingSalt;
      } else {
        console.log("📝 Generating new salt...");
        encSalt = await generateSalt();
        console.log("✅ Salt generated:", encSalt.substring(0, 8) + "...");
      }
      
      // Derive encryption key from password
      console.log("🔄 Step 2: Deriving encryption key from password...");
      const keyStartTime = performance.now();
      const key = await deriveKey(password, encSalt);
      const keyEndTime = performance.now();
      console.log("✅ Encryption key derived", {
        timeTaken: `${(keyEndTime - keyStartTime).toFixed(2)}ms`,
      });
      
      // Generate password hash for auth verification
      console.log("🔄 Step 3: Generating password hash...");
      const hashStartTime = performance.now();
      const passwordHash = await hashPassword(password, encSalt);
      const hashEndTime = performance.now();
      console.log("✅ Password hash generated", {
        hash: passwordHash.substring(0, 8) + "...",
        timeTaken: `${(hashEndTime - hashStartTime).toFixed(2)}ms`,
      });
      
      // Store in state (memory only, never persisted)
      console.log("🔄 Step 4: Storing in React state and localStorage...");
      setEncryptionKey(key);
      setSalt(encSalt);
      
      // Store salt in localStorage (salt is not secret, just needs to be consistent)
      console.log("💾 Saving salt to localStorage...");
      localStorage.setItem(SALT_STORAGE_KEY, encSalt);
      console.log("✅ Salt saved to localStorage");
      
      console.log("🎉 Encryption initialization completed successfully!");
      console.groupEnd();
      
      return { salt: encSalt, passwordHash };
    } catch (error) {
      console.error("❌ [ENCRYPTION ERROR] Failed to initialize encryption:", error);
      console.error("Error type:", error instanceof Error ? error.name : typeof error);
      console.error("Error message:", error instanceof Error ? error.message : String(error));
      if (error instanceof Error && error.stack) {
        console.error("Stack trace:", error.stack);
      }
      console.groupEnd();
      throw error;
    }
  }, []);

  // Lock vault (clear encryption key from memory)
  const lockVault = useCallback(() => {
    setEncryptionKey(null);
    // Don't clear salt - we need it to derive the key again on unlock
  }, []);

  return (
    <EncryptionContext.Provider
      value={{
        encryptionKey,
        isUnlocked: !!encryptionKey,
        salt,
        initializeEncryption,
        lockVault,
      }}
    >
      {children}
    </EncryptionContext.Provider>
  );
}

export function useEncryption() {
  const context = useContext(EncryptionContext);
  if (!context) {
    throw new Error("useEncryption must be used within an EncryptionProvider");
  }
  return context;
}

// Get stored salt from localStorage
export function getStoredSalt(): string | null {
  return localStorage.getItem(SALT_STORAGE_KEY);
}

// Persist salt for later unlocks
export function setStoredSalt(salt: string) {
  localStorage.setItem(SALT_STORAGE_KEY, salt);
}

