-- Виконати один раз для кожної бази ЛР1: локальної та хмарної.
-- Попередні записи зберігаються; NULL означає запис без власника.
ALTER TABLE counts ADD COLUMN owner_uid TEXT;

CREATE TABLE IF NOT EXISTS roles (
    uid TEXT PRIMARY KEY,
    role TEXT NOT NULL CHECK (role = 'moderator')
) STRICT;

CREATE INDEX IF NOT EXISTS idx_counts_owner_list
    ON counts(owner_uid, species, method, counted_on DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_counts_owner_stats
    ON counts(owner_uid, species, counted_on);
