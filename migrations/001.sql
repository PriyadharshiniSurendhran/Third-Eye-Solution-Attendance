CREATE TABLE users (
 id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
 role TEXT NOT NULL CHECK(role IN ('ADMIN','EMPLOYEE')), password TEXT NOT NULL,
 must_change INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 1,
 name TEXT NOT NULL, department TEXT, designation TEXT, phone TEXT, email TEXT,
 joined TEXT, start TEXT, end TEXT, days TEXT, barcode TEXT UNIQUE, photo INTEGER REFERENCES files(id)
);
CREATE TABLE settings (id INTEGER PRIMARY KEY CHECK(id=1), timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata', grace INTEGER NOT NULL DEFAULT 10, start TEXT NOT NULL DEFAULT '09:00', end TEXT NOT NULL DEFAULT '18:00', days TEXT NOT NULL DEFAULT '1,2,3,4,5', max_upload INTEGER NOT NULL DEFAULT 5242880);
INSERT INTO settings(id) VALUES (1);
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE attempts (address TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE holidays (date TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE files (id INTEGER PRIMARY KEY, owner INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL, mime TEXT NOT NULL, content BLOB NOT NULL);
CREATE TABLE attendance (id INTEGER PRIMARY KEY, employee INTEGER NOT NULL REFERENCES users(id), date TEXT NOT NULL, scheduled_in TEXT NOT NULL, scheduled_out TEXT NOT NULL, check_in TEXT NOT NULL, check_out TEXT, late INTEGER NOT NULL DEFAULT 0, early INTEGER NOT NULL DEFAULT 0, overtime INTEGER NOT NULL DEFAULT 0, permission INTEGER NOT NULL DEFAULT 0, UNIQUE(employee,date));
CREATE TABLE tasks (id INTEGER PRIMARY KEY, employee INTEGER NOT NULL REFERENCES users(id), title TEXT NOT NULL, description TEXT NOT NULL, priority TEXT NOT NULL, assigned TEXT NOT NULL, due TEXT NOT NULL, mandatory INTEGER NOT NULL, attachment INTEGER REFERENCES files(id), status TEXT NOT NULL DEFAULT 'Assigned');
CREATE TABLE submissions (id INTEGER PRIMARY KEY, task INTEGER NOT NULL REFERENCES tasks(id), description TEXT NOT NULL, file INTEGER REFERENCES files(id), created TEXT NOT NULL);
CREATE TABLE reviews (id INTEGER PRIMARY KEY, submission INTEGER NOT NULL REFERENCES submissions(id), admin INTEGER NOT NULL REFERENCES users(id), status TEXT NOT NULL, comment TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE requests (id INTEGER PRIMARY KEY, employee INTEGER NOT NULL REFERENCES users(id), type TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, start_time TEXT, end_time TEXT, reason TEXT NOT NULL, file INTEGER REFERENCES files(id), status TEXT NOT NULL DEFAULT 'Pending', comment TEXT, reviewer INTEGER REFERENCES users(id), reviewed TEXT);
CREATE TABLE notifications (id INTEGER PRIMARY KEY, recipient INTEGER NOT NULL REFERENCES users(id), message TEXT NOT NULL, created TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, event_key TEXT, UNIQUE(recipient,event_key));
CREATE TABLE audit (id INTEGER PRIMARY KEY, actor INTEGER NOT NULL REFERENCES users(id), action TEXT NOT NULL, entity TEXT NOT NULL, record INTEGER, detail TEXT, created TEXT NOT NULL);
CREATE INDEX attendance_date ON attendance(date,employee);
CREATE INDEX tasks_employee ON tasks(employee,due);
CREATE INDEX requests_employee ON requests(employee,start_date,end_date);
CREATE INDEX audit_entity ON audit(entity,record);
