-- users — akun aplikasi (`anon` = pengunjung tanpa login, bukan baris di tabel ini).
--   warga : login dengan Google di app (google_sub), tanpa kata sandi; mengirim laporan.
--   admin : login email + kata sandi di web; memverifikasi laporan & mengelola sistem.
-- Tanpa RLS: dibaca proses autentikasi sebelum identitas pengguna diketahui.

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE,
  phone TEXT,
  password_hash TEXT,  -- Argon2id; wajib untuk admin, kosong untuk warga (login Google)
  google_sub TEXT UNIQUE,  -- ID akun Google ("sub" di ID token)
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('warga', 'admin')),
  admin_unit_id UUID REFERENCES admin_units(id) ON DELETE SET NULL,  -- domisili dusun/RT
  avatar_key TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  consent_at TIMESTAMPTZ,  -- persetujuan kebijakan privasi (UU PDP No. 27/2022)
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT users_contact_check CHECK (email IS NOT NULL OR phone IS NOT NULL),
  CONSTRAINT users_login_method_check CHECK (password_hash IS NOT NULL OR google_sub IS NOT NULL),
  CONSTRAINT users_admin_password_check CHECK (role <> 'admin' OR password_hash IS NOT NULL)
);
CREATE UNIQUE INDEX idx_users_phone ON users (phone) WHERE phone IS NOT NULL;
CREATE INDEX idx_users_admin_unit ON users (admin_unit_id);
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();
