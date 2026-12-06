import { createClient } from "@supabase/supabase-js";

// Supabase connection. Without the two settings in .env.local the app runs
// exactly as before: everything stays on this device.
//   VITE_SUPABASE_URL=https://<project>.supabase.co
//   VITE_SUPABASE_ANON_KEY=<the anon / publishable key>   (never the service key)
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const backendEnabled = Boolean(url && key);

// Opened from a sign-up confirmation or password reset email? (read before the
// client consumes the link)
export const arrivedFromEmailLink =
  typeof window !== "undefined" && /(^|[#&])(access_token|error_description)=/.test(window.location.hash);

// Two separate sign-ins that can live on one tablet at the same time:
//   staff:  a therapist's account, for the dashboard
//   device: the tablet itself, paired to a facility, which uploads residents' play
const make = (storageKey, detectSessionInUrl) =>
  createClient(url, key, {
    auth: { storageKey, persistSession: true, autoRefreshToken: true, detectSessionInUrl },
  });

export const staffClient = backendEnabled ? make("airgrip.sb.staff", true) : null;
export const deviceClient = backendEnabled ? make("airgrip.sb.device", false) : null;

// Supabase errors -> a sentence for people
export function friendlyError(error) {
  if (!error) return null;
  if (typeof navigator !== "undefined" && !navigator.onLine) return "You're offline. Check the internet connection.";
  const msg = error.message ?? String(error);
  if (/Invalid login credentials/i.test(msg)) return "That email and password don't match.";
  if (/Email not confirmed/i.test(msg)) return "Confirm your email first: open the link we sent you.";
  if (/already registered/i.test(msg)) return "There's already an account with that email. Sign in instead.";
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return "Couldn't reach the server. Check the connection.";
  if (/Anonymous sign-ins are disabled/i.test(msg)) return "Device pairing is switched off on the server (anonymous sign-ins).";
  return msg;
}
