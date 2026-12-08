import { expect, test, type Page } from "@playwright/test";
import mysql from "mysql2/promise";

/**
 * Every librarian workflow, end to end. Run against a disposable database: it creates records
 * and moves due dates into the past to exercise fines.
 *   E2E_EMAIL / E2E_PASSWORD  an administrator account
 *   DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME  the same database the app uses
 */
const email = process.env.E2E_EMAIL ?? "";
const password = process.env.E2E_PASSWORD ?? "";
const run = Date.now().toString().slice(-7);

const bookTitle = `Operating Systems ${run}`;
const single = `Single Copy Title ${run}`;
const asha = { register: `RA${run}01`, name: `Asha ${run}`, email: `asha${run}@srmist.edu.in` };
const bala = { register: `RA${run}02`, name: `Bala ${run}`, email: `bala${run}@srmist.edu.in` };

test.describe.configure({ mode: "serial" });
test.skip(!email || !password, "Set E2E_EMAIL and E2E_PASSWORD for a disposable database.");

let page: Page;
let accessions: string[] = [];
let singleAccession = "";
const problems: string[] = [];

async function sql(statement: string, values: unknown[] = []) {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1", port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "", allowPublicKeyRetrieval: true, database: process.env.DB_NAME || "department_library",
  });
  try {
    await connection.query(statement, values);
  } finally {
    await connection.end();
  }
}

const makeOverdue = (accession: string, days: number) =>
  sql("UPDATE loans l JOIN book_copies c ON c.id = l.copy_id SET l.due_date = DATE_SUB(UTC_DATE(), INTERVAL ? DAY) WHERE c.accession_no = ? AND l.status = 'active'", [days, accession]);

async function signIn(target: Page, userEmail: string, userPassword: string) {
  await target.goto("/login");
  await target.getByLabel("SRM email").fill(userEmail);
  await target.getByLabel("Password", { exact: true }).fill(userPassword);
  await target.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(target).toHaveURL(/\/admin\/dashboard/);
}

const status = () => page.getByRole("status").first();
const button = (name: string) => page.getByRole("button", { name, exact: true });

async function check(mode: "issue" | "return" | "renew", accession: string, register = "", condition = "ok") {
  await page.goto("/admin/issue-return");
  await page.getByLabel("Action").selectOption(mode);
  if (mode === "issue") await page.getByLabel("Member register number").fill(register);
  await page.getByLabel("Book accession / QR number").fill(accession);
  if (mode === "return") await page.getByLabel("Returned condition").selectOption(condition);
  await button("Check and continue").click();
}

async function issue(accession: string, register: string) {
  await check("issue", accession, register);
  await button("Confirm issue").click();
  await expect(status()).toContainText("Book issued successfully");
}

async function giveBack(accession: string, condition = "ok") {
  await check("return", accession, "", condition);
  await button("Confirm return").click();
  await expect(status()).toContainText("Book returned successfully");
}

async function addBook(title: string, copies: number, price: number) {
  await page.goto("/admin/books/new");
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Author").fill("A. Author");
  await page.getByLabel("Price (₹)").fill(String(price));
  await button("Save book").click();
  await expect(status()).toContainText("Book saved");
  await page.getByLabel("Add copies").fill(String(copies));
  await button("Generate accession numbers").click();
  await expect(status()).toContainText(`Added ${copies}`);
  return page.locator(".panel .mono").allTextContents();
}

async function addMember(member: typeof asha) {
  await page.goto("/admin/members/new");
  await page.getByLabel("Register number").fill(member.register);
  await page.getByLabel("Full name").fill(member.name);
  await page.getByLabel("Email").fill(member.email);
  await page.getByLabel("Programme").fill(`BTECH-${run}`);
  await page.getByLabel("Year").fill("2");
  await button("Save member").click();
  await expect(status()).toContainText("Member record updated");
}

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (error) => problems.push(`${page.url()} ${error.message}`));
  page.on("response", (response) => { if (response.status() >= 500) problems.push(`${response.status()} ${response.url()}`); });
});

test.afterAll(async () => { await page?.close(); });

