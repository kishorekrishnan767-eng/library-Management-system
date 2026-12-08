-- Department Library schema (MySQL 8). Safe to run repeatedly.
-- Timestamps are stored in UTC; calendar dates (due dates, holidays) are IST dates.

CREATE TABLE IF NOT EXISTS profiles (
  id CHAR(36) PRIMARY KEY,
  register_no VARCHAR(50) UNIQUE,
  name VARCHAR(200) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  phone VARCHAR(40),
  role ENUM('student','faculty','librarian','admin','super_admin') NOT NULL DEFAULT 'student',
  password_hash VARCHAR(255),
  programme VARCHAR(150),
  department VARCHAR(150),
  year TINYINT,
  semester TINYINT,
  section VARCHAR(80),
  batch VARCHAR(80),
  advisor_id CHAR(36),
  status ENUM('active','graduated','blocked') NOT NULL DEFAULT 'active',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT profiles_year CHECK (year BETWEEN 1 AND 6),
  CONSTRAINT profiles_semester CHECK (semester BETWEEN 1 AND 12),
  FOREIGN KEY (advisor_id) REFERENCES profiles(id) ON DELETE SET NULL,
  INDEX (name), INDEX (department, year, section)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  INDEX (expires_at)
);

CREATE TABLE IF NOT EXISTS categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS books (
  id CHAR(36) PRIMARY KEY,
  title VARCHAR(500) NOT NULL,
  author VARCHAR(300),
  isbn VARCHAR(32),
  category_id INT,
  publisher VARCHAR(300),
  edition VARCHAR(100),
  publication_year SMALLINT,
  price DECIMAL(10,2),
  shelf_location VARCHAR(120),
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL,
  INDEX (title), INDEX (isbn)
);

CREATE TABLE IF NOT EXISTS book_copies (
  id CHAR(36) PRIMARY KEY,
  book_id CHAR(36) NOT NULL,
  copy_no INT NOT NULL,
  accession_no VARCHAR(100) NOT NULL UNIQUE,
  status ENUM('available','issued','on_hold','lost','damaged','withdrawn') NOT NULL DEFAULT 'available',
  condition_note VARCHAR(500),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE (book_id, copy_no),
  FOREIGN KEY (book_id) REFERENCES books(id),
  INDEX (book_id, status)
);

CREATE TABLE IF NOT EXISTS loans (
  id CHAR(36) PRIMARY KEY,
  copy_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  issued_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  issued_by CHAR(36),
  due_date DATE NOT NULL,
  returned_at DATETIME(3),
  returned_to CHAR(36),
  renewals_count INT NOT NULL DEFAULT 0,
  status ENUM('active','returned','lost') NOT NULL DEFAULT 'active',
  rules_snapshot JSON NOT NULL,
  fine_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  -- Filled only while the loan is active, so a copy can never be on loan twice.
  active_copy CHAR(36) AS (IF(status = 'active', copy_id, NULL)) VIRTUAL,
  UNIQUE (active_copy),
  FOREIGN KEY (copy_id) REFERENCES book_copies(id),
  FOREIGN KEY (user_id) REFERENCES profiles(id),
  FOREIGN KEY (issued_by) REFERENCES profiles(id) ON DELETE SET NULL,
  FOREIGN KEY (returned_to) REFERENCES profiles(id) ON DELETE SET NULL,
  INDEX (user_id, status), INDEX (status, due_date), INDEX (issued_at)
);

CREATE TABLE IF NOT EXISTS reservations (
  id CHAR(36) PRIMARY KEY,
  book_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  status ENUM('waiting','ready','fulfilled','cancelled','expired') NOT NULL DEFAULT 'waiting',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  ready_at DATETIME(3),
  hold_expires_at DATE,
  copy_id CHAR(36),
  fulfilled_loan_id CHAR(36),
  open_key VARCHAR(80) AS (IF(status IN ('waiting','ready'), CONCAT(user_id, ':', book_id), NULL)) VIRTUAL,
  UNIQUE (open_key),
  FOREIGN KEY (book_id) REFERENCES books(id),
  FOREIGN KEY (user_id) REFERENCES profiles(id),
  FOREIGN KEY (copy_id) REFERENCES book_copies(id) ON DELETE SET NULL,
  FOREIGN KEY (fulfilled_loan_id) REFERENCES loans(id) ON DELETE SET NULL,
  INDEX (book_id, status, created_at)
);

CREATE TABLE IF NOT EXISTS fines (
  id CHAR(36) PRIMARY KEY,
  loan_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  reason ENUM('overdue','lost','damaged') NOT NULL,
  status ENUM('unpaid','paid','waived') NOT NULL DEFAULT 'unpaid',
  paid_at DATETIME(3),
  receipt_no VARCHAR(40) UNIQUE,
  waived_by CHAR(36),
  waive_reason VARCHAR(500),
  waived_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (loan_id) REFERENCES loans(id),
  FOREIGN KEY (user_id) REFERENCES profiles(id),
  FOREIGN KEY (waived_by) REFERENCES profiles(id) ON DELETE SET NULL,
  INDEX (user_id, status), INDEX (status, created_at)
);

CREATE TABLE IF NOT EXISTS settings (
  `key` VARCHAR(100) PRIMARY KEY,
  value JSON NOT NULL,
  default_value JSON NOT NULL,
  group_name ENUM('borrowing','fines','reminders','academic','library','system') NOT NULL,
  description VARCHAR(300),
  updated_by CHAR(36),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
);

CREATE TABLE IF NOT EXISTS fine_slabs (
  id CHAR(36) PRIMARY KEY,
  role ENUM('student','faculty'),
  from_day INT NOT NULL,
  to_day INT,
  rate_per_day DECIMAL(10,2) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS holidays (
  id CHAR(36) PRIMARY KEY,
  holiday_date DATE NOT NULL UNIQUE,
  reason VARCHAR(300) NOT NULL
);

CREATE TABLE IF NOT EXISTS message_templates (
  id CHAR(36) PRIMARY KEY,
  type VARCHAR(60) NOT NULL UNIQUE,
  subject VARCHAR(300) NOT NULL,
  body TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS notifications (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  type VARCHAR(60) NOT NULL,
  subject VARCHAR(500) NOT NULL,
  body TEXT NOT NULL,
  status ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
  dedupe_key VARCHAR(190) NOT NULL UNIQUE,
  loan_id CHAR(36),
  attempts INT NOT NULL DEFAULT 0,
  last_error VARCHAR(1000),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  sent_at DATETIME(3),
  claimed_at DATETIME(3),
  FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (loan_id) REFERENCES loans(id) ON DELETE SET NULL,
  INDEX (status, created_at)
);

CREATE TABLE IF NOT EXISTS book_requests (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  title VARCHAR(500) NOT NULL,
  author VARCHAR(300),
  reason VARCHAR(1000),
  status ENUM('pending','approved','rejected','ordered') NOT NULL DEFAULT 'pending',
  reviewed_by CHAR(36),
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  FOREIGN KEY (reviewed_by) REFERENCES profiles(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  actor_id CHAR(36),
  action VARCHAR(60) NOT NULL,
  entity VARCHAR(60) NOT NULL,
  entity_id VARCHAR(100) NOT NULL,
  `before` JSON,
  `after` JSON,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  INDEX (created_at), INDEX (entity, entity_id)
);

CREATE TABLE IF NOT EXISTS sequences (
  name VARCHAR(40) PRIMARY KEY,
  value BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS api_rate_limits (
  bucket_key CHAR(64) PRIMARY KEY,
  window_started_at DATETIME(3) NOT NULL,
  request_count INT NOT NULL DEFAULT 0
);
