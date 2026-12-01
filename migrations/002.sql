CREATE TABLE employee_shift_assignments (
 employee INTEGER NOT NULL REFERENCES users(id), effective TEXT NOT NULL,
 start TEXT, end TEXT, days TEXT,
 PRIMARY KEY(employee,effective),
 CHECK((start IS NULL AND end IS NULL) OR (start IS NOT NULL AND end IS NOT NULL AND start<>end))
);
INSERT INTO employee_shift_assignments(employee,effective,start,end,days)
 SELECT id,'0001-01-01',start,end,days FROM users WHERE role='EMPLOYEE';
CREATE TABLE default_shift_history (
 effective TEXT PRIMARY KEY, start TEXT NOT NULL, end TEXT NOT NULL, days TEXT NOT NULL
);
INSERT INTO default_shift_history SELECT '0001-01-01',start,end,days FROM settings;
ALTER TABLE settings ADD COLUMN leave_notice INTEGER NOT NULL DEFAULT 0;
ALTER TABLE settings ADD COLUMN deadline_reminders INTEGER NOT NULL DEFAULT 1;
ALTER TABLE settings ADD COLUMN attendance_reminders INTEGER NOT NULL DEFAULT 1;