test("signed-out visitors are sent to sign in, and a wrong password is refused", async () => {
  await page.goto("/admin/books");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("SRM email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password");
  await button("Sign in").click();
  await expect(page.getByRole("alert").filter({ hasText: /./ })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await signIn(page, email, password);
  await expect(page.getByRole("heading", { name: "Library dashboard" })).toBeVisible();
  expect((await page.request.get("/api/lookup?type=member&q=as")).status()).toBe(200);
});

test("books and copies can be added, edited and searched", async () => {
  accessions = await addBook(bookTitle, 3, 500);
  expect(accessions).toHaveLength(3);
  [singleAccession] = await addBook(single, 1, 300);

  await page.goto(`/admin/books?q=${encodeURIComponent(bookTitle)}`);
  await page.getByRole("link", { name: bookTitle }).click();
  await page.getByLabel("Shelf location").fill("CS-12");
  await button("Save book").click();
  await expect(page.getByLabel("Shelf location")).toHaveValue("CS-12");

  const withdraw = page.getByRole("button", { name: "Withdraw" }).last();
  await withdraw.click();
  await button("Confirm withdraw").click();
  await expect(button("Put back on shelf")).toBeVisible();
  await button("Put back on shelf").click();
  await expect(button("Put back on shelf")).toHaveCount(0);

  await button("Archive catalogue record").click();
  await button("Click again to archive").click();
  await expect(status()).toContainText("Book archived");
  await page.getByRole("link", { name: bookTitle }).click();
  await button("Restore record").click();
  await expect(button("Archive catalogue record")).toBeVisible();
});

test("members can be added and both spreadsheets imported", async () => {
  await addMember(asha);
  await addMember(bala);

  await page.goto("/admin/members/new");
  await page.getByLabel("Register number").fill(asha.register);
  await page.getByLabel("Full name").fill("Duplicate");
  await page.getByLabel("Email").fill(`dup${run}@srmist.edu.in`);
  await button("Save member").click();
  await expect(page.getByRole("alert").filter({ hasText: "already belongs" })).toBeVisible();

  await page.goto("/admin/members");
  await page.getByLabel("Spreadsheet file").setInputFiles({ name: "students.csv", mimeType: "text/csv", buffer: Buffer.from(`register_no,name,email,programme,year\nRA${run}03,Chitra ${run},chitra${run}@srmist.edu.in,MCA,1\n`) });
  await button("Import 1 valid rows").click();
  await expect(status()).toContainText("1 students imported");

  await page.goto("/admin/books");
  await page.getByLabel("Spreadsheet file").setInputFiles({ name: "books.csv", mimeType: "text/csv", buffer: Buffer.from(`title,author,category,price,copies\nImported Title ${run},B. Writer,Databases,250,2\n`) });
  await button("Import 1 valid rows").click();
  await expect(status()).toContainText("1 books imported; 2 copies added");
});

test("a book is issued, renewed and returned late, and the fine is paid", async () => {
  await page.goto("/admin/dashboard");
  await page.getByLabel("Scan book barcode or type member register number").fill(asha.register);
  await button("Issue").click();
  await expect(page.getByLabel("Member register number")).toHaveValue(asha.register);
  await page.getByLabel("Book accession / QR number").fill(accessions[0]);
  await button("Check and continue").click();
  await button("Confirm issue").click();
  await expect(status()).toContainText("Book issued successfully");

  await check("issue", accessions[0], bala.register);
  await expect(page.getByRole("alert").filter({ hasText: "not available" })).toBeVisible();

  await check("renew", accessions[0]);
  await button("Confirm renewal").click();
  await expect(status()).toContainText("Loan renewed");

  await makeOverdue(accessions[0], 20);
  await page.goto("/admin/dashboard");
  await expect(page.getByRole("cell", { name: bookTitle }).first()).toBeVisible();
  await check("renew", accessions[0]);
  await expect(page.getByRole("alert").filter({ hasText: /renew/i })).toBeVisible();
  await giveBack(accessions[0]);
  await expect(status()).toContainText("A fine of");

  await page.goto(`/admin/fines?status=unpaid&q=${asha.register}`);
  await button("Record payment").click();
  await expect(status()).toContainText("Payment recorded");
  await page.goto(`/admin/fines?status=paid&q=${asha.register}`);
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download receipt PDF" }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
});

test("damaged and lost returns charge the member, and a fine can be waived", async () => {
  await issue(accessions[1], bala.register);
  await giveBack(accessions[1], "damaged");
  await expect(status()).toContainText("₹125");
  await page.goto(`/admin/fines?status=unpaid&q=${bala.register}`);
  await page.getByLabel("Waive amount").fill("125");
  await page.getByLabel("Reason (required)").fill("Binding was already loose");
  await button("Waive").click();
  await expect(status()).toContainText("Waiver recorded");

  await issue(accessions[2], bala.register);
  await giveBack(accessions[2], "lost");
  await expect(status()).toContainText("₹550");
  // Fines above the limit stop further borrowing until they are paid.
  await check("issue", accessions[0], bala.register);
  await expect(page.getByRole("alert").filter({ hasText: "Unpaid fines" })).toBeVisible();
  await page.goto(`/admin/fines?status=unpaid&q=${bala.register}`);
  await button("Record payment").click();
  await expect(status()).toContainText("Payment recorded");
});

test("a reservation holds the returned copy for the next member", async () => {
  await issue(singleAccession, asha.register);
  await page.goto("/admin/reservations");
  const form = page.locator("form").filter({ has: button("Reserve book") });
  await form.getByLabel("Member register number").fill(bala.register);
  await form.getByLabel("Book", { exact: true }).fill(single);
  await page.getByRole("option").filter({ hasText: single }).click();
  await button("Reserve book").click();
  await expect(status()).toContainText(`Reserved ${single}`);

  await giveBack(singleAccession);
  await check("issue", singleAccession, asha.register);
  await expect(page.getByRole("alert").filter({ hasText: "reserved for another member" })).toBeVisible();
  await page.goto("/admin/reservations");
  await expect(page.getByRole("row").filter({ hasText: single })).toContainText("Ready");
  await issue(singleAccession, bala.register);

  await page.goto("/admin/reservations");
  const second = page.locator("form").filter({ has: button("Reserve book") });
  await second.getByLabel("Member register number").fill(asha.register);
  await second.getByLabel("Book", { exact: true }).fill(single);
  await page.getByRole("option").filter({ hasText: single }).click();
  await button("Reserve book").click();
  await page.getByRole("row").filter({ hasText: single }).getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("row").filter({ hasText: single }).getByRole("button", { name: "Click again" }).click();
  await expect(status()).toContainText("Reservation cancelled");
  await button("Release expired holds").click();
  await expect(status()).toContainText("expired hold");

  const request = page.locator("form").filter({ has: button("Add request") });
  await request.getByLabel("Requested by (register number)").fill(asha.register);
  await request.getByLabel("Title").fill(`Requested ${run}`);
  await button("Add request").click();
  await expect(status()).toContainText("Book request recorded");
  await page.locator("article").filter({ hasText: `Requested ${run}` }).getByRole("button", { name: "Approve" }).click();
  await expect(page.locator("article").filter({ hasText: `Requested ${run}` })).toContainText("Approved");
  await giveBack(singleAccession);
});

test("a blocked member cannot borrow, and students can be promoted", async () => {
  await page.goto(`/admin/members?q=${asha.register}`);
  await page.getByRole("link", { name: "View" }).click();
  await button("Block member").click();
  await button("Click again to block").click();
  await expect(button("Unblock member")).toBeVisible();
  await check("issue", accessions[0], asha.register);
  await expect(page.getByRole("alert").filter({ hasText: "not active" })).toBeVisible();
  await page.goto(`/admin/members?q=${asha.register}`);
  await page.getByRole("link", { name: "View" }).click();
  await button("Unblock member").click();
  await expect(button("Block member")).toBeVisible();

  await page.goto("/admin/members");
  await page.getByLabel("Promote programme").fill(`BTECH-${run}`);
  await page.getByLabel("From year").fill("2");
  await button("Promote students").click();
  await button("Click again to promote").click();
  await expect(status()).toContainText("Promoted 2 students");
});

test("settings, holidays, templates, fine rules and reminders work", async () => {
  await page.goto("/admin/settings?tab=borrowing");
  await page.getByLabel("max renewals").fill("2");
  await button("Save borrowing settings").click();
  await expect(status()).toContainText("Changes saved");
  await expect(page.getByLabel("max renewals")).toHaveValue("2");
  await button("Reset group").click();
  await button("Click again to reset").click();
  await expect(page.getByLabel("max renewals")).toHaveValue("1");

  for (const tab of ["reminders", "academic", "library", "system"]) {
    await page.goto(`/admin/settings?tab=${tab}`);
    await button(`Save ${tab} settings`).click();
    await expect(status()).toContainText("Changes saved");
  }

  await page.goto("/admin/settings?tab=library");
  const day = `2031-0${1 + (Number(run) % 9)}-1${Number(run) % 10}`;
  await sql("DELETE FROM holidays WHERE holiday_date = ?", [day]);
  await page.getByLabel("Date").fill(day);
  await page.getByLabel("Reason").fill(`Founders day ${run}`);
  await button("Add holiday").click();
  const holiday = page.getByRole("listitem").filter({ hasText: `Founders day ${run}` });
  await holiday.getByRole("button", { name: "Remove" }).click();
  await holiday.getByRole("button", { name: "Click again" }).click();
  await expect(holiday).toHaveCount(0);

  await page.goto("/admin/settings?tab=templates");
  await page.getByRole("button", { name: "Save template" }).first().click();
  await expect(status()).toContainText("Changes saved");

  await page.goto("/admin/settings?tab=fines");
  await button("Preview and confirm fine rules").click();
  await expect(page.getByRole("dialog")).toContainText("Student estimate");
  await button("Confirm and save").click();
  await expect(status()).toContainText("Changes saved");

  await page.goto("/admin/settings?tab=maintenance");
  const exported = page.waitForEvent("download");
  await button("Export JSON").click();
  const file = await (await exported).path();
  await page.locator('input[type="file"]').setInputFiles({ name: "settings.json", mimeType: "application/json", buffer: (await import("node:fs")).readFileSync(file) });
  await page.waitForLoadState("networkidle");
  await expect(button("Export JSON")).toBeVisible();
  await button("Run reminders now (dry run)").click();
  await expect(page.getByText(/Reminder preview · \d+ recipient/)).toBeVisible();
  await button("Send reminders now").click();
  await button("Click again to send").click();
  await expect(status()).toContainText("reminder(s) queued");
});

test("reports, exports, labels, audit log and search work", async () => {
  for (const kind of ["overdue", "current-issues", "history-member", "history-book", "inventory", "popular-books", "fines", "lost-damaged", "reminder-log"]) {
    await page.goto(`/admin/reports?kind=${kind}`);
    await expect(page.getByRole("link", { name: "Download Excel" }), kind).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "could not be loaded" }), kind).toHaveCount(0);
  }
  for (const url of [
    "/api/exports/reports?kind=inventory&from=2020-01-01&to=2035-01-01&format=xlsx",
    "/api/exports/reports?kind=fines&from=2020-01-01&to=2035-01-01&format=pdf",
    "/api/exports/full?format=xlsx", "/api/exports/full?format=csv", "/api/exports/qr-labels", "/api/health",
  ]) {
    expect((await page.request.get(url)).status(), url).toBe(200);
  }

  await page.goto("/admin/audit-log?entity=loans");
  await expect(page.getByRole("heading", { level: 2 }).first()).toBeVisible();

  await page.goto("/admin/dashboard");
  await page.keyboard.press("Control+k");
  await expect(page.getByLabel("Search members and books")).toBeFocused();
  await page.keyboard.type(asha.register);
  await page.getByRole("option").filter({ hasText: asha.name }).click();
  await expect(page.getByRole("heading", { name: asha.name })).toBeVisible();
});

