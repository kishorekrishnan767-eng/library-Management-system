-- Default library settings. INSERT IGNORE keeps anything already customised.

INSERT IGNORE INTO settings (`key`, value, default_value, group_name, description) VALUES
  ('loan_days', '{"student":14,"faculty":30,"librarian":30,"admin":30,"super_admin":30}', '{"student":14,"faculty":30,"librarian":30,"admin":30,"super_admin":30}', 'borrowing', 'Loan period in calendar days by role'),
  ('max_books', '{"student":3,"faculty":5,"librarian":5,"admin":5,"super_admin":5}', '{"student":3,"faculty":5,"librarian":5,"admin":5,"super_admin":5}', 'borrowing', 'Maximum active loans by role'),
  ('max_renewals', '1', '1', 'borrowing', 'Maximum renewals per loan'),
  ('renewal_days', '7', '7', 'borrowing', 'Days added for an approved renewal'),
  ('renew_if_reserved', 'false', 'false', 'borrowing', 'Whether renewals are allowed while another member waits'),
  ('renew_when_overdue', 'false', 'false', 'borrowing', 'Whether an overdue loan may be renewed'),
  ('reservation_hold_days', '2', '2', 'borrowing', 'Calendar days to hold a reserved copy'),
  ('grace_days', '0', '0', 'borrowing', 'Overdue grace period'),
  ('extend_to_working_day', 'true', 'true', 'borrowing', 'Move due dates forward to a working day'),
  ('block_if_overdue', 'true', 'true', 'borrowing', 'Prevent new loans when a member has an overdue loan'),
  ('block_fine_limit', '100', '100', 'borrowing', 'Unpaid fine threshold for new loans'),
  ('semester_return_deadline', 'null', 'null', 'borrowing', 'Optional semester return deadline'),
  ('fines_enabled', 'true', 'true', 'fines', 'Enable overdue fines for new loans'),
  ('faculty_exempt', 'true', 'true', 'fines', 'Exempt faculty from overdue fines for new loans'),
  ('cap_type', '"book_price"', '"book_price"', 'fines', 'Fine cap type: flat, book_price, or none'),
  ('cap_value', '0', '0', 'fines', 'Fine cap value for flat caps'),
  ('count_holidays', 'false', 'false', 'fines', 'Count non-working days as chargeable fine days'),
  ('lost_processing_fee', '50', '50', 'fines', 'Processing charge added to the book price when lost'),
  ('damaged_percent', '25', '25', 'fines', 'Book price percentage charged for damaged copies'),
  ('due_soon_enabled', 'true', 'true', 'reminders', 'Send due-soon reminders'),
  ('days_before_due', '2', '2', 'reminders', 'Days before due date for due-soon reminders'),
  ('due_today_enabled', 'true', 'true', 'reminders', 'Send due-today reminders'),
  ('overdue_enabled', 'true', 'true', 'reminders', 'Send overdue reminders'),
  ('overdue_every_days', '3', '3', 'reminders', 'Days between overdue reminders'),
  ('escalation_enabled', 'true', 'true', 'reminders', 'Send overdue escalation notices'),
  ('escalate_after_days', '7', '7', 'reminders', 'Overdue day threshold for escalation'),
  ('reservation_ready_enabled', 'true', 'true', 'reminders', 'Send reservation ready notices'),
  ('reservation_expiry_enabled', 'true', 'true', 'reminders', 'Send reservation expiry notices'),
  ('send_hour_ist', '8', '8', 'reminders', 'Daily reminder delivery hour in IST'),
  ('register_no_regex', '"^[A-Za-z0-9-]{4,30}$"', '"^[A-Za-z0-9-]{4,30}$"', 'academic', 'Register number validation pattern'),
  ('allowed_email_domain', '""', '""', 'academic', 'Allowed sign-in email domain; empty allows any domain'),
  ('semester_start', 'null', 'null', 'academic', 'Current semester start date'),
  ('semester_end', 'null', 'null', 'academic', 'Current semester end date'),
  ('semesters_per_year', '2', '2', 'academic', 'Number of semesters advanced during promotion'),
  ('sunday_closed', 'true', 'true', 'library', 'Whether the library is closed on Sundays'),
  ('working_hours', '{"monday":"09:00-17:00","tuesday":"09:00-17:00","wednesday":"09:00-17:00","thursday":"09:00-17:00","friday":"09:00-17:00","saturday":"09:00-13:00","sunday":null}', '{"monday":"09:00-17:00","tuesday":"09:00-17:00","wednesday":"09:00-17:00","thursday":"09:00-17:00","friday":"09:00-17:00","saturday":"09:00-13:00","sunday":null}', 'library', 'Library opening hours by weekday'),
  ('college_name', '"Department Library"', '"Department Library"', 'system', 'Library display name'),
  ('email_sender_name', '"Department Library"', '"Department Library"', 'system', 'Email sender display name'),
  ('email_sender_address', '""', '""', 'system', 'Verified sender address'),
  ('backup_note', '""', '""', 'system', 'Operational backup notes');

INSERT INTO fine_slabs (id, role, from_day, to_day, rate_per_day, active)
SELECT UUID(), NULL, s.from_day, s.to_day, s.rate, TRUE FROM (
  SELECT 1 AS from_day, 7 AS to_day, 1 AS rate UNION ALL SELECT 8, 14, 2 UNION ALL SELECT 15, 30, 5 UNION ALL SELECT 31, NULL, 10
) AS s WHERE NOT EXISTS (SELECT 1 FROM fine_slabs);

INSERT IGNORE INTO categories (name) VALUES
  ('Computer Science'), ('Engineering'), ('Mathematics'), ('Physics'), ('Business'), ('Literature'), ('Reference'), ('Other');

INSERT IGNORE INTO message_templates (id, type, subject, body, active) VALUES
  (UUID(), 'issue_confirmation', 'Book issued: {{book_title}}', '<p>Hello {{student_name}},</p><p>{{book_title}} is due on {{due_date}}.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'due_soon', 'Book due soon: {{book_title}}', '<p>Hello {{student_name}},</p><p>{{book_title}} is due on {{due_date}}.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'due_today', 'Book due today: {{book_title}}', '<p>Hello {{student_name}},</p><p>Please return {{book_title}} today.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'overdue', 'Overdue book: {{book_title}}', '<p>Hello {{student_name}},</p><p>{{book_title}} was due on {{due_date}}. Current fine estimate: {{fine_amount}}.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'escalation_advisor', 'Overdue loan escalation: {{student_name}}', '<p>{{student_name}} ({{register_no}}) has an overdue book: {{book_title}}. Days overdue: {{days_overdue}}.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'staff_digest', 'Overdue loan digest: {{days_overdue}} days or more', '<p>Overdue loan escalation summary is available in the staff dashboard.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'reservation_ready', 'Reserved book ready: {{book_title}}', '<p>Hello {{student_name}},</p><p>{{book_title}} is ready for collection.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'reservation_expiring', 'Reservation expires tomorrow: {{book_title}}', '<p>Hello {{student_name}},</p><p>Your hold on {{book_title}} expires on {{due_date}}. Please collect it before then.</p><p>{{library_name}}</p>', TRUE),
  (UUID(), 'fine_receipt', 'Fine payment receipt {{receipt_no}}', '<p>Hello {{student_name}},</p><p>Payment received for {{book_title}}. Receipt: {{receipt_no}}.</p><p>{{library_name}}</p>', TRUE);

INSERT IGNORE INTO sequences (name, value) VALUES ('accession', 0), ('receipt', 0);
