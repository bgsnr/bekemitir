-- Login dipisah per peran:
--   admin : username + kata sandi, hanya di web.
--   warga : daftar lewat Google lalu wajib isi nama, nomor HP, kata sandi, dan dusun;
--           masuk lewat Google atau email Google + kata sandi di app.
-- Kewajiban data warga divalidasi di API (POST /auth/register); di sini hanya aturan yang
-- tidak boleh dilanggar oleh jalur mana pun.

ALTER TABLE users ADD COLUMN username TEXT UNIQUE;

-- Admin yang sudah ada mendapat username dari bagian depan emailnya (admin@kemitir.id → admin)
UPDATE users SET username = lower(split_part(email, '@', 1))
WHERE role = 'admin' AND username IS NULL;

ALTER TABLE users
  ADD CONSTRAINT users_username_format_check CHECK (username IS NULL OR username ~ '^[a-z0-9._-]{3,32}$'),
  ADD CONSTRAINT users_admin_username_check CHECK (role <> 'admin' OR username IS NOT NULL),
  -- Nomor HP disimpan ternormalisasi: +628xxxxxxxx
  ADD CONSTRAINT users_phone_format_check CHECK (phone IS NULL OR phone ~ '^\+628[0-9]{7,12}$'),
  DROP CONSTRAINT users_contact_check,
  ADD CONSTRAINT users_contact_check CHECK (email IS NOT NULL OR phone IS NOT NULL OR username IS NOT NULL);
