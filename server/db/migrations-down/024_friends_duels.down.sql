-- Undo 024: remove duels, friendships, friend codes and the duel XP index. Learning records are untouched.
DROP INDEX IF EXISTS duels_xp_lookup;
DROP TABLE IF EXISTS duels;
DROP TABLE IF EXISTS friendships;
DROP TABLE IF EXISTS friend_codes;
DELETE FROM schema_migrations WHERE name = '024_friends_duels.sql';