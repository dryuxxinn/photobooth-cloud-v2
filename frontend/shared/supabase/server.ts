import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/shared/config/env";

let _serverClient: SupabaseClient | null = null;
let _authClient: SupabaseClient | null = null;

/**
 * Returns a server-side Supabase client using SUPABASE_SERVICE_ROLE_KEY
 * (bypasses RLS for trusted Vercel Serverless Route Handlers).
 */
export function getSupabaseServerClient(): SupabaseClient {
  if (_serverClient) return _serverClient;

  const url = env.supabaseUrl;
  const key = env.supabaseServiceRoleKey || env.supabaseAnonKey;

  if (!url || !key) {
    throw new Error(
      "Supabase belum dikonfigurasi. Pastikan NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY sudah diisi di environment."
    );
  }

  _serverClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return _serverClient;
}

/**
 * Returns a non-persisting Supabase client using anon key for Auth sign-in/JWT operations.
 */
export function getSupabaseAuthClient(): SupabaseClient {
  if (_authClient) return _authClient;

  const url = env.supabaseUrl;
  const key = env.supabaseAnonKey || env.supabaseServiceRoleKey;
  if (!url || !key) {
    throw new Error("Supabase Auth belum dikonfigurasi.");
  }

  _authClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  return _authClient;
}
