# Troubleshooting

## Email confirmation or recovery

Use the newest email link once. Request and open a PKCE link in the same browser profile/device and exact website origin. Incognito and normal Chrome do not share the verifier. Keep the requesting Incognito session open. Copy the link privately into that window if the email client opens normal Chrome. Never share the link, tokens or passwords.

The reset request popup should show Email and Send reset link. New password fields appear only after a recovery session. Inspect the actual Auth error before changing providers, callbacks or settings. A generic success response does not prove email delivery or creation of another account.

## Existing email

A known existing confirmed signup response shows an existing-account panel with login/recovery actions. New or unconfirmed accounts keep the verification workflow. Supabase may deliberately return an obfuscated response; do not add a public user-directory lookup or privileged browser key.

## Connectivity and media

If the Supabase host cannot be reached, check network connectivity before changing authentication or RLS. Keep the gateway and private Storage read cutover in place. Do not substitute direct/signed URLs or public buckets for a gateway error. Previously issued links and wider CDN coverage require their own verification.

## Publishing and removal

Save all Moment fields before publishing. Description/Story each need 30 trimmed characters. Removal preserves original status and records; restoration can make published content visible again. A permission error on published Moment deletion may mean the caller lacks publishing permission.

Auth dashboard deletion can fail due to file ownership or changed/unexpected historical constraints. The protected Owner must not be deleted. Preserve the exact error and inspect before changing database relationships.

[Setup](../SETUP.md) · [Security](../SECURITY.md)
