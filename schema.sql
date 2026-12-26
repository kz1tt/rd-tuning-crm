-- Local SQLite adapter, schema v1. One row per order, client, roll or settings record.
CREATE TABLE studio (
  id INTEGER PRIMARY KEY CHECK(id=1),
  mode TEXT NOT NULL,
  revision INTEGER NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document))
);
CREATE TABLE crm_records (
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  position INTEGER NOT NULL,
  document TEXT NOT NULL CHECK(json_valid(document)),
  PRIMARY KEY (kind,id)
);
PRAGMA user_version=1;
