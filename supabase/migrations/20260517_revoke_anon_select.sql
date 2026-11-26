-- Prevent GraphQL/schema discovery for tables that should not be visible without explicit access.
-- If the application still needs direct client-side reads, move those reads behind an RPC or server route.

REVOKE SELECT ON TABLE public.addresses FROM anon;
REVOKE SELECT ON TABLE public.bank_accounts FROM anon;
REVOKE SELECT ON TABLE public.cards FROM anon;
REVOKE SELECT ON TABLE public.crypto_wallets FROM anon;
REVOKE SELECT ON TABLE public.id_cards FROM anon;
REVOKE SELECT ON TABLE public.login_sessions FROM anon;
REVOKE SELECT ON TABLE public.notes FROM anon;
REVOKE SELECT ON TABLE public.passwords FROM anon;
REVOKE SELECT ON TABLE public.profiles FROM anon;
REVOKE SELECT ON TABLE public.shared_items FROM anon;
REVOKE SELECT ON TABLE public.software_licenses FROM anon;
REVOKE SELECT ON TABLE public.ssh_keys FROM anon;
REVOKE SELECT ON TABLE public.totp_authenticators FROM anon;
REVOKE SELECT ON TABLE public.vaults FROM anon;

REVOKE SELECT ON TABLE public.addresses FROM authenticated;
REVOKE SELECT ON TABLE public.bank_accounts FROM authenticated;
REVOKE SELECT ON TABLE public.cards FROM authenticated;
REVOKE SELECT ON TABLE public.crypto_wallets FROM authenticated;
REVOKE SELECT ON TABLE public.id_cards FROM authenticated;
REVOKE SELECT ON TABLE public.login_sessions FROM authenticated;
REVOKE SELECT ON TABLE public.notes FROM authenticated;
REVOKE SELECT ON TABLE public.passwords FROM authenticated;
REVOKE SELECT ON TABLE public.profiles FROM authenticated;
REVOKE SELECT ON TABLE public.shared_items FROM authenticated;
REVOKE SELECT ON TABLE public.software_licenses FROM authenticated;
REVOKE SELECT ON TABLE public.ssh_keys FROM authenticated;
REVOKE SELECT ON TABLE public.totp_authenticators FROM authenticated;
REVOKE SELECT ON TABLE public.vaults FROM authenticated;