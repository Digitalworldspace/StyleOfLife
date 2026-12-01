// ---------------------------------------------------------------
//  Supabase connection settings
//  1) In Supabase: Project Settings -> API
//  2) Paste the "Project URL" and the "anon public" key below.
//  The anon key is meant to be public (safe in this file) because
//  the database rules (RLS) only let visitors READ active products.
//  NEVER paste the "service_role" key here.
// ---------------------------------------------------------------
window.SOL_CONFIG = {
  SUPABASE_URL: "https://swxpigyeadtggjoocnfi.supabase.co",       // e.g. "https://abcdxyz.supabase.co"
  PAYPAL_CLIENT_ID: "BAArQSaIw_8tN4nU88Jahk4pC9sFADxPZm4AIJYcMaPTE6qcHluioax-jnPTV1jIJyutibZDlUF39XrOzY",
  PAYPAL_URL: "https://paypal.me/PrinceAkbari757",   // owner PayPal.Me link
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InN3eHBpZ3llYWR0Z2dqb29jbmZpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM4NjM3MzYsImV4cCI6MjEwOTQzOTczNn0.k49xipszz1Cf9yw_ZYpycDX8ucNCEqphQXcivAqiNs0"   // e.g. "eyJhbGciOi..."
};
