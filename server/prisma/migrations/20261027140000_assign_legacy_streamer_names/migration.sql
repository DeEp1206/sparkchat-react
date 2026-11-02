UPDATE "Streamer"
SET "uniqueName" = CASE lower("displayName")
  WHEN 'deep' THEN 'Deep12'
  WHEN 'jeet' THEN 'Jeet12'
END
WHERE lower("displayName") IN ('deep', 'jeet');