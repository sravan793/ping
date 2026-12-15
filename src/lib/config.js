// Reads the Supabase credentials from a Vite .env file at build time.
const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {};

export const config = {
  url: env.VITE_SUPABASE_URL || '',
  anonKey: env.VITE_SUPABASE_ANON_KEY || '',
  get isConfigured() {
    return Boolean(this.url && this.anonKey);
  }
};
