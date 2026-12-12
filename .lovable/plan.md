# Branded authentication emails

## Scope
Set up all six authentication email templates for Estimating Hub using the verified sender domain `notify.exhibithappy.com`: account confirmation, invitation, password reset, magic link, email change and reauthentication.

## Changes
- Generate the supported managed authentication email templates and sending handler.
- Match the existing Exhibit Happy branding, with a white email background, readable typography and styled action buttons.
- Use clear subjects and preview text for each email purpose.
- Preserve secure authentication links and all six supported email actions.
- Verify template rendering, required dependencies, legacy checksums and the current app checks before committing.

## Boundaries
- Do not send test emails or email any staff account as part of this setup.
- Do not change passwords, sign-in methods, live data or legacy files.
- Keep the earlier sign-in fixes and Step 8b handoff separate from this email-template request.
- Publish the app after verification so the new email handler is available on the published site; confirm activation in More → Emails.

## Technical details
Use the managed authentication scaffold and its generated `createAuthEmailHandler` route. Customize the generated React Email templates without introducing email queues, database tables or third-party email providers. Keep generated sender-domain, API-key and sending-URL configuration intact.