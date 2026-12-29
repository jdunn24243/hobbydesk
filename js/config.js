// Supabase connection details.
//
// Both values are PUBLIC by design: they identify the project and let the
// browser ask Supabase questions. What a signed-in user can actually see is
// controlled by row-level security in the database (see /db/).
//
// NEVER put the secret / service_role key in this file or anywhere else
// in this repository.

export const SUPABASE_URL = 'https://jporxlodndnxmmsazgol.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_USwGK9k10bsJce7cBOPirA_ThnlwTrZ';

// Cloudflare Turnstile site key. Public, like the values above. The matching
// SECRET key belongs only in the Supabase dashboard.
export const TURNSTILE_SITE_KEY = '0x4AAAAAAHH6He8q4gvNGKzL';
