-- Everything the server stores. No table has an IP address, a time of day, a phone model or a request ID.
--
-- WITHOUT ROWID matters: otherwise SQLite numbers the votes in the order they arrive, which shows the votes that came
-- from one visit. The position of the very first votes in the file still shows it, until there are a few dozen.

CREATE TABLE IF NOT EXISTS votes (
  token TEXT PRIMARY KEY,   -- one phone, area and network, see core/token.js
  area TEXT NOT NULL,       -- see core/area.js
  network TEXT NOT NULL,    -- an ID from networks/
  kind TEXT NOT NULL,       -- 'person' (typed) or 'phone' (measured)
  week INTEGER NOT NULL,    -- week of the visit, see core/week.js
  level INTEGER NOT NULL,   -- 0 none, 1 calls, 2 weak, 3 good
  inside INTEGER,           -- the same four levels, NULL if unknown
  outside INTEGER,
  usual INTEGER,            -- 1: it is usually like this
  powercut INTEGER,         -- 1: the signal stays on during a power outage, 0: it goes off
  showed5g INTEGER,         -- 1: the phone showed 5G. Otherwise NULL, never 0
  held INTEGER NOT NULL     -- 1: kept out of the results until the operator releases it
) STRICT, WITHOUT ROWID;

-- New tokens per address and day. The key is an HMAC with the salt of that day and cannot be traced without the salt.
CREATE TABLE IF NOT EXISTS crowds (
  key TEXT PRIMARY KEY,
  day INTEGER NOT NULL,     -- days since 1970-01-01, UTC
  n INTEGER NOT NULL        -- new tokens that day
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS salts (
  day INTEGER PRIMARY KEY,
  salt TEXT NOT NULL
) STRICT;

-- Results of the last weekly run. "row" is the JSON text that /v1/results returns.
CREATE TABLE IF NOT EXISTS results (
  area TEXT NOT NULL,
  network TEXT NOT NULL,
  row TEXT NOT NULL,
  PRIMARY KEY (area, network)
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS run (
  week INTEGER NOT NULL,
  method INTEGER NOT NULL
) STRICT;
