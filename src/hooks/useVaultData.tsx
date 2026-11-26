import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";
import { useEncryption } from "./useEncryption";
import { encryptObject, decryptArray, decryptObject } from "@/lib/crypto";
import { SENSITIVE_FIELDS } from "@/lib/sensitiveFields";
import { checkDatabaseConnection } from "@/lib/database";
import { toast } from "sonner";

// Types matching database schema
export interface DbPassword {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  username: string | null;
  password: string;
  url: string | null;
  category: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbNote {
  id: string;
  user_id: string;
  vault_id: string | null;
  title: string;
  content: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbCard {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  card_type: string | null;
  card_number: string;
  cardholder_name: string | null;
  expiry_date: string | null;
  cvv: string | null;
  pin: string | null;
  billing_address: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbAddress {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  full_name: string | null;
  company: string | null;
  street_address: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbTOTP {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  issuer: string | null;
  secret: string;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbIDCard {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  id_type: string | null;
  id_number: string;
  full_name: string | null;
  date_of_birth: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  issuing_authority: string | null;
  country: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbSSHKey {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  key_type: string | null;
  public_key: string | null;
  private_key: string;
  passphrase: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbCryptoWallet {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  wallet_type: string | null;
  wallet_address: string | null;
  private_key: string | null;
  seed_phrase: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbBankAccount {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  bank_name: string | null;
  account_type: string | null;
  account_number: string | null;
  routing_number: string | null;
  iban: string | null;
  swift_bic: string | null;
  branch_name: string | null;
  branch_address: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbSoftwareLicense {
  id: string;
  user_id: string;
  vault_id: string | null;
  name: string;
  software_type: string | null;
  license_key: string;
  email: string | null;
  password: string | null;
  purchase_date: string | null;
  expiry_date: string | null;
  website: string | null;
  notes: string | null;
  is_favorite: boolean | null;
  created_at: string;
  updated_at: string;
}

export interface DbVault {
  id: string;
  user_id: string;
  name: string;
  icon: string | null;
  color: string | null;
  created_at: string;
  updated_at: string;
}

type LocalRecord = {
  id: string;
  user_id: string;
  created_at: string;
  updated_at: string;
};

function readLocalRows<T>(userId: string, table: string): T[] {
  const stored = localStorage.getItem(`digilock_local_vault_${userId}_${table}`);
  if (!stored) return [];

  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed)) {
    throw new Error(`Local ${table} data is invalid`);
  }
  return parsed as T[];
}

function writeLocalRows<T>(userId: string, table: string, rows: T[]) {
  localStorage.setItem(`digilock_local_vault_${userId}_${table}`, JSON.stringify(rows));
}

export function useVaultData() {
  const { user, isAuthenticated } = useAuth();
  const { encryptionKey, isUnlocked } = useEncryption();
  const [isLoading, setIsLoading] = useState(true);
  
  // State for all vault item types
  const [passwords, setPasswords] = useState<DbPassword[]>([]);
  const [notes, setNotes] = useState<DbNote[]>([]);
  const [cards, setCards] = useState<DbCard[]>([]);
  const [addresses, setAddresses] = useState<DbAddress[]>([]);
  const [totps, setTotps] = useState<DbTOTP[]>([]);
  const [idCards, setIdCards] = useState<DbIDCard[]>([]);
  const [sshKeys, setSshKeys] = useState<DbSSHKey[]>([]);
  const [cryptoWallets, setCryptoWallets] = useState<DbCryptoWallet[]>([]);
  const [bankAccounts, setBankAccounts] = useState<DbBankAccount[]>([]);
  const [softwareLicenses, setSoftwareLicenses] = useState<DbSoftwareLicense[]>([]);
  const [vaults, setVaults] = useState<DbVault[]>([]);

  const createLocalRecord = async <T extends LocalRecord>(
    table: string,
    data: Omit<T, keyof LocalRecord>,
    sensitiveFields: readonly (keyof T)[]
  ): Promise<T | null> => {
    if (!user?.id || (sensitiveFields.length > 0 && !encryptionKey)) return null;
    try {
      const encrypted = encryptionKey
        ? await encryptObject(data, encryptionKey, sensitiveFields as readonly (keyof typeof data)[])
        : data;
      const now = new Date().toISOString();
      const record = {
        ...encrypted,
        id: crypto.randomUUID(),
        user_id: user.id,
        created_at: now,
        updated_at: now,
      } as T;
      writeLocalRows(user.id, table, [...readLocalRows<T>(user.id, table), record]);
      return encryptionKey ? await decryptObject(record, encryptionKey, sensitiveFields) : record;
    } catch (error) {
      console.error(`Failed to save local ${table} record:`, error);
      toast.error(`Failed to save ${table.replace(/_/g, " ")} on this device`);
      return null;
    }
  };

  const updateLocalRecord = async <T extends LocalRecord>(
    table: string,
    id: string,
    data: Partial<T>,
    sensitiveFields: readonly (keyof T)[]
  ): Promise<T | null> => {
    if (!user?.id || (sensitiveFields.length > 0 && !encryptionKey)) return null;
    try {
      const encrypted = encryptionKey
        ? await encryptObject<Partial<T>>(data, encryptionKey, sensitiveFields as readonly (keyof Partial<T>)[])
        : data;
      const rows = readLocalRows<T>(user.id, table);
      const index = rows.findIndex((record) => record.id === id);
      if (index < 0) {
        toast.error(`Could not find this ${table.replace(/_/g, " ")} on this device`);
        return null;
      }

      const updated = {
        ...rows[index],
        ...encrypted,
        id: rows[index].id,
        user_id: rows[index].user_id,
        created_at: rows[index].created_at,
        updated_at: new Date().toISOString(),
      } as T;
      rows[index] = updated;
      writeLocalRows(user.id, table, rows);
      return encryptionKey ? await decryptObject(updated, encryptionKey, sensitiveFields) : updated;
    } catch (error) {
      console.error(`Failed to update local ${table} record:`, error);
      toast.error(`Failed to update ${table.replace(/_/g, " ")} on this device`);
      return null;
    }
  };

  const deleteLocalRecord = (table: string, id: string): boolean => {
    if (!user?.id) return false;
    try {
      const rows = readLocalRows<LocalRecord>(user.id, table);
      writeLocalRows(user.id, table, rows.filter((record) => record.id !== id));
      return true;
    } catch (error) {
      console.error(`Failed to delete local ${table} record:`, error);
      toast.error(`Failed to delete ${table.replace(/_/g, " ")} from this device`);
      return false;
    }
  };

  // Fetch all data and decrypt
  const fetchAllData = useCallback(async () => {
    if (!user?.id) return;
    if (!encryptionKey) {
      if (user.isLocal) setIsLoading(false);
      return;
    }
    
    setIsLoading(true);
    try {
      if (user.isLocal) {
        const [
          localPasswords,
          localNotes,
          localCards,
          localAddresses,
          localTotps,
          localIDCards,
          localSSHKeys,
          localCryptoWallets,
          localBankAccounts,
          localLicenses,
        ] = await Promise.all([
          decryptArray(readLocalRows<DbPassword>(user.id, "passwords"), encryptionKey, SENSITIVE_FIELDS.passwords as readonly (keyof DbPassword)[]),
          decryptArray(readLocalRows<DbNote>(user.id, "notes"), encryptionKey, SENSITIVE_FIELDS.notes as readonly (keyof DbNote)[]),
          decryptArray(readLocalRows<DbCard>(user.id, "cards"), encryptionKey, SENSITIVE_FIELDS.cards as readonly (keyof DbCard)[]),
          decryptArray(readLocalRows<DbAddress>(user.id, "addresses"), encryptionKey, SENSITIVE_FIELDS.addresses as readonly (keyof DbAddress)[]),
          decryptArray(readLocalRows<DbTOTP>(user.id, "totp_authenticators"), encryptionKey, SENSITIVE_FIELDS.totp_authenticators as readonly (keyof DbTOTP)[]),
          decryptArray(readLocalRows<DbIDCard>(user.id, "id_cards"), encryptionKey, SENSITIVE_FIELDS.id_cards as readonly (keyof DbIDCard)[]),
          decryptArray(readLocalRows<DbSSHKey>(user.id, "ssh_keys"), encryptionKey, SENSITIVE_FIELDS.ssh_keys as readonly (keyof DbSSHKey)[]),
          decryptArray(readLocalRows<DbCryptoWallet>(user.id, "crypto_wallets"), encryptionKey, SENSITIVE_FIELDS.crypto_wallets as readonly (keyof DbCryptoWallet)[]),
          decryptArray(readLocalRows<DbBankAccount>(user.id, "bank_accounts"), encryptionKey, SENSITIVE_FIELDS.bank_accounts as readonly (keyof DbBankAccount)[]),
          decryptArray(readLocalRows<DbSoftwareLicense>(user.id, "software_licenses"), encryptionKey, SENSITIVE_FIELDS.software_licenses as readonly (keyof DbSoftwareLicense)[]),
        ]);
        setPasswords(localPasswords);
        setNotes(localNotes);
        setCards(localCards);
        setAddresses(localAddresses);
        setTotps(localTotps);
        setIdCards(localIDCards);
        setSshKeys(localSSHKeys);
        setCryptoWallets(localCryptoWallets);
        setBankAccounts(localBankAccounts);
        setSoftwareLicenses(localLicenses);
        setVaults(readLocalRows<DbVault>(user.id, "vaults"));
        return;
      }

      const connection = await checkDatabaseConnection();
      if (!connection.connected) {
        toast.error(
          connection.error
            ? `Database connection failed: ${connection.error}`
            : "Database connection failed"
        );
        return;
      }

      const [
        passwordsRes,
        notesRes,
        cardsRes,
        addressesRes,
        totpsRes,
        idCardsRes,
        sshKeysRes,
        cryptoRes,
        bankRes,
        licensesRes,
        vaultsRes,
      ] 
      = await Promise.all([
        supabase.from("passwords").select("*").order("created_at", { ascending: false }),
        supabase.from("notes").select("*").order("created_at", { ascending: false }),
        supabase.from("cards").select("*").order("created_at", { ascending: false }),
        supabase.from("addresses").select("*").order("created_at", { ascending: false }),
        supabase.from("totp_authenticators").select("*").order("created_at", { ascending: false }),
        supabase.from("id_cards").select("*").order("created_at", { ascending: false }),
        supabase.from("ssh_keys").select("*").order("created_at", { ascending: false }),
        supabase.from("crypto_wallets").select("*").order("created_at", { ascending: false }),
        supabase.from("bank_accounts").select("*").order("created_at", { ascending: false }),
        supabase.from("software_licenses").select("*").order("created_at", { ascending: false }),
        supabase.from("vaults").select("*").order("created_at", { ascending: false }),
      ]);

      // Decrypt all sensitive data
      if (passwordsRes.data) {
        const decrypted = await decryptArray(passwordsRes.data as DbPassword[], encryptionKey, SENSITIVE_FIELDS.passwords as readonly (keyof DbPassword)[]);
        setPasswords(decrypted);
      }
      if (notesRes.data) {
        const decrypted = await decryptArray(notesRes.data as DbNote[], encryptionKey, SENSITIVE_FIELDS.notes as readonly (keyof DbNote)[]);
        setNotes(decrypted);
      }
      if (cardsRes.data) {
        const decrypted = await decryptArray(cardsRes.data as DbCard[], encryptionKey, SENSITIVE_FIELDS.cards as readonly (keyof DbCard)[]);
        setCards(decrypted);
      }
      if (addressesRes.data) {
        const decrypted = await decryptArray(addressesRes.data as DbAddress[], encryptionKey, SENSITIVE_FIELDS.addresses as readonly (keyof DbAddress)[]);
        setAddresses(decrypted);
      }
      if (totpsRes.data) {
        const decrypted = await decryptArray(totpsRes.data as DbTOTP[], encryptionKey, SENSITIVE_FIELDS.totp_authenticators as readonly (keyof DbTOTP)[]);
        setTotps(decrypted);
      }
      if (idCardsRes.data) {
        const decrypted = await decryptArray(idCardsRes.data as DbIDCard[], encryptionKey, SENSITIVE_FIELDS.id_cards as readonly (keyof DbIDCard)[]);
        setIdCards(decrypted);
      }
      if (sshKeysRes.data) {
        const decrypted = await decryptArray(sshKeysRes.data as DbSSHKey[], encryptionKey, SENSITIVE_FIELDS.ssh_keys as readonly (keyof DbSSHKey)[]);
        setSshKeys(decrypted);
      }
      if (cryptoRes.data) {
        const decrypted = await decryptArray(cryptoRes.data as DbCryptoWallet[], encryptionKey, SENSITIVE_FIELDS.crypto_wallets as readonly (keyof DbCryptoWallet)[]);
        setCryptoWallets(decrypted);
      }
      if (bankRes.data) {
        const decrypted = await decryptArray(bankRes.data as DbBankAccount[], encryptionKey, SENSITIVE_FIELDS.bank_accounts as readonly (keyof DbBankAccount)[]);
        setBankAccounts(decrypted);
      }
      if (licensesRes.data) {
        const decrypted = await decryptArray(licensesRes.data as DbSoftwareLicense[], encryptionKey, SENSITIVE_FIELDS.software_licenses as readonly (keyof DbSoftwareLicense)[]);
        setSoftwareLicenses(decrypted);
      }
      if (vaultsRes.data) setVaults(vaultsRes.data); // Vaults don't have sensitive data
    } catch (error) {
      console.error("Error fetching vault data:", error);
      toast.error("Failed to load vault data");
    } finally {
      setIsLoading(false);
    }
  }, [user?.id, user?.isLocal, encryptionKey]);

  useEffect(() => {
    if (isAuthenticated && user?.id && isUnlocked) {
      fetchAllData();
    } else if (isAuthenticated && user?.isLocal) {
      setIsLoading(false);
    }
  }, [isAuthenticated, user?.id, user?.isLocal, isUnlocked, fetchAllData]);

  // CRUD operations for passwords (with encryption)
  const addPassword = async (
    data: Omit<DbPassword, "id" | "user_id" | "created_at" | "updated_at">,
    options: { silent?: boolean } = {}
  ): Promise<boolean> => {
    if (!user?.id || !encryptionKey) return false;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbPassword>("passwords", data, SENSITIVE_FIELDS.passwords as readonly (keyof DbPassword)[]);
      if (newItem) setPasswords(prev => [newItem, ...prev]);
      return !!newItem;
    }
    
    // Encrypt sensitive fields before saving
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.passwords as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("passwords")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      if (!options.silent) toast.error("Failed to add password");
      return false;
    }
    
    // Decrypt for local state
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.passwords as unknown as (keyof DbPassword)[]);
    setPasswords(prev => [decrypted, ...prev]);
    if (!options.silent) toast.success("Password added securely");
    return true;
  };

  const updatePassword = async (id: string, data: Partial<DbPassword>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbPassword>("passwords", id, data, SENSITIVE_FIELDS.passwords as readonly (keyof DbPassword)[]);
      if (updated) setPasswords(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    // Encrypt sensitive fields
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.passwords as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("passwords").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update password");
      return;
    }
    setPasswords(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
    toast.success("Password updated securely");
  };

  const deletePassword = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("passwords", id)) setPasswords(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("passwords").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete password");
      return;
    }
    setPasswords(prev => prev.filter(p => p.id !== id));
    toast.success("Password deleted successfully");
  };

  // CRUD operations for notes (with encryption)
  const addNote = async (data: Omit<DbNote, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbNote>("notes", data, SENSITIVE_FIELDS.notes as readonly (keyof DbNote)[]);
      if (newItem) setNotes(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.notes as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("notes")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add note");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.notes as unknown as (keyof DbNote)[]);
    setNotes(prev => [decrypted, ...prev]);
    toast.success("Note added securely");
  };

  const updateNote = async (id: string, data: Partial<DbNote>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbNote>("notes", id, data, SENSITIVE_FIELDS.notes as readonly (keyof DbNote)[]);
      if (updated) setNotes(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.notes as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("notes").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update note");
      return;
    }
    setNotes(prev => prev.map(n => n.id === id ? { ...n, ...data } : n));
    toast.success("Note updated securely");
  };

  const deleteNote = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("notes", id)) setNotes(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("notes").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete note");
      return;
    }
    setNotes(prev => prev.filter(n => n.id !== id));
    toast.success("Note deleted successfully");
  };

  // CRUD operations for cards (with encryption)
  const addCard = async (data: Omit<DbCard, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbCard>("cards", data, SENSITIVE_FIELDS.cards as readonly (keyof DbCard)[]);
      if (newItem) setCards(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.cards as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("cards")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add card");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.cards as unknown as (keyof DbCard)[]);
    setCards(prev => [decrypted, ...prev]);
    toast.success("Card added securely");
  };

  const updateCard = async (id: string, data: Partial<DbCard>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbCard>("cards", id, data, SENSITIVE_FIELDS.cards as readonly (keyof DbCard)[]);
      if (updated) setCards(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.cards as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("cards").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update card");
      return;
    }
    setCards(prev => prev.map(c => c.id === id ? { ...c, ...data } : c));
    toast.success("Card updated securely");
  };

  const deleteCard = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("cards", id)) setCards(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("cards").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete card");
      return;
    }
    setCards(prev => prev.filter(c => c.id !== id));
    toast.success("Card deleted successfully");
  };

  // CRUD operations for addresses (with encryption)
  const addAddress = async (data: Omit<DbAddress, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbAddress>("addresses", data, SENSITIVE_FIELDS.addresses as readonly (keyof DbAddress)[]);
      if (newItem) setAddresses(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.addresses as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("addresses")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add address");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.addresses as unknown as (keyof DbAddress)[]);
    setAddresses(prev => [decrypted, ...prev]);
    toast.success("Address added securely");
  };

  const updateAddress = async (id: string, data: Partial<DbAddress>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbAddress>("addresses", id, data, SENSITIVE_FIELDS.addresses as readonly (keyof DbAddress)[]);
      if (updated) setAddresses(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.addresses as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("addresses").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update address");
      return;
    }
    setAddresses(prev => prev.map(a => a.id === id ? { ...a, ...data } : a));
    toast.success("Address updated securely");
  };

  const deleteAddress = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("addresses", id)) setAddresses(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("addresses").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete address");
      return;
    }
    setAddresses(prev => prev.filter(a => a.id !== id));
    toast.success("Address deleted successfully");
  };