test("a librarian account has no administrator access; password change and sign out work", async ({ browser }) => {
  const staff = { email: `staff${run}@srmist.edu.in`, password: "Counter@12345", next: "Counter@67890" };
  await page.goto("/admin/members/new");
  await page.getByLabel("Role").selectOption("librarian");
  await page.getByLabel("Full name").fill(`Counter ${run}`);
  await page.getByLabel("Email").fill(staff.email);
  await page.getByLabel("Password", { exact: true }).fill(staff.password);
  await button("Save member").click();
  await expect(status()).toContainText("Member record updated");

  const context = await browser.newContext();
  const counter = await context.newPage();
  await signIn(counter, staff.email, staff.password);
  await expect(counter.getByRole("link", { name: "Audit log" })).toHaveCount(0);
  await counter.goto("/admin/audit-log");
  await expect(counter).toHaveURL(/\/admin\/dashboard/);

  await counter.goto("/admin/settings?tab=account");
  await counter.getByLabel("Current password").fill(staff.password);
  await counter.getByLabel("New password", { exact: true }).fill(staff.next);
  await counter.getByLabel("Repeat new password").fill(staff.next);
  await counter.getByRole("button", { name: "Update password" }).click();
  await expect(counter.getByRole("status")).toContainText("Changes saved");
  await counter.getByRole("button", { name: /Account menu/ }).click();
  await counter.getByRole("button", { name: "Sign out" }).click();
  await expect(counter).toHaveURL(/\/login/);
  await signIn(counter, staff.email, staff.next);
  await context.close();
});

test("no page raised an error", async () => {
  expect(problems).toEqual([]);
});
