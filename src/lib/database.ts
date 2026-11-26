import { supabase } from '@/integrations/supabase/client';

export type DatabaseProvider = 'supabase';

const DATABASE_PROVIDER = (import.meta.env.VITE_DATABASE_PROVIDER as DatabaseProvider) || 'supabase';

export type DatabaseConnectionStatus = {
  connected: boolean;
  provider: DatabaseProvider;
  error?: string;
};

/**
 * Unified database interface
 * Provides the same methods regardless of the underlying provider
 */
export class DatabaseAdapter {
  private provider: DatabaseProvider;

  constructor(provider: DatabaseProvider = DATABASE_PROVIDER) {
    this.provider = provider;
    console.log(`[Database] Using provider: ${provider}`);
  }

  /**
   * Get the current database client.
   */
  getClient() {
    return supabase;
  }

  /**
   * Get the current provider name.
   */
  getProvider(): DatabaseProvider {
    return this.provider;
  }

  /**
   * Check whether the database is reachable.
   */
  async checkConnection(): Promise<DatabaseConnectionStatus> {
    try {
      const { error } = await supabase.from('vaults').select('id').limit(1);
      if (error) {
        return {
          connected: false,
          provider: this.provider,
          error: error.message,
        };
      }

      return {
        connected: true,
        provider: this.provider,
      };
    } catch (error) {
      return {
        connected: false,
        provider: this.provider,
        error: error instanceof Error ? error.message : 'Unknown database connection error',
      };
    }
  }

  /**
   * Check if using Supabase
   */
  isSupabase(): boolean {
    return this.provider === 'supabase';
  }
}

export const databaseAdapter = new DatabaseAdapter();

/**
 * Helper function to get the active database client
 */
export function getDatabase() {
  return databaseAdapter.getClient();
}

/**
 * Helper function to get the current provider
 */
export function getDatabaseProvider(): DatabaseProvider {
  return databaseAdapter.getProvider();
}

/**
 * Check whether the database is reachable.
 */
export function checkDatabaseConnection() {
  return databaseAdapter.checkConnection();
}
