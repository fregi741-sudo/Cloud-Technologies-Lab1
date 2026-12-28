CREATE TABLE IF NOT EXISTS counts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    species TEXT NOT NULL CHECK (length(trim(species)) > 0),
    counted_on TEXT NOT NULL,
    individuals INTEGER NOT NULL CHECK (individuals BETWEEN 0 AND 100000),
    area_ha REAL NOT NULL CHECK (area_ha BETWEEN 0.1 AND 100000),
    method TEXT NOT NULL CHECK (method IN ('маршрутний', 'фотопастки', 'з повітря')),
    juveniles INTEGER NOT NULL CHECK (juveniles BETWEEN 0 AND 50000 AND juveniles <= individuals)
) STRICT;

CREATE TABLE IF NOT EXISTS sightings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    count_id INTEGER NOT NULL REFERENCES counts(id) ON DELETE CASCADE,
    at TEXT NOT NULL,
    lat REAL NOT NULL CHECK (lat BETWEEN 44 AND 53),
    lon REAL NOT NULL CHECK (lon BETWEEN 22 AND 41)
) STRICT;

CREATE INDEX IF NOT EXISTS idx_counts_list
    ON counts(species, method, counted_on DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_counts_stats ON counts(species, counted_on);
CREATE INDEX IF NOT EXISTS idx_sightings_count ON sightings(count_id, lat);
