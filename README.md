# Department Library (SRM IST)

A library management system for the librarian's desk: catalogue and copies, members, issue / renew / return, reservations, fines and receipts, reports, imports, QR labels, reminders and an audit log. Only library staff sign in; students and faculty are served at the counter.

Built with Next.js and MySQL 8.

## Setup

1. Install Node.js (22 recommended) and MySQL Server 8.
2. Install packages:

   ```powershell
   npm ci
   ```

3. Copy `.env.example` to `.env.local` if it does not exist, and set `DB_PASSWORD` to your MySQL password. Do not share this file.
4. Create the database, tables, default settings and your administrator account. The command asks for your name, email and a password:

   ```powershell
   npm run db:setup
   ```

5. Start the app and open http://localhost:3000.

   ```powershell
   npm run dev
   ```

For everyday use run `npm run build` once, then `npm start`.

`npm run db:setup` is safe to run again: it keeps existing data and settings.

## Optional settings in `.env.local`

| Variable | Purpose |
| --- | --- |
| `RESEND_API_KEY`, `EMAIL_FROM` | Send email reminders. Without them reminders are queued, not sent. |
| `CRON_SECRET` | Lets a scheduler call `GET /api/cron/daily` with `Authorization: Bearer <secret>`. |
| `ALLOWED_EMAIL_DOMAIN` | Restrict imported member emails to one domain. |

On a single library computer there is no automatic scheduler. Send reminders from **Settings → Maintenance → Send reminders now**, or add a daily Windows Task Scheduler job that calls the URL above.

## Backup and restore

Back up regularly and keep the file somewhere private, because it contains member details:

```powershell
mysqldump -u root -p --single-transaction --result-file=library-backup.sql department_library
```

Restore into an empty database:

```powershell
mysql -u root -p -e "CREATE DATABASE department_library_restore"
cmd /c "mysql -u root -p department_library_restore < library-backup.sql"
```

## Checks

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run test:e2e` runs every librarian workflow in a browser. It **creates records and changes due dates**, so point `DB_NAME` at a throwaway database and set `E2E_EMAIL` and `E2E_PASSWORD` to an administrator in it.

Staff guide: [docs/USER_MANUAL.md](docs/USER_MANUAL.md)
