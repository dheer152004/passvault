import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { User as SupabaseUser, Session } from "@supabase/supabase-js";
import { generateSalt, hashPassword } from "@/lib/crypto";

interface User {
  id: string;
  email: string;
  name: string;
  username?: string;
  isLocal?: boolean;
}

interface LocalAccount extends User {
  passwordHash: string;
  salt: string;
}

interface Profile {
  id: string;
  user_id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (identifier: string, password: string) => Promise<{ success: boolean; error?: string; userId?: string; offline?: boolean; salt?: string }>;
  signup: (name: string, email: string, password: string, username?: string, salt?: string, passwordHash?: string) => Promise<{ success: boolean; error?: string; offline?: boolean }>;
  logout: () => Promise<void>;
  updateProfile: (data: { displayName?: string; username?: string }) => Promise<{ success: boolean; error?: string }>;
  changePassword: (newPassword: string) => Promise<{ success: boolean; error?: string }>;
  getEmailByUsername: (username: string) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | null>(null);

const LOCAL_ACCOUNTS_KEY = "digilock_local_accounts";
const LOCAL_SESSION_KEY = "digilock_local_session";

function isNetworkError(error: unknown): boolean {
  const message = error instanceof Error
    ? error.message
    : typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : String(error);
  return /failed to fetch|network|fetch failed|timeout|load failed/i.test(message);
}

function getLocalSession(): User | null {
  const stored = localStorage.getItem(LOCAL_SESSION_KEY);
  if (!stored) return null;

  try {
    return JSON.parse(stored) as User;
  } catch (error) {
    console.error("Could not restore local session:", error);
    localStorage.removeItem(LOCAL_SESSION_KEY);
    return null;
  }
}

function getLocalAccounts(): LocalAccount[] {
  const stored = localStorage.getItem(LOCAL_ACCOUNTS_KEY);
  if (!stored) return [];

  const parsed: unknown = JSON.parse(stored);
  if (!Array.isArray(parsed)) {
    throw new Error("Stored local account data is invalid");
  }
  return parsed as LocalAccount[];
}

function toAppUser(user: SupabaseUser): User {
  return {
    id: user.id,
    email: user.email ?? "",
    name: user.user_metadata?.display_name || user.email?.split("@")[0] || "User",
    username: user.user_metadata?.username || undefined,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(getLocalSession);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .single();
    
    if (!error && data) {
      setProfile(data);
      setUser((currentUser) => currentUser
        ? {
            ...currentUser,
            name: data.display_name || currentUser.name,
            username: data.username || undefined,
          }
        : currentUser);
    }
  };

  useEffect(() => {
    // Set up auth state listener FIRST
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        setSession(session);
        if (session?.user) {
          setUser(toAppUser(session.user));
          localStorage.removeItem(LOCAL_SESSION_KEY);
        }
        
        // Defer profile fetch with setTimeout to avoid deadlocks
        if (session?.user) {
          setTimeout(() => {
            fetchProfile(session.user.id);
          }, 0);
        } else {
          setProfile(null);
        }
        
        setIsLoading(false);
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session?.user) {
        setUser(toAppUser(session.user));
        localStorage.removeItem(LOCAL_SESSION_KEY);
        fetchProfile(session.user.id);
      }
      setIsLoading(false);
    }).catch((error: unknown) => {
      console.warn("Could not restore remote session; using local account if available.", error);
      setIsLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Get email by username for login
  const getEmailByUsername = async (username: string): Promise<string | null> => {
    try {
      const { data, error } = await supabase.rpc('get_email_by_username', { p_username: username });
      if (error || !data) return null;
      return data as string;
    } catch {
      return null;
    }
  };

  const recordLoginSession = async (userId: string) => {
    try {
      const ua = navigator.userAgent;
      
      // Detect browser
      let browser = "Unknown";
      if (ua.includes("Firefox")) browser = "Firefox";
      else if (ua.includes("Edg")) browser = "Edge";
      else if (ua.includes("Chrome")) browser = "Chrome";
      else if (ua.includes("Safari")) browser = "Safari";
      else if (ua.includes("Opera") || ua.includes("OPR")) browser = "Opera";
      
      // Detect device type
      let device_type = "Desktop";
      if (/Mobi|Android/i.test(ua)) device_type = "Mobile";
      else if (/Tablet|iPad/i.test(ua)) device_type = "Tablet";
      
      // Detect OS
      let os = "Unknown";
      if (ua.includes("Windows")) os = "Windows";
      else if (ua.includes("Mac OS")) os = "macOS";
      else if (ua.includes("Linux")) os = "Linux";
      else if (ua.includes("Android")) os = "Android";
      else if (ua.includes("iOS") || ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
      
      // Get location info
      let ip_address = "Unknown";
      let location = "Unknown";
      try {
        const response = await fetch("https://ipapi.co/json/");
        if (response.ok) {
          const data = await response.json();
          ip_address = data.ip || "Unknown";
          location = data.city && data.country_name 
            ? `${data.city}, ${data.country_name}` 
            : data.country_name || "Unknown";
        }
      } catch (e) {
        console.error("Failed to get location:", e);
      }
      
      const sessionToken = crypto.randomUUID();
      
      await supabase.from("login_sessions").insert({
        user_id: userId,
        browser,
        device_type,
        os,
        ip_address,
        location,
        session_token: sessionToken,
        is_primary: false,
      });
      
      localStorage.setItem("digilock_session_token", sessionToken);
      
      // Run cleanup to mark primaries
      await supabase.rpc('cleanup_old_sessions');
    } catch (error) {
      console.error("Failed to record session:", error);
    }
  };

  const loginLocally = async (identifier: string, password: string) => {
    const normalizedIdentifier = identifier.trim().toLowerCase();
    const accounts = getLocalAccounts();
    let account = accounts.find((entry) =>
      entry.email.toLowerCase() === normalizedIdentifier ||
      entry.username?.toLowerCase() === normalizedIdentifier
    );

    if (!account &&
      (normalizedIdentifier === "demo@digilock.com" || normalizedIdentifier === "demo_user") &&
      password === "demo123") {
      const salt = await generateSalt();
      account = {
        id: "local-demo-user",
        email: "demo@digilock.com",
        name: "Demo User",
        username: "demo_user",
        isLocal: true,
        salt,
        passwordHash: await hashPassword(password, salt),
      };
      accounts.push(account);
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
    }

    if (!account || await hashPassword(password, account.salt) !== account.passwordHash) {
      return null;
    }

    const localUser: User = {
      id: account.id,
      email: account.email,
      name: account.name,
      username: account.username,
      isLocal: true,
    };
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(localUser));
    setUser(localUser);
    setSession(null);
    return { success: true as const, userId: localUser.id, offline: true as const, salt: account.salt };
  };

  const login = async (identifier: string, password: string): Promise<{ success: boolean; error?: string; userId?: string; offline?: boolean; salt?: string }> => {
    const normalizedIdentifier = identifier.trim().toLowerCase();
    if (normalizedIdentifier === "demo@digilock.com" || normalizedIdentifier === "demo_user") {
      const localResult = await loginLocally(identifier, password);
      return localResult ?? { success: false, error: "Invalid demo credentials" };
    }

    let email = identifier;
    
    // Check if identifier is an email or username
    if (!identifier.includes('@')) {
      // It's a username, get the email
      const fetchedEmail = await getEmailByUsername(identifier);
      if (fetchedEmail) email = fetchedEmail;
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (!error) {
        if (data.user) await recordLoginSession(data.user.id);
        return { success: true, userId: data.user?.id };
      }

      const localResult = await loginLocally(identifier, password);
      return localResult ?? { success: false, error: error.message };
    } catch (error) {
      const localResult = await loginLocally(identifier, password);
      return localResult ?? {
        success: false,
        error: isNetworkError(error) ? "Database unavailable and credentials were not found locally" : "Login failed",
      };
    }
  };

  const signup = async (name: string, email: string, password: string, username?: string, salt?: string, suppliedPasswordHash?: string): Promise<{ success: boolean; error?: string; offline?: boolean }> => {
    const redirectUrl = `${window.location.origin}/`;

    const createLocalAccount = async () => {
      const normalizedEmail = email.trim().toLowerCase();
      const normalizedUsername = username?.trim().toLowerCase();
      const accounts = getLocalAccounts();
      if (accounts.some((account) =>
        account.email.toLowerCase() === normalizedEmail ||
        (!!normalizedUsername && account.username?.toLowerCase() === normalizedUsername)
      )) {
        return { success: false, error: "An account with this email or username already exists locally" };
      }
    
      const accountSalt = salt || await generateSalt();
      const account: LocalAccount = {
        id: crypto.randomUUID(),
        email: normalizedEmail,
        name: name.trim(),
        username: normalizedUsername,
        isLocal: true,
        salt: accountSalt,
        passwordHash: suppliedPasswordHash || await hashPassword(password, accountSalt),
      };
      accounts.push(account);
      localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));

      const localUser: User = {
        id: account.id,
        email: account.email,
        name: account.name,
        username: account.username,
        isLocal: true,
      };
      localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(localUser));
      setUser(localUser);
      setSession(null);
      return { success: true, offline: true };
    };

