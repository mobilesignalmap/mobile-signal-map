-- Everything the server stores. No table has an address, a time of day, a phone model or a request number.
--
-- WITHOUT ROWID matters: SQLite would otherwise number the votes in the order they come in, and the numbers would show
-- which votes came from one visit. The place of the very first votes in the file still shows it, until there are some
-- dozens.

CREATE TABLE IF NOT EXISTS votes (
  token TEXT PRIMARY KEY,   -- one phone, area and network: core/token.js
  area TEXT NOT NULL,       -- core/area.js
  network TEXT NOT NULL,    -- an id from networks/
  kind TEXT NOT NULL,       -- 'person' typed it, 'phone' measured it
  week INTEGER NOT NULL,    -- week of the visit: core/week.js
  level INTEGER NOT NULL,   -- 0 none, 1 calls, 2 weak, 3 good
  inside INTEGER,           -- the same four levels, NULL when not known
  outside INTEGER,
  usual INTEGER,            -- 1: it is usually like this
  powercut INTEGER,         -- 1: the signal stays when the power is out, 0: it goes
  showed5g INTEGER,         -- 1: the phone showed 5G there. Otherwise NULL, which says nothing about 5G
  held INTEGER NOT NULL     -- 1: kept out of the results until the operator releases it
) STRICT, WITHOUT ROWID;

-- The crowding rule. A key is an HMAC with the salt of the day, so without the salt nobody can tell whose it was.
CREATE TABLE IF NOT EXISTS crowds (
  key TEXT PRIMARY KEY,
  day INTEGER NOT NULL,     -- days since 1970-01-01, UTC
  n INTEGER NOT NULL        -- new tokens that day
) STRICT, WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS salts (
  day INTEGER PRIMARY KEY,
  salt TEXT NOT NULL
) STRICT;

-- What the last weekly run made. "row" is the JSON text that /v1/results gives out.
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
