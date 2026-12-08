# Department Library: Handover

A library management app for the SRM IST department library. **Only library staff sign in.** Students and faculty have no login; the librarian serves them at the desk.

## What it can do

| Area | What the librarian can do |
| --- | --- |
| **Dashboard** | See today's issues, active loans, books due today, overdue books and unpaid fines. Start an issue or return from the scan bar. |
| **Issue / return** | Issue, renew and return books. Mark a return as good, damaged or lost; the charge is shown before confirming. Scan QR codes with a camera or scanner. |
| **Books** | Add, edit, search and archive titles. Create copies with accession numbers, withdraw copies, print QR labels, import books from a spreadsheet. |
| **Members** | Add, edit and search students, faculty and staff. Block or unblock, check no-dues, graduate students, promote a class to the next year, import students from a spreadsheet. |
| **Reservations** | Reserve a book that is out; the next returned copy is held for that member. Record books members want the library to buy. |
| **Fines** | Record payments, waive with a reason, download receipt PDFs. |
| **Reports** | Overdue, current issues, history by member or book, inventory, popular books, fines, lost and damaged, reminder log. Administrators can download Excel or PDF. |
| **Settings** | Loan days and limits, fine rules, holidays, email templates, reminders, full data export, password change. |
| **Audit log** | See who changed what (administrators only). |

Press **Ctrl + K** on any page to search members and books.

There are two staff levels. A **librarian** runs the desk. An **administrator** can also manage staff accounts, change fine rules, export data and see the audit log.

Day-to-day instructions are in [docs/USER_MANUAL.md](docs/USER_MANUAL.md).

## Run it

You need Node.js 22 or newer and MySQL Server 8.

1. `npm ci`
2. Make sure `.env.local` exists (copy `.env.example`) and holds **your own** MySQL user and password. `DB_NAME` is the database to use (`library` on the original computer).
3. `npm run db:setup` creates the database and tables, and asks you to create an administrator account.
4. `npm run dev`, then open http://localhost:3000

For daily use: `npm run build` once, then `npm start`.

## Where things are

Built with Next.js, React, Tailwind CSS and MySQL.

| Folder | Contents |
| --- | --- |
| `app/admin/` | One folder per screen. `actions.ts` files handle form submissions. |
| `app/api/` | Imports, exports, search suggestions, reminders. |
| `app/(auth)/login/` | Sign-in. |
| `components/` | Shared UI, animations and the 3D books. |
| `lib/services/` | The library rules: lending, fines, reservations, books, members, settings. |
| `lib/auth/` | Passwords, sessions and permissions. |
| `db/` | `schema.sql` (tables) and `seed.sql` (default settings). |
| `tests/e2e/` | Browser tests of the main workflows. |
| `public/images/` | SRM logo and photos. |

Before changing code, read `AGENTS.md`: this Next.js version differs from older ones.

## Check your changes

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

`npm run test:e2e` clicks through the app in a browser. **It creates fake books and members**, so never run it on the real database. Point `DB_NAME` at a spare one, and set `E2E_EMAIL` and `E2E_PASSWORD` to an administrator in it.

The browser tests last passed on 8 December 2026, before the latest changes to the 3D book scene.

## Not done or not tested

- **Email** is not set up. Reminders are queued but not sent until `RESEND_API_KEY` and `EMAIL_FROM` are added to `.env.local`. Real sending has never been tried.
- **Reminders are not automatic** on a local computer. Use Settings → Maintenance → Send reminders now.
- **QR scanning** has not been tried with a real camera or scanner.
- **No online hosting** is set up; the app has only run on a local computer.
- **No version control** yet. Running `git init` before making changes is a good idea.

## Take care

- **The data is in MySQL, not in this folder.** Copying the folder does not copy books or members. See "Backup and restore" in [README.md](README.md).
- **Never share `.env.local`.** It holds the database password. Delete it from any copy of the folder you send to someone.
- The app used to run on Supabase. That old version is in a separate `library-supabase-backup` folder with old keys; you do not need it.