    try {
      if (username) {
        const { data: existingUser, error: usernameError } = await supabase
          .from("profiles")
          .select("id")
          .eq("username", username)
          .maybeSingle();
        if (existingUser) return { success: false, error: "This username is already taken" };
        if (usernameError && !isNetworkError(usernameError)) {
          return await createLocalAccount();
        }
      }

      const { data, error } = await supabase.auth.signUp({
        email: email.trim().toLowerCase(),
        password,
        options: {
          emailRedirectTo: redirectUrl,
          data: { display_name: name.trim(), username },
        },
      });

      if (error) {
        if (isNetworkError(error)) return await createLocalAccount();
        if (error.message.includes("already registered")) {
          return { success: false, error: "An account with this email already exists" };
        }
        return { success: false, error: error.message };
      }

      if (data.user) {
        setUser(toAppUser(data.user));
        localStorage.removeItem(LOCAL_SESSION_KEY);
        if (data.session) setSession(data.session);
      }
      return { success: true };
    } catch (error) {
      if (isNetworkError(error)) return await createLocalAccount();
      return { success: false, error: error instanceof Error ? error.message : "Signup failed" };
    }
  };

  const logout = async () => {
    if (user?.isLocal) {
      localStorage.removeItem(LOCAL_SESSION_KEY);
    } else {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
  };

  const updateProfile = async (data: { displayName?: string; username?: string }): Promise<{ success: boolean; error?: string }> => {
    if (!user) {
      return { success: false, error: "Not authenticated" };
    }

    if (user.isLocal) {
      try {
        const accounts = getLocalAccounts();
        const accountIndex = accounts.findIndex((account) => account.id === user.id);
        if (accountIndex < 0) return { success: false, error: "Local account not found" };
        const updatedAccount = { ...accounts[accountIndex] };
        if (data.username !== undefined && accounts.some((account) =>
          account.id !== user.id && account.username?.toLowerCase() === data.username?.toLowerCase()
        )) return { success: false, error: "This username is already taken" };
        if (data.displayName !== undefined) updatedAccount.name = data.displayName;
        if (data.username !== undefined) updatedAccount.username = data.username;
        accounts[accountIndex] = updatedAccount;
        localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
        const updatedUser = { ...user, name: updatedAccount.name, username: updatedAccount.username };
        localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(updatedUser));
        setUser(updatedUser);
        return { success: true };
      } catch (error) {
        return { success: false, error: error instanceof Error ? error.message : "Could not update local profile" };
      }
    }

    const updateData: { display_name?: string; username?: string } = {};
    
    if (data.displayName !== undefined) {
      updateData.display_name = data.displayName;
    }
    
    if (data.username !== undefined) {
      // Check if username is already taken by another user
      const { data: existingUser } = await supabase
        .from("profiles")
        .select("id, user_id")
        .eq("username", data.username)
        .maybeSingle();
      
      if (existingUser && existingUser.user_id !== user.id) {
        return { success: false, error: "This username is already taken" };
      }
      
      updateData.username = data.username;
    }

    const { error } = await supabase
      .from("profiles")
      .update(updateData)
      .eq("user_id", user.id);

    if (error) {
      return { success: false, error: error.message };
    }

    setUser({
      ...user,
      name: data.displayName ?? user.name,
      username: data.username ?? user.username,
    });

    // Refresh profile
    await fetchProfile(user.id);
    return { success: true };
  };

  const changePassword = async (newPassword: string): Promise<{ success: boolean; error?: string }> => {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      return { success: false, error: error.message };
    }

    return { success: true };
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        isAuthenticated: !!user,
        isLoading,
        login,
        signup,
        logout,
        updateProfile,
        changePassword,
        getEmailByUsername,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
