// Credentials: a local .env wins (useful for a second project), otherwise the
// committed publishable config is used so the deployed site just works.
import { publicConfig } from './publicConfig.js';

const env = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {};

export const config = {
  url: env.VITE_SUPABASE_URL || publicConfig.url,
  anonKey: env.VITE_SUPABASE_ANON_KEY || publicConfig.anonKey,
  get isConfigured() {
    return Boolean(this.url && this.anonKey);
  }
};
