# Mbolah

## Supabase setup

1. Create a Supabase project and copy its project URL, anon/publishable key, and service-role key into `.env.local`:

   ```env
   SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   SUPABASE_SECRET_KEY=YOUR_SERVER_SIDE_SECRET_KEY
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   NEXT_PUBLIC_SITE_URL=http://localhost:3000
   ```

   The `NEXT_PUBLIC_` Supabase URL and publishable key are used by browser Realtime calls and are safe to expose. The older `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` variables are also accepted. Keep `SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` server-side only; never expose or commit them.

2. Run the SQL files in `supabase/migrations/` in filename order in the Supabase SQL Editor. If the initial schema is already installed, also run any newer migration files, including the Realtime call policy migration.
3. In Supabase Authentication settings, enable email confirmations for the Email provider. Add the local and deployed `/auth/callback` URLs to the allowed redirect URLs. Configure an SMTP provider for reliable delivery; confirmation links are sent to the user's Gmail address.
4. Start the app with `npm run dev`. New registrations must confirm their email before signing in. Users can request a password reset from the login page; the recovery email returns through `/auth/callback`.
5. To copy existing local JSON records and uploads to Supabase, set `NEXT_PUBLIC_SITE_URL` to the deployed app URL and run:

   ```powershell
   npm run import:legacy -- --confirm-invites
   ```

   This imports profiles without copying legacy plaintext passwords, moves server/chat records and upload files, and emails an invitation to existing users so each can set a new password. Run the import before deleting the local `data/` and `public/uploads/` copies. Re-running the import updates the database records and does not resend invitations for users already in Supabase Auth.

The application uses Supabase Auth for accounts and sessions, Postgres for profiles/servers/messages, and the public `chat-uploads` Storage bucket for attachments and profile media.

## Vercel calls

1. Add `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the Vercel project for the environments you deploy, then redeploy. These must match the Supabase project; never add the secret key with a `NEXT_PUBLIC_` prefix.
2. Run `supabase/migrations/20261225161500_realtime_call_policies.sql` in the Supabase SQL Editor if the earlier migrations are already applied.
3. In Supabase Realtime settings, disable public channel access so private-channel authorization uses the migration's policies.

The call signaling transport uses Supabase Realtime so it works across Vercel function instances. If signaling connects but audio/video still cannot establish on some networks, configure a TURN relay; STUN alone cannot traverse every NAT or firewall.

## Icon attribution

The interface uses Solar icons by 480 Design through `@icons-d2/react`, licensed under CC BY 4.0. See the package's `LICENSE-ICONS.md` for attribution details.