  // CRUD operations for TOTPs (with encryption)
  const addTOTP = async (data: Omit<DbTOTP, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbTOTP>("totp_authenticators", data, SENSITIVE_FIELDS.totp_authenticators as readonly (keyof DbTOTP)[]);
      if (newItem) setTotps(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.totp_authenticators as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("totp_authenticators")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add authenticator");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.totp_authenticators as unknown as (keyof DbTOTP)[]);
    setTotps(prev => [decrypted, ...prev]);
    toast.success("Authenticator added securely");
  };

  const updateTOTP = async (id: string, data: Partial<DbTOTP>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbTOTP>("totp_authenticators", id, data, SENSITIVE_FIELDS.totp_authenticators as readonly (keyof DbTOTP)[]);
      if (updated) setTotps(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.totp_authenticators as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("totp_authenticators").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update authenticator");
      return;
    }
    setTotps(prev => prev.map(t => t.id === id ? { ...t, ...data } : t));
    toast.success("Authenticator updated securely");
  };

  const deleteTOTP = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("totp_authenticators", id)) setTotps(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("totp_authenticators").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete authenticator");
      return;
    }
    setTotps(prev => prev.filter(t => t.id !== id));
    toast.success("Authenticator deleted successfully");
  };

  // CRUD operations for ID cards (with encryption)
  const addIDCard = async (data: Omit<DbIDCard, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbIDCard>("id_cards", data, SENSITIVE_FIELDS.id_cards as readonly (keyof DbIDCard)[]);
      if (newItem) setIdCards(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.id_cards as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("id_cards")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add ID card");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.id_cards as unknown as (keyof DbIDCard)[]);
    setIdCards(prev => [decrypted, ...prev]);
    toast.success("ID card added securely");
  };

  const updateIDCard = async (id: string, data: Partial<DbIDCard>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbIDCard>("id_cards", id, data, SENSITIVE_FIELDS.id_cards as readonly (keyof DbIDCard)[]);
      if (updated) setIdCards(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.id_cards as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("id_cards").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update ID card");
      return;
    }
    setIdCards(prev => prev.map(c => c.id === id ? { ...c, ...data } : c));
    toast.success("ID card updated securely");
  };

  const deleteIDCard = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("id_cards", id)) setIdCards(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("id_cards").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete ID card");
      return;
    }
    setIdCards(prev => prev.filter(c => c.id !== id));
    toast.success("ID card deleted successfully");
  };

  // CRUD operations for SSH keys (with encryption)
  const addSSHKey = async (data: Omit<DbSSHKey, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbSSHKey>("ssh_keys", data, SENSITIVE_FIELDS.ssh_keys as readonly (keyof DbSSHKey)[]);
      if (newItem) setSshKeys(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.ssh_keys as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("ssh_keys")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add SSH key");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.ssh_keys as unknown as (keyof DbSSHKey)[]);
    setSshKeys(prev => [decrypted, ...prev]);
    toast.success("SSH key added securely");
  };

  const updateSSHKey = async (id: string, data: Partial<DbSSHKey>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbSSHKey>("ssh_keys", id, data, SENSITIVE_FIELDS.ssh_keys as readonly (keyof DbSSHKey)[]);
      if (updated) setSshKeys(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.ssh_keys as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("ssh_keys").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update SSH key");
      return;
    }
    setSshKeys(prev => prev.map(k => k.id === id ? { ...k, ...data } : k));
    toast.success("SSH key updated securely");
  };

  const deleteSSHKey = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("ssh_keys", id)) setSshKeys(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("ssh_keys").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete SSH key");
      return;
    }
    setSshKeys(prev => prev.filter(k => k.id !== id));
    toast.success("SSH key deleted successfully");
  };

  // CRUD operations for crypto wallets (with encryption)
  const addCryptoWallet = async (data: Omit<DbCryptoWallet, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbCryptoWallet>("crypto_wallets", data, SENSITIVE_FIELDS.crypto_wallets as readonly (keyof DbCryptoWallet)[]);
      if (newItem) setCryptoWallets(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.crypto_wallets as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("crypto_wallets")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add crypto wallet");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.crypto_wallets as unknown as (keyof DbCryptoWallet)[]);
    setCryptoWallets(prev => [decrypted, ...prev]);
    toast.success("Crypto wallet added securely");
  };

  const updateCryptoWallet = async (id: string, data: Partial<DbCryptoWallet>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbCryptoWallet>("crypto_wallets", id, data, SENSITIVE_FIELDS.crypto_wallets as readonly (keyof DbCryptoWallet)[]);
      if (updated) setCryptoWallets(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.crypto_wallets as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("crypto_wallets").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update crypto wallet");
      return;
    }
    setCryptoWallets(prev => prev.map(w => w.id === id ? { ...w, ...data } : w));
    toast.success("Crypto wallet updated securely");
  };

  const deleteCryptoWallet = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("crypto_wallets", id)) setCryptoWallets(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("crypto_wallets").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete crypto wallet");
      return;
    }
    setCryptoWallets(prev => prev.filter(w => w.id !== id));
    toast.success("Crypto wallet deleted successfully");
  };

  // CRUD operations for bank accounts (with encryption)
  const addBankAccount = async (data: Omit<DbBankAccount, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbBankAccount>("bank_accounts", data, SENSITIVE_FIELDS.bank_accounts as readonly (keyof DbBankAccount)[]);
      if (newItem) setBankAccounts(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.bank_accounts as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("bank_accounts")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add bank account");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.bank_accounts as unknown as (keyof DbBankAccount)[]);
    setBankAccounts(prev => [decrypted, ...prev]);
    toast.success("Bank account added securely");
  };

  const updateBankAccount = async (id: string, data: Partial<DbBankAccount>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbBankAccount>("bank_accounts", id, data, SENSITIVE_FIELDS.bank_accounts as readonly (keyof DbBankAccount)[]);
      if (updated) setBankAccounts(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.bank_accounts as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("bank_accounts").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update bank account");
      return;
    }
    setBankAccounts(prev => prev.map(a => a.id === id ? { ...a, ...data } : a));
    toast.success("Bank account updated securely");
  };

  const deleteBankAccount = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("bank_accounts", id)) setBankAccounts(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("bank_accounts").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete bank account");
      return;
    }
    setBankAccounts(prev => prev.filter(a => a.id !== id));
    toast.success("Bank account deleted successfully");
  };

  // CRUD operations for software licenses (with encryption)
  const addSoftwareLicense = async (data: Omit<DbSoftwareLicense, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id || !encryptionKey) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbSoftwareLicense>("software_licenses", data, SENSITIVE_FIELDS.software_licenses as readonly (keyof DbSoftwareLicense)[]);
      if (newItem) setSoftwareLicenses(prev => [newItem, ...prev]);
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.software_licenses as unknown as (keyof typeof data)[]);
    
    const { data: newItem, error } = await supabase
      .from("software_licenses")
      .insert({ ...encrypted, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add software license");
      return;
    }
    
    const decrypted = await decryptObject(newItem, encryptionKey, SENSITIVE_FIELDS.software_licenses as unknown as (keyof DbSoftwareLicense)[]);
    setSoftwareLicenses(prev => [decrypted, ...prev]);
    toast.success("Software license added securely");
  };

  const updateSoftwareLicense = async (id: string, data: Partial<DbSoftwareLicense>) => {
    if (!encryptionKey) return;

    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbSoftwareLicense>("software_licenses", id, data, SENSITIVE_FIELDS.software_licenses as readonly (keyof DbSoftwareLicense)[]);
      if (updated) setSoftwareLicenses(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }
    
    const encrypted = await encryptObject(data, encryptionKey, SENSITIVE_FIELDS.software_licenses as unknown as (keyof typeof data)[]);
    
    const { error } = await supabase.from("software_licenses").update(encrypted).eq("id", id);
    if (error) {
      toast.error("Failed to update software license");
      return;
    }
    setSoftwareLicenses(prev => prev.map(l => l.id === id ? { ...l, ...data } : l));
    toast.success("Software license updated securely");
  };

  const deleteSoftwareLicense = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("software_licenses", id)) setSoftwareLicenses(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("software_licenses").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete software license");
      return;
    }
    setSoftwareLicenses(prev => prev.filter(l => l.id !== id));
    toast.success("Software license deleted successfully");
  };

  // CRUD operations for vaults (no encryption needed - just metadata)
  const addVault = async (data: Omit<DbVault, "id" | "user_id" | "created_at" | "updated_at">) => {
    if (!user?.id) return;

    if (user.isLocal) {
      const newItem = await createLocalRecord<DbVault>("vaults", data, []);
      if (newItem) setVaults(prev => [newItem, ...prev]);
      return newItem;
    }

    const { data: newItem, error } = await supabase
      .from("vaults")
      .insert({ ...data, user_id: user.id })
      .select()
      .single();
    if (error) {
      toast.error("Failed to add vault");
      return;
    }
    setVaults(prev => [newItem, ...prev]);
    toast.success("Vault created successfully");
    return newItem;
  };

  const updateVault = async (id: string, data: Partial<DbVault>) => {
    if (user?.isLocal) {
      const updated = await updateLocalRecord<DbVault>("vaults", id, data, []);
      if (updated) setVaults(prev => prev.map(item => item.id === id ? updated : item));
      return;
    }

    const { error } = await supabase.from("vaults").update(data).eq("id", id);
    if (error) {
      toast.error("Failed to update vault");
      return;
    }
    setVaults(prev => prev.map(v => v.id === id ? { ...v, ...data } : v));
    toast.success("Vault updated successfully");
  };

  const deleteVault = async (id: string) => {
    if (user?.isLocal) {
      if (deleteLocalRecord("vaults", id)) setVaults(prev => prev.filter(item => item.id !== id));
      return;
    }

    const { error } = await supabase.from("vaults").delete().eq("id", id);
    if (error) {
      toast.error("Failed to delete vault");
      return;
    }
    setVaults(prev => prev.filter(v => v.id !== id));
    toast.success("Vault deleted successfully");
  };

  return {
    isLoading,
    refetch: fetchAllData,
    
    // Data
    passwords,
    notes,
    cards,
    addresses,
    totps,
    idCards,
    sshKeys,
    cryptoWallets,
    bankAccounts,
    softwareLicenses,
    vaults,
    
    // Password operations
    addPassword,
    updatePassword,
    deletePassword,
    
    // Note operations
    addNote,
    updateNote,
    deleteNote,
    
    // Card operations
    addCard,
    updateCard,
    deleteCard,
    
    // Address operations
    addAddress,
    updateAddress,
    deleteAddress,
    
    // TOTP operations
    addTOTP,
    updateTOTP,
    deleteTOTP,
    
    // ID Card operations
    addIDCard,
    updateIDCard,
    deleteIDCard,
    
    // SSH Key operations
    addSSHKey,
    updateSSHKey,
    deleteSSHKey,
    
    // Crypto Wallet operations
    addCryptoWallet,
    updateCryptoWallet,
    deleteCryptoWallet,
    
    // Bank Account operations
    addBankAccount,
    updateBankAccount,
    deleteBankAccount,
    
    // Software License operations
    addSoftwareLicense,
    updateSoftwareLicense,
    deleteSoftwareLicense,
    
    // Vault operations
    addVault,
    updateVault,
    deleteVault,
  };
}
