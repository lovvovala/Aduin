import express from 'express';
import multer from 'multer';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  Document,
  Packer,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  WidthType,
  AlignmentType,
  HeadingLevel,
  BorderStyle,
} from 'docx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const AUTH_SECRET = process.env.ADUIN_AUTH_SECRET && process.env.ADUIN_AUTH_SECRET.length >= 32
  ? process.env.ADUIN_AUTH_SECRET
  : crypto.randomBytes(32).toString('hex');

const MAX_FOTO_BYTES = 10 * 1024 * 1024;
const MAX_FOTO_PENGADUAN = 5;
const OTP_BERLAKU_MENIT = 10;
const OTP_MAKS_PERCOBAAN = 5;
const OTP_JEDA_KIRIM_DETIK = 60;

const FRONTEND_DIR = path.join(__dirname, 'frontend-aduin');
const UPLOADS_DIR = path.join(__dirname, 'uploads');

// Ensure upload directories exist
for (const sub of ['bukti', 'hasil', 'profil']) {
  fs.mkdirSync(path.join(UPLOADS_DIR, sub), { recursive: true });
}

/* ======================================================================
   IN-MEMORY DATA STORE (Seeded with realistic JTI Polinema data)
   ====================================================================== */
const now = Date.now();
const hoursAgo = (h) => new Date(now - h * 3600 * 1000);
const daysAgo = (d) => new Date(now - d * 86400 * 1000);

const defaultPasswordHash = bcrypt.hashSync('password123', 8);

const db = {
  users: [
    { id_user: 1, nama: 'Rachmah Nur Chotimah', email: 'rachmah@polinema.ac.id', password: defaultPasswordHash, role: 'mahasiswa', foto_user: null, email_terverifikasi: true },
    { id_user: 2, nama: 'Andi Wijaya, S.Kom., M.T.', email: 'andi.wijaya@polinema.ac.id', password: defaultPasswordHash, role: 'dosen', foto_user: null, email_terverifikasi: true },
    { id_user: 3, nama: 'Mungki Astiningrum, S.T., M.Kom.', email: 'mungki@polinema.ac.id', password: defaultPasswordHash, role: 'sekjur', foto_user: null, email_terverifikasi: true },
    { id_user: 4, nama: 'Budi Prakroso', email: 'budi.teknisi@polinema.ac.id', password: defaultPasswordHash, role: 'teknisi', foto_user: null, email_terverifikasi: true },
    { id_user: 5, nama: 'Slamet Riyadi', email: 'slamet.teknisi@polinema.ac.id', password: defaultPasswordHash, role: 'teknisi', foto_user: null, email_terverifikasi: true },
    { id_user: 6, nama: 'Hendra Kusuma', email: 'hendra.teknisi@polinema.ac.id', password: defaultPasswordHash, role: 'teknisi', foto_user: null, email_terverifikasi: true },
  ],
  mahasiswa: [
    { id_user: 1, nim: '2341720001', prodi: 'D-IV Teknik Informatika' },
  ],
  dosen: [
    { id_user: 2, nip: '198504122015041001', bidang_keahlian: 'Sistem Informasi' },
  ],
  sekjur: [
    { id_user: 3, nip: '197809142005012002', jabatan: 'Kepala Jurusan' },
  ],
  teknisi: [
    { id_teknisi: 1, id_user: 4, nip: '199002152019031005', spesialisasi: 'AC / Pendingin', status: 'Aktif' },
    { id_teknisi: 2, id_user: 5, nip: '199207202020121003', spesialisasi: 'Jaringan / IT', status: 'Aktif' },
    { id_teknisi: 3, id_user: 6, nip: '198811052018031001', spesialisasi: 'Furnitur', status: 'Cuti' },
  ],
  ruangan: [
    { id_ruangan: 1, nama_ruangan: 'Ruang Teori 1 (RT 01)', lantai: 5 },
    { id_ruangan: 2, nama_ruangan: 'Ruang Teori 2 (RT 02)', lantai: 5 },
    { id_ruangan: 3, nama_ruangan: 'Lab Pemrograman 1 (LPR 01)', lantai: 6 },
    { id_ruangan: 4, nama_ruangan: 'Lab Jaringan Komputer (LJK)', lantai: 7 },
    { id_ruangan: 5, nama_ruangan: 'Lab Sistem Informasi (LSI 02)', lantai: 7 },
    { id_ruangan: 6, nama_ruangan: 'Ruang Baca JTI', lantai: 6 },
    { id_ruangan: 7, nama_ruangan: 'Auditorium JTI', lantai: 8 },
    { id_ruangan: 8, nama_ruangan: 'Toilet Mahasiswa Lantai 5', lantai: 5 },
  ],
  kategori_fasilitas: [
    { id_fasilitas: 1, nama_kategori: 'AC / Pendingin Ruangan', deskripsi: 'Unit AC split, remote, dan saluran pembuangan air' },
    { id_fasilitas: 2, nama_kategori: 'Proyektor & Layar', deskripsi: 'LCD proyektor, kabel HDMI/VGA, dan layar proyeksi' },
    { id_fasilitas: 3, nama_kategori: 'Kelistrikan & Lampu', deskripsi: 'Stopkontak, saklar, lampu ruangan, dan MCB' },
    { id_fasilitas: 4, nama_kategori: 'Meja & Kursi', deskripsi: 'Kursi kuliah, meja dosen, dan meja komputer laboratorium' },
    { id_fasilitas: 5, nama_kategori: 'Jaringan & Wi-Fi', deskripsi: 'Access point, port LAN, dan kabel jaringan' },
    { id_fasilitas: 6, nama_kategori: 'Pintu & Jendela', deskripsi: 'Engsel pintu, handle, kunci, dan kaca jendela' },
  ],
  pengaduan: [
    {
      id_pengaduan: 1,
      id_pelapor: 1,
      id_ruangan: 1,
      id_fasilitas: 1,
      judul_laporan: 'AC / Pendingin Ruangan: AC meneteskan air di sudut depan',
      deskripsi: 'Unit AC bagian depan kiri meneteskan air cukup deras ke meja mahasiswa saat dinyalakan sejak pagi.',
      foto_bukti: null,
      status: 'Menunggu Verifikasi',
      alasan_penolakan: null,
      tanggal_lapor: hoursAgo(3),
      id_verifikator: null,
    },
    {
      id_pengaduan: 2,
      id_pelapor: 2,
      id_ruangan: 3,
      id_fasilitas: 2,
      judul_laporan: 'Proyektor & Layar: Tampilan proyektor redup dan berkedip',
      deskripsi: 'Lampu proyektor di Lab Pemrograman 1 sangat redup sehingga tulisan kode sulit dibaca mahasiswa.',
      foto_bukti: null,
      status: 'Menunggu Verifikasi',
      alasan_penolakan: null,
      tanggal_lapor: hoursAgo(6),
      id_verifikator: null,
    },
    {
      id_pengaduan: 3,
      id_pelapor: 1,
      id_ruangan: 2,
      id_fasilitas: 3,
      judul_laporan: 'Kelistrikan & Lampu: Stopkontak baris belakang mati total',
      deskripsi: 'Stopkontak dinding di baris belakang sebelah kanan tidak mengalirkan listrik untuk laptop.',
      foto_bukti: null,
      status: 'Diproses',
      alasan_penolakan: null,
      tanggal_lapor: daysAgo(1),
      id_verifikator: 3,
    },
    {
      id_pengaduan: 4,
      id_pelapor: 2,
      id_ruangan: 4,
      id_fasilitas: 5,
      judul_laporan: 'Jaringan & Wi-Fi: Koneksi LAN meja 12-16 terputus',
      deskripsi: 'Port LAN di deretan meja 12 sampai 16 tidak mendapat IP DHCP sejak praktikum kemarin.',
      foto_bukti: null,
      status: 'Diproses',
      alasan_penolakan: null,
      tanggal_lapor: daysAgo(2),
      id_verifikator: 3,
    },
    {
      id_pengaduan: 5,
      id_pelapor: 1,
      id_ruangan: 6,
      id_fasilitas: 3,
      judul_laporan: 'Kelistrikan & Lampu: Dua lampu LED ruang baca berkedip',
      deskripsi: 'Dua lampu LED di area tengah Ruang Baca JTI berkedip terus sehingga mengganggu kenyamanan membaca.',
      foto_bukti: null,
      status: 'Diproses',
      alasan_penolakan: null,
      tanggal_lapor: daysAgo(3),
      id_verifikator: 3,
    },
    {
      id_pengaduan: 6,
      id_pelapor: 2,
      id_ruangan: 7,
      id_fasilitas: 6,
      judul_laporan: 'Pintu & Jendela: Kebocoran plafon dan kusen jendela Auditorium',
      deskripsi: 'Rembesan air hujan dari atap mengenai kusen jendela utara Auditorium JTI dan memerlukan perbaikan gedung pusat.',
      foto_bukti: null,
      status: 'Diteruskan ke Pusat',
      alasan_penolakan: null,
      tanggal_lapor: daysAgo(6),
      id_verifikator: 3,
    },
    {
      id_pengaduan: 7,
      id_pelapor: 1,
      id_ruangan: 5,
      id_fasilitas: 4,
      judul_laporan: 'Meja & Kursi: Sandaran kursi nomor 08 patah',
      deskripsi: 'Baut pengikat sandaran kursi praktikum nomor 08 di Lab SI 02 lepas dan sandarannya miring.',
      foto_bukti: null,
      status: 'Selesai',
      alasan_penolakan: null,
      tanggal_lapor: daysAgo(5),
      id_verifikator: 3,
    },
    {
      id_pengaduan: 8,
      id_pelapor: 1,
      id_ruangan: 1,
      id_fasilitas: 4,
      judul_laporan: 'Meja & Kursi: Permintaan penambahan dispenser di dalam kelas',
      deskripsi: 'Mohon disediakan dispenser air minum di sudut ruang kelas RT 01.',
      foto_bukti: null,
      status: 'Ditolak',
      alasan_penolakan: 'Pengadaan fasilitas baru bukan merupakan kerusakan sarana. Gunakan fasilitas dispenser di koridor lantai 5.',
      tanggal_lapor: daysAgo(4),
      id_verifikator: 3,
    },
  ],
  penanganan_tugas: [
    {
      id_penanganan: 1,
      id_pengaduan: 3,
      id_teknisi: 4,
      waktu_mulai: null,
      waktu_selesai: null,
      foto_hasil: null,
      foto_sebelum: null,
      catatan_teknisi: null,
      revisi_ke: 0,
      catatan_revisi: null,
    },
    {
      id_penanganan: 2,
      id_pengaduan: 4,
      id_teknisi: 5,
      waktu_mulai: daysAgo(1),
      waktu_selesai: null,
      foto_hasil: null,
      foto_sebelum: null,
      catatan_teknisi: 'Sedang pengecekan patch panel dan switch rak B.',
      revisi_ke: 0,
      catatan_revisi: null,
    },
    {
      id_penanganan: 3,
      id_pengaduan: 5,
      id_teknisi: 4,
      waktu_mulai: daysAgo(2),
      waktu_selesai: daysAgo(1),
      foto_hasil: 'uploads/hasil/seed_hasil_lampu.svg',
      foto_sebelum: null,
      catatan_teknisi: 'Dua driver dan lampu LED 18W sudah diganti baru dan menyala normal.',
      revisi_ke: 0,
      catatan_revisi: null,
    },
    {
      id_penanganan: 4,
      id_pengaduan: 7,
      id_teknisi: 4,
      waktu_mulai: daysAgo(4),
      waktu_selesai: daysAgo(3),
      foto_hasil: 'uploads/hasil/seed_hasil_kursi.svg',
      foto_sebelum: null,
      catatan_teknisi: 'Baut pengikat diganti dengan mur pengunci baru, kursi kokoh kembali.',
      revisi_ke: 0,
      catatan_revisi: null,
    },
  ],
  riwayat_status: [
    { id_riwayat: 1, id_pengaduan: 1, changed_by: 1, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: hoursAgo(3) },
    { id_riwayat: 2, id_pengaduan: 2, changed_by: 2, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: hoursAgo(6) },
    { id_riwayat: 3, id_pengaduan: 3, changed_by: 1, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: daysAgo(1) },
    { id_riwayat: 4, id_pengaduan: 3, changed_by: 3, status_baru: 'Dalam Perbaikan', keterangan: 'Laporan disetujui dan ditugaskan ke teknisi Budi Prakroso.', timestamp: hoursAgo(20) },
    { id_riwayat: 5, id_pengaduan: 4, changed_by: 2, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: daysAgo(2) },
    { id_riwayat: 6, id_pengaduan: 4, changed_by: 3, status_baru: 'Dalam Perbaikan', keterangan: 'Laporan disetujui dan ditugaskan ke teknisi Slamet Riyadi.', timestamp: hoursAgo(36) },
    { id_riwayat: 7, id_pengaduan: 5, changed_by: 1, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: daysAgo(3) },
    { id_riwayat: 8, id_pengaduan: 5, changed_by: 3, status_baru: 'Dalam Perbaikan', keterangan: 'Laporan disetujui dan ditugaskan ke teknisi Budi Prakroso.', timestamp: daysAgo(2) },
    { id_riwayat: 9, id_pengaduan: 5, changed_by: 4, status_baru: 'Menunggu Review Hasil', keterangan: 'Dua driver dan lampu LED 18W sudah diganti baru dan menyala normal.', timestamp: daysAgo(1) },
    { id_riwayat: 10, id_pengaduan: 6, changed_by: 2, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: daysAgo(6) },
    { id_riwayat: 11, id_pengaduan: 6, changed_by: 3, status_baru: 'Diteruskan ke Pusat', keterangan: 'Laporan diteruskan ke UPA PP Pusat.', timestamp: daysAgo(5) },
    { id_riwayat: 12, id_pengaduan: 7, changed_by: 1, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: daysAgo(5) },
    { id_riwayat: 13, id_pengaduan: 7, changed_by: 3, status_baru: 'Dalam Perbaikan', keterangan: 'Laporan disetujui dan ditugaskan ke teknisi Budi Prakroso.', timestamp: daysAgo(4) },
    { id_riwayat: 14, id_pengaduan: 7, changed_by: 4, status_baru: 'Menunggu Review Hasil', keterangan: 'Baut pengikat diganti dengan mur pengunci baru, kursi kokoh kembali.', timestamp: daysAgo(3) },
    { id_riwayat: 15, id_pengaduan: 7, changed_by: 3, status_baru: 'Selesai', keterangan: 'Hasil perbaikan diterima.', timestamp: daysAgo(2) },
    { id_riwayat: 16, id_pengaduan: 8, changed_by: 1, status_baru: 'Menunggu Verifikasi', keterangan: 'Laporan berhasil dikirim oleh pelapor.', timestamp: daysAgo(4) },
    { id_riwayat: 17, id_pengaduan: 8, changed_by: 3, status_baru: 'Ditolak', keterangan: 'Laporan ditolak: Pengadaan fasilitas baru bukan merupakan kerusakan sarana. Gunakan fasilitas dispenser di koridor lantai 5.', timestamp: daysAgo(3) },
  ],
  notifikasi: [
    {
      id_notifikasi: 1,
      id_pelapor: 1,
      id_pengaduan: 7,
      tipe: 'selesai',
      judul: 'Laporan selesai ditangani',
      pesan: 'ADU-0007 - Meja & Kursi Lab Sistem Informasi (LSI 02) sudah diperbaiki.',
      dibaca_pada: null,
      dibuat_pada: daysAgo(2),
    },
    {
      id_notifikasi: 2,
      id_pelapor: 1,
      id_pengaduan: 8,
      tipe: 'dikembalikan',
      judul: 'Laporan dikembalikan',
      pesan: 'ADU-0008 - Meja & Kursi Ruang Teori 1 (RT 01): Pengadaan fasilitas baru bukan merupakan kerusakan sarana. Gunakan fasilitas dispenser di koridor lantai 5.',
      dibaca_pada: null,
      dibuat_pada: daysAgo(3),
    },
  ],
  email_otp: new Map(),
};

// Write clean SVG placeholders for seeded hasil photos so thumbnails never 404
const seedSvgs = {
  'seed_hasil_lampu.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#f0f9ff"/><circle cx="200" cy="120" r="46" fill="#fef08a" stroke="#eab308" stroke-width="4"/><rect x="180" y="166" width="40" height="24" rx="6" fill="#94a3b8"/><text x="200" y="235" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#0f172a">Lampu LED Ruang Baca Normal</text></svg>',
  'seed_hasil_kursi.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#f0fdf4"/><rect x="150" y="70" width="100" height="70" rx="8" fill="#38bdf8"/><rect x="140" y="150" width="120" height="22" rx="6" fill="#0284c7"/><line x1="155" y1="172" x2="155" y2="225" stroke="#475569" stroke-width="8"/><line x1="245" y1="172" x2="245" y2="225" stroke="#475569" stroke-width="8"/><text x="200" y="262" text-anchor="middle" font-family="sans-serif" font-size="16" font-weight="700" fill="#0f172a">Kursi Lab SI 02 Diperbaiki</text></svg>',
};
for (const [name, svg] of Object.entries(seedSvgs)) {
  fs.writeFileSync(path.join(UPLOADS_DIR, 'hasil', name), svg, 'utf8');
}

const nextId = {
  user: 7,
  teknisi: 4,
  fasilitas: 7,
  pengaduan: 9,
  penanganan: 5,
  riwayat: 18,
  notifikasi: 3,
};

/* ======================================================================
   HELPERS (Matching PHP fungsi.php contract)
   ====================================================================== */
function jsonResponse(res, data = null, message = '', statusCode = 200) {
  return res.status(statusCode).json({
    success: statusCode >= 200 && statusCode < 300,
    message,
    data,
  });
}

function potongTeks(teks, maks) {
  const chars = Array.from(String(teks || ''));
  return chars.length > maks ? chars.slice(0, maks - 3).join('') + '...' : chars.join('');
}

function toJakartaIso(dateInput) {
  if (!dateInput) return null;
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  // Format as Asia/Jakarta (+07:00)
  const jakartaMs = d.getTime() + 7 * 3600 * 1000;
  const jd = new Date(jakartaMs);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    jd.getUTCFullYear() + '-' +
    pad(jd.getUTCMonth() + 1) + '-' +
    pad(jd.getUTCDate()) + 'T' +
    pad(jd.getUTCHours()) + ':' +
    pad(jd.getUTCMinutes()) + ':' +
    pad(jd.getUTCSeconds()) + '+07:00'
  );
}

function jakartaDateYmd(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const jakartaMs = d.getTime() + 7 * 3600 * 1000;
  const jd = new Date(jakartaMs);
  const pad = (n) => String(n).padStart(2, '0');
  return `${jd.getUTCFullYear()}-${pad(jd.getUTCMonth() + 1)}-${pad(jd.getUTCDate())}`;
}

function base64urlEncode(bufOrStr) {
  return Buffer.from(bufOrStr)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64urlDecode(str) {
  let s = str.replace(/-/g, '+').replace(/_/g, '/');
  s += '='.repeat((4 - (s.length % 4)) % 4);
  return Buffer.from(s, 'base64').toString('utf8');
}

function buatTokenSesi(user) {
  const payload = base64urlEncode(
    JSON.stringify({
      sub: Number(user.id_user),
      role: String(user.role),
      exp: Math.floor(Date.now() / 1000) + 43200,
    })
  );
  const sig = base64urlEncode(crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest());
  return `${payload}.${sig}`;
}

function autentikasiToken(req, res, rolesDiizinkan) {
  const auth = req.headers.authorization || '';
  const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(auth);
  if (!match) {
    jsonResponse(res, null, 'Autentikasi diperlukan.', 401);
    return null;
  }
  const parts = match[1].split('.');
  if (parts.length !== 2) {
    jsonResponse(res, null, 'Autentikasi tidak valid.', 401);
    return null;
  }
  const [payload, sig] = parts;
  const expected = base64urlEncode(crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    jsonResponse(res, null, 'Autentikasi tidak valid.', 401);
    return null;
  }
  let claims;
  try {
    claims = JSON.parse(base64urlDecode(payload));
  } catch {
    jsonResponse(res, null, 'Autentikasi tidak valid.', 401);
    return null;
  }
  if (!claims || !claims.sub || !claims.role || !claims.exp || Number(claims.exp) <= Math.floor(Date.now() / 1000)) {
    jsonResponse(res, null, 'Sesi telah berakhir. Silakan masuk kembali.', 401);
    return null;
  }
  const user = db.users.find((u) => u.id_user === Number(claims.sub));
  if (!user || user.role !== claims.role) {
    jsonResponse(res, null, 'Autentikasi tidak valid.', 401);
    return null;
  }
  if (!rolesDiizinkan.includes(user.role)) {
    jsonResponse(res, null, 'Akses ditolak.', 403);
    return null;
  }
  return user;
}

function cekPassword(input, tersimpan) {
  if (!tersimpan) return false;
  if (tersimpan === input) return true;
  if (/^\$2[aby]\$/.test(tersimpan)) {
    return bcrypt.compareSync(input, tersimpan);
  }
  return false;
}

function profilLengkap(idUser) {
  const u = db.users.find((x) => x.id_user === Number(idUser));
  if (!u) return null;
  const m = db.mahasiswa.find((x) => x.id_user === u.id_user);
  const d = db.dosen.find((x) => x.id_user === u.id_user);
  const s = db.sekjur.find((x) => x.id_user === u.id_user);
  const t = db.teknisi.find((x) => x.id_user === u.id_user);

  const identitas = m?.nim ?? d?.nip ?? s?.nip ?? t?.nip ?? null;
  const jabatanDefault = {
    mahasiswa: 'Mahasiswa',
    dosen: 'Dosen',
    sekjur: 'Sekretaris Jurusan',
    teknisi: 'Teknisi',
  };

  return {
    id_user: u.id_user,
    nama: u.nama,
    email: u.email,
    role: u.role,
    foto_user: u.foto_user,
    identitas,
    jabatan: s?.jabatan || jabatanDefault[u.role] || u.role,
    prodi: m?.prodi ?? null,
    bidang_keahlian: d?.bidang_keahlian ?? null,
    spesialisasi: t?.spesialisasi ?? null,
    id_teknisi: t ? t.id_teknisi : null,
    status_teknisi: t?.status ?? null,
  };
}

function ambilUser(res, idUser, rolesDiizinkan = [], namaPeran = 'pengguna') {
  const id = Number(idUser);
  if (!id || id <= 0) {
    jsonResponse(res, null, `ID ${namaPeran} wajib diisi.`, 400);
    return null;
  }
  const user = db.users.find((u) => u.id_user === id);
  if (!user) {
    jsonResponse(res, null, `${namaPeran.charAt(0).toUpperCase() + namaPeran.slice(1)} tidak ditemukan.`, 404);
    return null;
  }
  if (rolesDiizinkan.length && !rolesDiizinkan.includes(user.role)) {
    jsonResponse(res, null, `Akses ditolak: akun ini tidak memiliki hak sebagai ${namaPeran}.`, 403);
    return null;
  }
  return user;
}

function daftarFoto(csv) {
  if (!csv || String(csv).trim() === '') return [];
  return String(csv).split(',').map((s) => s.trim()).filter(Boolean);
}

function computeStatusUi(p, pt) {
  const norm = String(p.status || '').toLowerCase().replace(/ /g, '_');
  if (p.status === 'Diproses' && pt && pt.waktu_selesai) return 'Menunggu Review Hasil';
  if (p.status === 'Diproses') return 'Dalam Perbaikan';
  if (['menunggu_validasi', 'menunggu_review_hasil'].includes(norm)) return 'Menunggu Review Hasil';
  if (['perlu_perbaikan_ulang', 'dalam_perbaikan'].includes(norm)) return 'Dalam Perbaikan';
  return p.status;
}

function formatRiwayatStatus(rs) {
  const u = db.users.find((x) => x.id_user === rs.changed_by);
  return {
    id_riwayat: rs.id_riwayat,
    id_pengaduan: rs.id_pengaduan,
    changed_by: rs.changed_by,
    status_baru: rs.status_baru,
    keterangan: rs.keterangan,
    timestamp: toJakartaIso(rs.timestamp),
    nama_pengubah: u ? u.nama : '-',
    role_pengubah: u ? u.role : '-',
  };
}

function ambilRiwayat(idPengaduan) {
  return db.riwayat_status
    .filter((rs) => rs.id_pengaduan === Number(idPengaduan))
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp) || a.id_riwayat - b.id_riwayat)
    .map(formatRiwayatStatus);
}

function catatRiwayat(idPengaduan, oleh, statusBaru, keterangan) {
  db.riwayat_status.push({
    id_riwayat: nextId.riwayat++,
    id_pengaduan: Number(idPengaduan),
    changed_by: Number(oleh),
    status_baru: statusBaru,
    keterangan,
    timestamp: new Date(),
  });
}

function buatNotifikasi(idPelapor, idPengaduan, tipe, alasan = null) {
  const p = db.pengaduan.find((x) => x.id_pengaduan === Number(idPengaduan));
  if (!p || p.id_pelapor !== Number(idPelapor)) return;
  const k = db.kategori_fasilitas.find((x) => x.id_fasilitas === p.id_fasilitas);
  const r = db.ruangan.find((x) => x.id_ruangan === p.id_ruangan);
  const kode = 'ADU-' + String(p.id_pengaduan).padStart(4, '0');
  const namaFasilitas = `${k ? k.nama_kategori : ''} ${r ? r.nama_ruangan : ''}`.trim();
  const judul = tipe === 'selesai' ? 'Laporan selesai ditangani' : 'Laporan dikembalikan';
  const pesan = tipe === 'selesai'
    ? `${kode} - ${namaFasilitas} sudah diperbaiki.`
    : `${kode} - ${namaFasilitas}: ${String(alasan || '').trim()}`;
  db.notifikasi.push({
    id_notifikasi: nextId.notifikasi++,
    id_pelapor: Number(idPelapor),
    id_pengaduan: Number(idPengaduan),
    tipe,
    judul,
    pesan,
    dibaca_pada: null,
    dibuat_pada: new Date(),
  });
}

function formatPengaduan(p) {
  const r = db.ruangan.find((x) => x.id_ruangan === p.id_ruangan) || {};
  const k = db.kategori_fasilitas.find((x) => x.id_fasilitas === p.id_fasilitas) || {};
  const u = db.users.find((x) => x.id_user === p.id_pelapor) || {};
  const m = db.mahasiswa.find((x) => x.id_user === p.id_pelapor);
  const d = db.dosen.find((x) => x.id_user === p.id_pelapor);
  const uv = p.id_verifikator ? db.users.find((x) => x.id_user === p.id_verifikator) : null;
  const pt = db.penanganan_tugas.find((x) => x.id_pengaduan === p.id_pengaduan) || null;
  const ut = pt ? db.users.find((x) => x.id_user === pt.id_teknisi) : null;

  const logs = db.riwayat_status
    .filter((rs) => rs.id_pengaduan === p.id_pengaduan)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp) || a.id_riwayat - b.id_riwayat);

  const nonWait = logs.filter((l) => l.status_baru !== 'Menunggu Verifikasi');
  const tanggalVerifikasi = nonWait.length ? nonWait[0].timestamp : null;
  const tanggalStatusTerakhir = logs.length ? logs[logs.length - 1].timestamp : null;
  const ditolakLogs = logs.filter((l) => l.status_baru === 'Ditolak');
  const dalamPerbaikanLogs = logs.filter((l) => l.status_baru === 'Dalam Perbaikan');
  const pusatLogs = logs.filter((l) => l.status_baru === 'Diteruskan ke Pusat');
  const reviewLogs = logs.filter((l) => l.status_baru === 'Menunggu Review Hasil');
  const selesaiLogs = logs.filter((l) => l.status_baru === 'Selesai');

  // Latest active verification by sekjur (after any reset to Menunggu Verifikasi)
  let verifikasi = null;
  for (let i = 0; i < logs.length; i++) {
    const l = logs[i];
    const actor = db.users.find((x) => x.id_user === l.changed_by);
    if (
      actor &&
      actor.role === 'sekjur' &&
      ['Dalam Perbaikan', 'Diteruskan ke Pusat', 'Ditolak', 'Diproses'].includes(l.status_baru)
    ) {
      const hasLaterReset = logs.slice(i + 1).some((r2) => r2.status_baru === 'Menunggu Verifikasi');
      if (!hasLaterReset) {
        verifikasi = { timestamp: l.timestamp, status_baru: l.status_baru, nama: actor.nama };
        break;
      }
    }
  }

  const isWaiting = ['menunggu_verifikasi', 'menunggu_validasi'].includes(
    String(p.status || '').toLowerCase().replace(/ /g, '_')
  );

  let statusTugas = null;
  if (pt) {
    if (pt.waktu_selesai) statusTugas = 'Selesai';
    else if (pt.waktu_mulai) statusTugas = 'Sedang Dikerjakan';
    else statusTugas = 'Tugas Baru';
  }

  return {
    id_pengaduan: p.id_pengaduan,
    id_pelapor: p.id_pelapor,
    id_ruangan: p.id_ruangan,
    id_fasilitas: p.id_fasilitas,
    id_kategori: p.id_fasilitas,
    judul_laporan: p.judul_laporan,
    judul_keluhan: p.judul_laporan,
    deskripsi: p.deskripsi,
    foto_bukti: p.foto_bukti,
    status: p.status,
    alasan_penolakan: p.alasan_penolakan,
    tanggal_lapor: toJakartaIso(p.tanggal_lapor),
    id_verifikator: p.id_verifikator ?? null,
    status_ui: computeStatusUi(p, pt),
    nama_ruangan: r.nama_ruangan || '-',
    lantai: Number(r.lantai || 0),
    nama_kategori: k.nama_kategori || '-',
    nama_pelapor: u.nama || '-',
    email_pelapor: u.email || '-',
    role_pelapor: u.role || 'mahasiswa',
    identitas_pelapor: m?.nim ?? d?.nip ?? null,
    nama_verifikator: uv ? uv.nama : null,
    id_teknisi: pt ? pt.id_teknisi : null,
    nama_teknisi: ut ? ut.nama : null,
    waktu_mulai: pt ? toJakartaIso(pt.waktu_mulai) : null,
    waktu_selesai: pt ? toJakartaIso(pt.waktu_selesai) : null,
    catatan_teknisi: pt ? pt.catatan_teknisi : null,
    foto_hasil: pt ? pt.foto_hasil : null,
    foto_sebelum: pt ? pt.foto_sebelum : null,
    revisi_ke: pt ? Number(pt.revisi_ke || 0) : 0,
    catatan_revisi: pt ? pt.catatan_revisi : null,
    status_tugas: statusTugas,
    tanggal_verifikasi: toJakartaIso(tanggalVerifikasi),
    tanggal_status_terakhir: toJakartaIso(tanggalStatusTerakhir),
    diverifikasi_at: isWaiting ? null : toJakartaIso(verifikasi?.timestamp || tanggalVerifikasi),
    diverifikasi_oleh: isWaiting ? null : (verifikasi?.nama || uv?.nama || null),
    status_verifikasi: verifikasi?.status_baru || null,
    ditolak_at: p.status === 'Ditolak' ? toJakartaIso(verifikasi?.timestamp || (ditolakLogs[0]?.timestamp ?? null)) : null,
    ditolak_oleh: p.status === 'Ditolak' ? (verifikasi?.nama || uv?.nama || null) : null,
    dalam_perbaikan_at: toJakartaIso(dalamPerbaikanLogs[0]?.timestamp ?? null),
    diteruskan_ke_pusat_at: toJakartaIso(pusatLogs[0]?.timestamp ?? null),
    menunggu_review_at: toJakartaIso(reviewLogs.length ? reviewLogs[reviewLogs.length - 1].timestamp : null),
    selesai_at: toJakartaIso(selesaiLogs.length ? selesaiLogs[selesaiLogs.length - 1].timestamp : null),
    foto_list: daftarFoto(p.foto_bukti),
  };
}

function saveUploadedFile(file, subfolder) {
  if (!file || !file.buffer) return null;
  const mimeMap = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/gif': 'gif',
    'image/webp': 'webp',
  };
  const ext = mimeMap[file.mimetype];
  if (!ext) {
    throw new Error(`File "${file.originalname}" bukan gambar JPG/PNG/WEBP/GIF yang valid.`);
  }
  if (file.size > MAX_FOTO_BYTES) {
    throw new Error(`Ukuran foto maksimal ${Math.round(MAX_FOTO_BYTES / 1048576)} MB.`);
  }
  const cleanSub = subfolder.replace(/[^a-z0-9_-]/gi, '');
  const dir = path.join(UPLOADS_DIR, cleanSub);
  fs.mkdirSync(dir, { recursive: true });
  const filename = `${Date.now()}_${crypto.randomBytes(6).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, filename), file.buffer);
  return `uploads/${cleanSub}/${filename}`;
}

/* ======================================================================
   EXPRESS SETUP & ROUTER
   ====================================================================== */
const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FOTO_BYTES },
});

app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// CORS headers (compatible with all frontend calls)
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Length');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

const apiRouter = express.Router();

// Health check
apiRouter.get('/test_koneksi.php', (req, res) => {
  jsonResponse(res, { runtime: 'Node.js', status: 'ok' }, 'Koneksi server ADUIN aktif.');
});

/* ---------- AUTH ---------- */
apiRouter.post('/auth/login.php', (req, res) => {
  const input = req.body || {};
  const id = String(input.id ?? input.email ?? input.id_email ?? '').trim();
  const password = String(input.password ?? '');

  if (!id || !password) {
    return jsonResponse(res, null, 'ID/email dan password wajib diisi.', 400);
  }

  const lowerId = id.toLowerCase();
  const user = db.users.find((u) => {
    if (u.email.toLowerCase() === lowerId) return true;
    const m = db.mahasiswa.find((x) => x.id_user === u.id_user);
    const d = db.dosen.find((x) => x.id_user === u.id_user);
    const s = db.sekjur.find((x) => x.id_user === u.id_user);
    const t = db.teknisi.find((x) => x.id_user === u.id_user);
    return (m && m.nim === id) || (d && d.nip === id) || (s && s.nip === id) || (t && t.nip === id);
  });

  if (!user || !cekPassword(password, user.password)) {
    return jsonResponse(res, null, 'ID/Email atau password salah.', 401);
  }

  if (['mahasiswa', 'dosen'].includes(user.role) && !user.email_terverifikasi) {
    return jsonResponse(
      res,
      { perlu_verifikasi: true, email: user.email },
      'Email belum diverifikasi. Masukkan kode OTP yang dikirim ke email Anda.',
      403
    );
  }

  const profil = profilLengkap(user.id_user);
  if (profil.role === 'teknisi' && profil.status_teknisi === 'Nonaktif') {
    return jsonResponse(res, null, 'Akun teknisi ini dinonaktifkan. Hubungi verifikator.', 403);
  }

  profil.access_token = buatTokenSesi(profil);
  return jsonResponse(res, profil, 'Login berhasil.');
});

apiRouter.post('/auth/register.php', (req, res) => {
  const input = req.body || {};
  const nama = String(input.nama ?? '').trim();
  const email = String(input.email ?? '').trim();
  const password = String(input.password ?? '');
  const role = String(input.role ?? 'mahasiswa').trim();

  if (!nama || !email || !password) {
    return jsonResponse(res, null, 'Nama, email, dan password wajib diisi.', 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return jsonResponse(res, null, 'Format email tidak valid.', 400);
  }
  if (password.length < 8) {
    return jsonResponse(res, null, 'Password minimal 8 karakter.', 400);
  }
  if (!['mahasiswa', 'dosen'].includes(role)) {
    return jsonResponse(res, null, 'Pendaftaran mandiri hanya untuk mahasiswa atau dosen.', 400);
  }

  const idKampus = String(input.id ?? (role === 'mahasiswa' ? input.nim ?? '' : input.nip ?? '')).trim();
  if (!idKampus) {
    return jsonResponse(res, null, `${role === 'mahasiswa' ? 'NIM' : 'NIP'} wajib diisi.`, 400);
  }

  if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
    return jsonResponse(res, null, 'Email ini sudah terdaftar. Silakan gunakan email lain.', 409);
  }
  if (role === 'mahasiswa' && db.mahasiswa.some((m) => m.nim === idKampus)) {
    return jsonResponse(res, null, 'NIM ini sudah terdaftar.', 409);
  }
  if (role === 'dosen' && db.dosen.some((d) => d.nip === idKampus)) {
    return jsonResponse(res, null, 'NIP ini sudah terdaftar.', 409);
  }

  const idUser = nextId.user++;
  db.users.push({
    id_user: idUser,
    nama,
    email,
    password: bcrypt.hashSync(password, 8),
    role,
    foto_user: null,
    email_terverifikasi: false,
  });

  if (role === 'mahasiswa') {
    db.mahasiswa.push({
      id_user: idUser,
      nim: idKampus,
      prodi: String(input.prodi ?? '').trim() || 'Teknologi Informasi',
    });
  } else {
    db.dosen.push({
      id_user: idUser,
      nip: idKampus,
      bidang_keahlian: String(input.bidang_keahlian ?? '').trim() || 'Dosen JTI',
    });
  }

  return jsonResponse(res, { id_user: idUser, role, nama }, 'Registrasi akun berhasil.', 201);
});

apiRouter.post('/auth/otp.php', (req, res) => {
  const input = req.body || {};
  const aksi = String(input.aksi ?? '');
  const email = String(input.email ?? '').trim();

  if (!email || !['kirim', 'verifikasi'].includes(aksi)) {
    return jsonResponse(res, null, 'Parameter aksi dan email wajib diisi.', 400);
  }

  const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase());

  if (aksi === 'kirim') {
    if (!user || user.email_terverifikasi) {
      return jsonResponse(res, null, 'Jika email terdaftar dan belum terverifikasi, kode telah dikirim.');
    }
    const existing = db.email_otp.get(user.id_user);
    if (existing) {
      const umur = Math.floor((Date.now() - existing.dibuat) / 1000);
      const sisa = Math.max(0, OTP_JEDA_KIRIM_DETIK - umur);
      if (sisa > 0) {
        return jsonResponse(res, { sisa_detik: sisa }, `Tunggu ${sisa} detik sebelum meminta kode baru.`, 429);
      }
    }
    const kode = String(crypto.randomInt(100000, 999999));
    db.email_otp.set(user.id_user, {
      kodeHash: bcrypt.hashSync(kode, 6),
      kedaluwarsa: Date.now() + OTP_BERLAKU_MENIT * 60 * 1000,
      percobaan: 0,
      dibuat: Date.now(),
    });
    console.log(`[ADUIN OTP] Email: ${email} -> Kode: ${kode}`);
    return jsonResponse(res, { sisa_detik: OTP_JEDA_KIRIM_DETIK }, 'Kode verifikasi telah dikirim ke email Anda.');
  }

  // verifikasi
  const kode = String(input.kode ?? '').replace(/\D/g, '');
  if (kode.length !== 6) {
    return jsonResponse(res, null, 'Kode OTP harus 6 digit.', 400);
  }
  if (!user) return jsonResponse(res, null, 'Akun tidak ditemukan.', 404);
  if (user.email_terverifikasi) {
    return jsonResponse(res, { sudah_terverifikasi: true }, 'Email sudah terverifikasi. Silakan login.');
  }
  const row = db.email_otp.get(user.id_user);
  if (!row) return jsonResponse(res, null, 'Kode OTP tidak ditemukan. Silakan minta kode baru.', 400);
  if (Date.now() > row.kedaluwarsa) return jsonResponse(res, null, 'Kode OTP sudah kedaluwarsa. Silakan minta kode baru.', 400);
  if (row.percobaan >= OTP_MAKS_PERCOBAAN) {
    return jsonResponse(res, null, 'Terlalu banyak percobaan salah. Silakan minta kode baru.', 400);
  }
  if (!bcrypt.compareSync(kode, row.kodeHash)) {
    row.percobaan += 1;
    return jsonResponse(res, null, 'Kode OTP salah.', 400);
  }

  user.email_terverifikasi = true;
  db.email_otp.delete(user.id_user);
  return jsonResponse(res, { terverifikasi: true }, 'Email berhasil diverifikasi. Silakan login.');
});

apiRouter.all('/auth/profil.php', (req, res) => {
  if (req.method === 'GET') {
    const idUser = Number(req.query.id_user ?? req.query.id ?? 0);
    if (!idUser || idUser <= 0) return jsonResponse(res, null, 'Parameter ID user tidak valid.', 400);
    const profil = profilLengkap(idUser);
    if (!profil) return jsonResponse(res, null, 'Data pengguna tidak ditemukan.', 404);
    return jsonResponse(res, profil, 'Data profil berhasil diambil.');
  }
  if (['POST', 'PUT'].includes(req.method)) {
    const idUser = Number(req.body?.id_user ?? req.query.id_user ?? 0);
    const nama = String(req.body?.nama ?? '').trim();
    if (!idUser || idUser <= 0 || !nama) {
      return jsonResponse(res, null, 'ID user dan nama wajib diisi.', 400);
    }
    const user = ambilUser(res, idUser);
    if (!user) return;
    user.nama = nama;
    return jsonResponse(res, profilLengkap(idUser), 'Profil berhasil diperbarui.');
  }
  return jsonResponse(res, null, 'Metode tidak diizinkan.', 405);
});

apiRouter.all('/auth/ubah_password.php', (req, res) => {
  if (!['POST', 'PUT'].includes(req.method)) return jsonResponse(res, null, 'Metode tidak diizinkan.', 405);
  const idUser = Number(req.body?.id_user ?? 0);
  const lama = String(req.body?.password_lama ?? '');
  const baru = String(req.body?.password_baru ?? '');
  if (!idUser || idUser <= 0 || !lama || !baru) {
    return jsonResponse(res, null, 'ID user, password lama, dan password baru wajib diisi.', 400);
  }
  if (baru.length < 8) return jsonResponse(res, null, 'Password baru minimal 8 karakter.', 400);
  const user = db.users.find((u) => u.id_user === idUser);
  if (!user) return jsonResponse(res, null, 'Pengguna tidak ditemukan.', 404);
  if (!cekPassword(lama, user.password)) return jsonResponse(res, null, 'Kata sandi lama tidak cocok.', 403);
  user.password = bcrypt.hashSync(baru, 8);
  return jsonResponse(res, null, 'Kata sandi berhasil diperbarui.');
});

apiRouter.post('/auth/foto_profil.php', upload.single('foto'), (req, res) => {
  const idUser = Number(req.body?.id_user ?? 0);
  const user = ambilUser(res, idUser);
  if (!user) return;
  if (!req.file) return jsonResponse(res, null, 'File foto wajib dikirim.', 400);
  try {
    const saved = saveUploadedFile(req.file, 'profil');
    user.foto_user = saved;
    return jsonResponse(res, { foto_user: saved }, 'Foto profil berhasil diperbarui.');
  } catch (err) {
    return jsonResponse(res, null, err.message, 400);
  }
});

/* ---------- MASTER ---------- */
apiRouter.get('/master/ruangan.php', (req, res) => {
  const data = [...db.ruangan].sort((a, b) => a.lantai - b.lantai || a.nama_ruangan.localeCompare(b.nama_ruangan));
  return jsonResponse(res, data, 'Data ruangan berhasil diambil.');
});

apiRouter.get('/master/kategori.php', (req, res) => {
  const data = [...db.kategori_fasilitas].sort((a, b) => a.id_fasilitas - b.id_fasilitas);
  return jsonResponse(res, data, 'Data kategori fasilitas berhasil diambil.');
});

apiRouter.get('/master/teknisi.php', (req, res) => {
  const onlyActive = Boolean(req.query.aktif);
  const data = db.teknisi
    .filter((t) => !onlyActive || t.status === 'Aktif')
    .map((t) => {
      const u = db.users.find((x) => x.id_user === t.id_user) || {};
      const tugasBerjalan = db.penanganan_tugas.filter((pt) => {
        if (pt.id_teknisi !== t.id_user || pt.waktu_selesai) return false;
        const p = db.pengaduan.find((x) => x.id_pengaduan === pt.id_pengaduan);
        return p && p.status === 'Diproses';
      }).length;
      return {
        id_user: u.id_user,
        nama: u.nama,
        email: u.email,
        foto_user: u.foto_user,
        id_teknisi: t.id_teknisi,
        nip: t.nip,
        spesialisasi: t.spesialisasi,
        status: t.status,
        tugas_berjalan: tugasBerjalan,
      };
    })
    .sort((a, b) => a.nama.localeCompare(b.nama));
  return jsonResponse(res, data, 'Data teknisi berhasil diambil.');
});

apiRouter.get('/master/mahasiswa.php', (req, res) => {
  const data = db.mahasiswa
    .map((m) => {
      const u = db.users.find((x) => x.id_user === m.id_user);
      return u ? { id_user: u.id_user, nama: u.nama, email: u.email, foto_user: u.foto_user, nim: m.nim, prodi: m.prodi } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.id_user - b.id_user);
  return jsonResponse(res, data, 'Data mahasiswa berhasil diambil.');
});

apiRouter.get('/master/dosen.php', (req, res) => {
  const data = db.dosen
    .map((d) => {
      const u = db.users.find((x) => x.id_user === d.id_user);
      return u ? { id_user: u.id_user, nama: u.nama, email: u.email, foto_user: u.foto_user, nip: d.nip, bidang_keahlian: d.bidang_keahlian } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.id_user - b.id_user);
  return jsonResponse(res, data, 'Data dosen berhasil diambil.');
});

/* ---------- PELAPOR ---------- */
apiRouter.post('/pelapor/buat_pengaduan.php', upload.any(), (req, res) => {
  const input = req.body || {};
  const idPelapor = Number(input.id_pelapor ?? 0);
  const idRuangan = Number(input.id_ruangan ?? 0);
  const idFasilitas = Number(input.id_fasilitas ?? input.id_kategori ?? 0);
  let judulLaporan = String(input.judul_laporan ?? input.judul_keluhan ?? '').trim();
  const deskripsi = String(input.deskripsi ?? '').trim();

  if (idPelapor <= 0 || idRuangan <= 0 || idFasilitas <= 0 || !judulLaporan || !deskripsi) {
    return jsonResponse(res, null, 'Data belum lengkap. Harap isi ruangan, kategori fasilitas, dan deskripsi kerusakan.', 400);
  }
  judulLaporan = potongTeks(judulLaporan, 150);

  const pelapor = ambilUser(res, idPelapor, ['mahasiswa', 'dosen'], 'pelapor');
  if (!pelapor) return;
  if (!db.ruangan.some((r) => r.id_ruangan === idRuangan)) {
    return jsonResponse(res, null, 'Ruangan tidak ditemukan.', 400);
  }
  if (!db.kategori_fasilitas.some((k) => k.id_fasilitas === idFasilitas)) {
    return jsonResponse(res, null, 'Kategori fasilitas tidak ditemukan.', 400);
  }

  const files = (req.files || []).filter((f) => f.fieldname === 'foto_bukti' || f.fieldname === 'foto_bukti[]');
  if (files.length > MAX_FOTO_PENGADUAN) {
    return jsonResponse(res, null, `Maksimal ${MAX_FOTO_PENGADUAN} foto per laporan.`, 400);
  }

  let fotoTersimpan = [];
  try {
    fotoTersimpan = files.map((f) => saveUploadedFile(f, 'bukti')).filter(Boolean);
  } catch (err) {
    return jsonResponse(res, null, err.message, 400);
  }

  const fotoBukti = fotoTersimpan.length ? fotoTersimpan.join(',') : null;
  const idPengaduan = nextId.pengaduan++;
  db.pengaduan.push({
    id_pengaduan: idPengaduan,
    id_pelapor: idPelapor,
    id_ruangan: idRuangan,
    id_fasilitas: idFasilitas,
    judul_laporan: judulLaporan,
    deskripsi,
    foto_bukti: fotoBukti,
    status: 'Menunggu Verifikasi',
    alasan_penolakan: null,
    tanggal_lapor: new Date(),
    id_verifikator: null,
  });

  catatRiwayat(idPengaduan, idPelapor, 'Menunggu Verifikasi', 'Laporan berhasil dikirim oleh pelapor.');

  return jsonResponse(
    res,
    { id_pengaduan: idPengaduan, foto_bukti: fotoBukti, foto_list: fotoTersimpan },
    'Pengaduan berhasil diajukan.',
    201
  );
});

apiRouter.get('/pelapor/riwayat.php', (req, res) => {
  const idPelapor = Number(req.query.id_pelapor ?? req.query.id ?? 0);
  if (!idPelapor || idPelapor <= 0) {
    return jsonResponse(res, null, 'Parameter ID pelapor (id_pelapor) tidak valid.', 400);
  }
  const data = db.pengaduan
    .filter((p) => p.id_pelapor === idPelapor)
    .sort((a, b) => new Date(b.tanggal_lapor) - new Date(a.tanggal_lapor) || b.id_pengaduan - a.id_pengaduan)
    .map(formatPengaduan);
  return jsonResponse(res, data, 'Data riwayat pengaduan berhasil dimuat.');
});

apiRouter.get('/pelapor/detail.php', (req, res) => {
  const idPengaduan = Number(req.query.id ?? req.query.id_pengaduan ?? 0);
  if (!idPengaduan || idPengaduan <= 0) return jsonResponse(res, null, 'Parameter ID pengaduan tidak valid.', 400);
  const p = db.pengaduan.find((x) => x.id_pengaduan === idPengaduan);
  if (!p) return jsonResponse(res, null, 'Pengaduan tidak ditemukan.', 404);
  const data = formatPengaduan(p);
  data.riwayat = ambilRiwayat(idPengaduan);
  return jsonResponse(res, data, 'Detail pengaduan berhasil diambil.');
});

apiRouter.get('/pelapor/status.php', (req, res) => {
  const idPengaduan = Number(req.query.id_pengaduan ?? req.query.id ?? 0);
  if (!idPengaduan || idPengaduan <= 0) return jsonResponse(res, null, 'Parameter ID pengaduan (id_pengaduan) tidak valid.', 400);
  return jsonResponse(res, ambilRiwayat(idPengaduan), 'Riwayat alur status pengaduan berhasil dimuat.');
});

/* ---------- TEKNISI ---------- */
apiRouter.get('/teknisi/tugas.php', (req, res) => {
  const idTeknisi = Number(req.query.id_teknisi ?? 0);
  const data = db.pengaduan
    .filter((p) => {
      if (!['Diproses', 'Selesai'].includes(p.status)) return false;
      const pt = db.penanganan_tugas.find((x) => x.id_pengaduan === p.id_pengaduan);
      if (!pt) return false;
      if (idTeknisi > 0 && pt.id_teknisi !== idTeknisi) return false;
      return true;
    })
    .map(formatPengaduan)
    .sort((a, b) => {
      const ta = new Date(a.waktu_selesai || a.tanggal_lapor).getTime();
      const tb = new Date(b.waktu_selesai || b.tanggal_lapor).getTime();
      return tb - ta || b.id_pengaduan - a.id_pengaduan;
    });
  return jsonResponse(res, data, 'Data tugas teknisi berhasil dimuat.');
});

function handleUpdateTugas(forceStatus) {
  return (req, res) => {
    const input = req.body || {};
    const idPengaduan = Number(req.query.id ?? input.id_pengaduan ?? input.id ?? 0);
    const idTeknisi = Number(input.id_teknisi ?? 0);
    const statusTugas = forceStatus || String(input.status_tugas ?? '').trim();
    const catatan = String(input.catatan_teknis ?? input.catatan ?? '').trim();

    if (idPengaduan <= 0) return jsonResponse(res, null, 'ID pengaduan tidak valid.', 400);
    if (idTeknisi <= 0) return jsonResponse(res, null, 'ID teknisi wajib diisi.', 400);
    if (!['Tugas Baru', 'Sedang Dikerjakan', 'Selesai'].includes(statusTugas)) {
      return jsonResponse(res, null, 'Status tugas tidak valid.', 400);
    }

    const teknisi = ambilUser(res, idTeknisi, ['teknisi'], 'teknisi');
    if (!teknisi) return;

    const pt = db.penanganan_tugas.find((x) => x.id_pengaduan === idPengaduan);
    const p = db.pengaduan.find((x) => x.id_pengaduan === idPengaduan);
    if (!pt || !p) return jsonResponse(res, null, 'Tugas untuk pengaduan ini tidak ditemukan.', 404);
    if (pt.id_teknisi !== idTeknisi) return jsonResponse(res, null, 'Tugas ini ditugaskan kepada teknisi lain.', 403);

    const sudahDiterima = p.status === 'Selesai';
    if (!sudahDiterima && p.status !== 'Diproses') {
      return jsonResponse(res, null, 'Laporan ini tidak sedang dalam tahap perbaikan.', 409);
    }

    const fotoHasilExisting = String(pt.foto_hasil || '').trim();
    if (statusTugas === 'Selesai' && !req.file && !fotoHasilExisting) {
      return jsonResponse(res, null, 'Foto hasil pengerjaan wajib diisi.', 400);
    }

    let fotoHasilBaru = null;
    if (req.file) {
      try {
        fotoHasilBaru = saveUploadedFile(req.file, 'hasil');
      } catch (err) {
        return jsonResponse(res, null, err.message, 400);
      }
    }

    const mulaiBaru = pt.waktu_mulai === null;
    const selesaiSebelumnya = pt.waktu_selesai !== null;
    let pesan;

    if (sudahDiterima) {
      if (catatan) pt.catatan_teknisi = catatan;
      if (fotoHasilBaru) pt.foto_hasil = fotoHasilBaru;
      pesan = 'Catatan dan bukti pengerjaan diperbarui.';
    } else {
      if (statusTugas === 'Tugas Baru') {
        pt.waktu_mulai = null;
        pt.waktu_selesai = null;
      } else if (statusTugas === 'Sedang Dikerjakan') {
        pt.waktu_mulai = pt.waktu_mulai || new Date();
        pt.waktu_selesai = null;
      } else {
        pt.waktu_mulai = pt.waktu_mulai || new Date();
        pt.waktu_selesai = new Date();
      }
      if (catatan) pt.catatan_teknisi = catatan;
      if (fotoHasilBaru) pt.foto_hasil = fotoHasilBaru;

      if (statusTugas === 'Selesai') {
        catatRiwayat(idPengaduan, idTeknisi, 'Menunggu Review Hasil', catatan || 'Perbaikan telah selesai dikerjakan teknisi.');
        pesan = 'Tugas ditandai selesai. Menunggu review hasil oleh verifikator.';
      } else if (statusTugas === 'Sedang Dikerjakan' && (mulaiBaru || selesaiSebelumnya)) {
        catatRiwayat(
          idPengaduan,
          idTeknisi,
          'Dalam Perbaikan',
          (mulaiBaru ? 'Teknisi mulai mengerjakan perbaikan.' : 'Teknisi mengerjakan ulang perbaikan.') +
            (catatan ? ' ' + catatan : '')
        );
        pesan = 'Status tugas diperbarui menjadi Sedang Dikerjakan.';
      } else {
        pesan = 'Tugas berhasil diperbarui.';
      }
    }

    return jsonResponse(res, formatPengaduan(p), pesan);
  };
}

apiRouter.post('/teknisi/update_tugas.php', upload.single('foto_hasil'), handleUpdateTugas(null));
apiRouter.post('/teknisi/selesai.php', upload.single('foto_hasil'), handleUpdateTugas('Selesai'));

/* ---------- VERIFIKATOR ---------- */
apiRouter.get('/verifikator/dashboard.php', (req, res) => {
  const laporan = [...db.pengaduan]
    .sort((a, b) => new Date(b.tanggal_lapor) - new Date(a.tanggal_lapor) || b.id_pengaduan - a.id_pengaduan)
    .map(formatPengaduan);

  const ringkasan = { total: laporan.length, menunggu_verifikasi: 0, diproses: 0, selesai: 0, ditolak: 0 };
  for (const l of laporan) {
    if (l.status === 'Menunggu Verifikasi') ringkasan.menunggu_verifikasi++;
    else if (l.status === 'Diproses' || l.status === 'Diteruskan ke Pusat') ringkasan.diproses++;
    else if (l.status === 'Selesai') ringkasan.selesai++;
    else if (l.status === 'Ditolak') ringkasan.ditolak++;
  }

  return jsonResponse(res, { ringkasan, laporan }, 'Data dashboard verifikator berhasil dimuat.');
});

apiRouter.get('/verifikator/detail.php', (req, res) => {
  const idPengaduan = Number(req.query.id ?? req.query.id_pengaduan ?? 0);
  if (!idPengaduan || idPengaduan <= 0) return jsonResponse(res, null, 'Parameter ID pengaduan tidak valid.', 400);
  const p = db.pengaduan.find((x) => x.id_pengaduan === idPengaduan);
  if (!p) return jsonResponse(res, null, 'Pengaduan tidak ditemukan.', 404);
  const data = formatPengaduan(p);
  data.riwayat = ambilRiwayat(idPengaduan);
  return jsonResponse(res, data, 'Detail pengaduan berhasil dimuat.');
});

apiRouter.post('/verifikator/verifikasi.php', (req, res) => {
  const input = req.body || {};
  const idPengaduan = Number(req.query.id ?? input.id_pengaduan ?? input.id ?? 0);
  const idVerifikator = Number(input.id_verifikator ?? input.id_sekjur ?? 0);
  let aksi = String(input.aksi ?? '').trim();
  const alasan = String(input.alasan ?? input.alasan_penolakan ?? input.keterangan ?? '').trim();
  const idTeknisi = Number(input.id_teknisi ?? 0);

  if (idPengaduan <= 0) return jsonResponse(res, null, 'ID pengaduan tidak valid.', 400);
  const verifikator = ambilUser(res, idVerifikator, ['sekjur'], 'verifikator');
  if (!verifikator) return;

  const p = db.pengaduan.find((x) => x.id_pengaduan === idPengaduan);
  if (!p) return jsonResponse(res, null, 'Pengaduan tidak ditemukan.', 404);

  const formatted = formatPengaduan(p);
  const statusUi = formatted.status_ui;

  if (!aksi && input.status) {
    const st = String(input.status).trim();
    if (st === 'Diproses' || st === 'Disetujui') aksi = 'setujui_teknisi';
    else if (st === 'Diteruskan ke Pusat') aksi = 'teruskan_pusat';
    else if (st === 'Ditolak') aksi = 'tolak';
    else if (st === 'Selesai') aksi = statusUi === 'Diteruskan ke Pusat' ? 'selesai_pusat' : 'terima_hasil';
  }

  const syarat = {
    setujui_teknisi: 'Menunggu Verifikasi',
    teruskan_pusat: 'Menunggu Verifikasi',
    tolak: 'Menunggu Verifikasi',
    batal_tolak: 'Ditolak',
    terima_hasil: 'Menunggu Review Hasil',
    tolak_hasil: 'Menunggu Review Hasil',
    selesai_pusat: 'Diteruskan ke Pusat',
  };

  if (!syarat[aksi]) return jsonResponse(res, null, 'Aksi verifikasi tidak dikenali.', 400);
  if (statusUi !== syarat[aksi]) {
    return jsonResponse(res, null, `Aksi tidak dapat dilakukan: status laporan saat ini "${statusUi}", seharusnya "${syarat[aksi]}".`, 409);
  }
  if (['tolak', 'batal_tolak', 'tolak_hasil'].includes(aksi) && !alasan) {
    return jsonResponse(res, null, 'Alasan wajib diisi.', 400);
  }

  let pesan = '';
  switch (aksi) {
    case 'setujui_teknisi': {
      if (idTeknisi <= 0) return jsonResponse(res, null, 'Pilih teknisi yang akan ditugaskan.', 400);
      const uTek = db.users.find((u) => u.id_user === idTeknisi && u.role === 'teknisi');
      const dTek = db.teknisi.find((t) => t.id_user === idTeknisi);
      if (!uTek || !dTek) return jsonResponse(res, null, 'Teknisi tidak ditemukan.', 404);
      if (dTek.status !== 'Aktif') {
        return jsonResponse(res, null, `Teknisi ${uTek.nama} sedang berstatus ${dTek.status} dan tidak dapat ditugaskan.`, 409);
      }
      p.status = 'Diproses';
      p.id_verifikator = idVerifikator;
      p.alasan_penolakan = null;

      let pt = db.penanganan_tugas.find((x) => x.id_pengaduan === idPengaduan);
      if (!pt) {
        pt = { id_penanganan: nextId.penanganan++, id_pengaduan: idPengaduan };
        db.penanganan_tugas.push(pt);
      }
      pt.id_teknisi = idTeknisi;
      pt.waktu_mulai = null;
      pt.waktu_selesai = null;
      pt.foto_hasil = null;
      pt.foto_sebelum = null;
      pt.catatan_teknisi = null;
      pt.revisi_ke = 0;
      pt.catatan_revisi = null;

      catatRiwayat(
        idPengaduan,
        idVerifikator,
        'Dalam Perbaikan',
        `Laporan disetujui dan ditugaskan ke teknisi ${uTek.nama}${alasan ? '. ' + alasan : '.'}`
      );
      pesan = `Laporan disetujui dan ditugaskan ke ${uTek.nama}.`;
      break;
    }
    case 'teruskan_pusat':
      p.status = 'Diteruskan ke Pusat';
      p.id_verifikator = idVerifikator;
      p.alasan_penolakan = null;
      catatRiwayat(idPengaduan, idVerifikator, 'Diteruskan ke Pusat', `Laporan diteruskan ke UPA PP Pusat${alasan ? '. ' + alasan : '.'}`);
      pesan = 'Laporan diteruskan ke UPA PP Pusat.';
      break;
    case 'tolak':
      p.status = 'Ditolak';
      p.id_verifikator = idVerifikator;
      p.alasan_penolakan = alasan;
      catatRiwayat(idPengaduan, idVerifikator, 'Ditolak', 'Laporan ditolak: ' + alasan);
      buatNotifikasi(p.id_pelapor, idPengaduan, 'dikembalikan', alasan);
      pesan = 'Laporan ditolak.';
      break;
    case 'batal_tolak':
      p.status = 'Menunggu Verifikasi';
      p.id_verifikator = null;
      p.alasan_penolakan = null;
      catatRiwayat(idPengaduan, idVerifikator, 'Menunggu Verifikasi', 'Penolakan dibatalkan: ' + alasan);
      pesan = 'Penolakan dibatalkan. Laporan kembali ke antrean verifikasi.';
      break;
    case 'terima_hasil':
      p.status = 'Selesai';
      p.id_verifikator = idVerifikator;
      catatRiwayat(idPengaduan, idVerifikator, 'Selesai', 'Hasil perbaikan diterima.' + (alasan ? ' ' + alasan : ''));
      buatNotifikasi(p.id_pelapor, idPengaduan, 'selesai');
      pesan = 'Hasil perbaikan diterima. Laporan selesai.';
      break;
    case 'tolak_hasil': {
      const pt = db.penanganan_tugas.find((x) => x.id_pengaduan === idPengaduan);
      if (pt) {
        pt.waktu_selesai = null;
        pt.revisi_ke = Number(pt.revisi_ke || 0) + 1;
        pt.catatan_revisi = alasan;
      }
      catatRiwayat(idPengaduan, idVerifikator, 'Dalam Perbaikan', 'Hasil perbaikan ditolak: ' + alasan);
      pesan = 'Hasil ditolak. Laporan dikembalikan ke teknisi untuk dikerjakan ulang.';
      break;
    }
    case 'selesai_pusat':
      p.status = 'Selesai';
      p.id_verifikator = idVerifikator;
      catatRiwayat(idPengaduan, idVerifikator, 'Selesai', 'Penanganan di UPA PP Pusat selesai.' + (alasan ? ' ' + alasan : ''));
      buatNotifikasi(p.id_pelapor, idPengaduan, 'selesai');
      pesan = 'Laporan ditandai selesai.';
      break;
  }

  return jsonResponse(res, formatPengaduan(p), pesan);
});

apiRouter.all('/verifikator/kelola_teknisi.php', (req, res) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return jsonResponse(res, null, 'Metode tidak diizinkan.', 405);
  }
  const input = req.body || {};
  const idVerifikator = Number(input.id_verifikator ?? req.query.id_verifikator ?? 0);
  if (!ambilUser(res, idVerifikator, ['sekjur'], 'verifikator')) return;

  const nama = String(input.nama ?? '').trim();
  const email = String(input.email ?? '').trim();
  const password = String(input.password ?? '');
  const nip = String(input.nip ?? '').trim();
  const spesialisasi = String(input.spesialisasi ?? '').trim();
  const status = String(input.status ?? 'Aktif').trim();

  if (req.method === 'POST') {
    if (!nama || !email || !nip || !spesialisasi) {
      return jsonResponse(res, null, 'Nama, email, ID/NIP, dan spesialisasi wajib diisi.', 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse(res, null, 'Format email tidak valid.', 400);
    if (password.length < 8) return jsonResponse(res, null, 'Password awal minimal 8 karakter.', 400);
    if (!['Aktif', 'Cuti', 'Nonaktif'].includes(status)) return jsonResponse(res, null, 'Status tidak valid.', 400);
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) return jsonResponse(res, null, 'Email sudah terdaftar.', 409);
    if (db.teknisi.some((t) => t.nip === nip)) return jsonResponse(res, null, 'ID/NIP sudah terdaftar.', 409);

    const idUser = nextId.user++;
    db.users.push({
      id_user: idUser,
      nama,
      email,
      password: bcrypt.hashSync(password, 8),
      role: 'teknisi',
      foto_user: null,
      email_terverifikasi: true,
    });
    db.teknisi.push({
      id_teknisi: nextId.teknisi++,
      id_user: idUser,
      nip,
      spesialisasi,
      status,
    });
    return jsonResponse(res, { id_user: idUser }, 'Teknisi baru berhasil ditambahkan.', 201);
  }

  const idUser = Number(input.id_user ?? req.query.id_user ?? 0);
  const uTek = db.users.find((u) => u.id_user === idUser && u.role === 'teknisi');
  const dTek = db.teknisi.find((t) => t.id_user === idUser);
  if (!uTek || !dTek) return jsonResponse(res, null, 'Teknisi tidak ditemukan.', 404);

  if (req.method === 'DELETE') {
    if (db.penanganan_tugas.some((pt) => pt.id_teknisi === idUser)) {
      return jsonResponse(res, null, 'Teknisi ini memiliki riwayat tugas sehingga tidak dapat dihapus. Ubah statusnya menjadi Nonaktif.', 409);
    }
    if (db.riwayat_status.some((rs) => rs.changed_by === idUser)) {
      return jsonResponse(res, null, 'Teknisi ini tercatat pada riwayat laporan sehingga tidak dapat dihapus. Ubah statusnya menjadi Nonaktif.', 409);
    }
    db.teknisi = db.teknisi.filter((t) => t.id_user !== idUser);
    db.users = db.users.filter((u) => u.id_user !== idUser);
    return jsonResponse(res, null, 'Teknisi berhasil dihapus.');
  }

  // PUT / PATCH
  if (!nama || !email || !nip || !spesialisasi) {
    return jsonResponse(res, null, 'Nama, email, ID/NIP, dan spesialisasi wajib diisi.', 400);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse(res, null, 'Format email tidak valid.', 400);
  if (!['Aktif', 'Cuti', 'Nonaktif'].includes(status)) return jsonResponse(res, null, 'Status tidak valid.', 400);
  if (password !== '' && password.length < 8) return jsonResponse(res, null, 'Password baru minimal 8 karakter.', 400);
  if (db.users.some((u) => u.id_user !== idUser && u.email.toLowerCase() === email.toLowerCase())) {
    return jsonResponse(res, null, 'Email sudah dipakai pengguna lain.', 409);
  }
  if (db.teknisi.some((t) => t.id_user !== idUser && t.nip === nip)) {
    return jsonResponse(res, null, 'ID/NIP sudah dipakai teknisi lain.', 409);
  }

  uTek.nama = nama;
  uTek.email = email;
  if (password !== '') uTek.password = bcrypt.hashSync(password, 8);
  dTek.nip = nip;
  dTek.spesialisasi = spesialisasi;
  dTek.status = status;

  return jsonResponse(res, null, 'Data teknisi berhasil diperbarui.');
});

apiRouter.all('/verifikator/kelola_sarpras.php', (req, res) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    return jsonResponse(res, null, 'Metode tidak diizinkan.', 405);
  }
  const input = req.body || {};
  const idVerifikator = Number(input.id_verifikator ?? req.query.id_verifikator ?? 0);
  if (!ambilUser(res, idVerifikator, ['sekjur'], 'verifikator')) return;

  const idFasilitas = Number(input.id_fasilitas ?? req.query.id_fasilitas ?? 0);
  const nama = String(input.nama_kategori ?? '').trim();
  const deskripsi = String(input.deskripsi ?? '').trim();

  if (req.method === 'POST') {
    if (!nama) return jsonResponse(res, null, 'Nama sarpras wajib diisi.', 400);
    if (nama.length > 100) return jsonResponse(res, null, 'Nama sarpras maksimal 100 karakter.', 400);
    if (deskripsi.length > 500) return jsonResponse(res, null, 'Deskripsi maksimal 500 karakter.', 400);
    if (db.kategori_fasilitas.some((k) => k.nama_kategori.toLowerCase() === nama.toLowerCase())) {
      return jsonResponse(res, null, `Sarpras "${nama}" sudah ada.`, 409);
    }
    const idBaru = nextId.fasilitas++;
    db.kategori_fasilitas.push({ id_fasilitas: idBaru, nama_kategori: nama, deskripsi: deskripsi || null });
    return jsonResponse(res, { id_fasilitas: idBaru }, 'Sarpras baru berhasil ditambahkan.', 201);
  }

  if (idFasilitas <= 0) return jsonResponse(res, null, 'ID sarpras wajib diisi.', 400);
  const kat = db.kategori_fasilitas.find((k) => k.id_fasilitas === idFasilitas);
  if (!kat) return jsonResponse(res, null, 'Sarpras tidak ditemukan.', 404);

  if (req.method === 'DELETE') {
    const dipakai = db.pengaduan.filter((p) => p.id_fasilitas === idFasilitas).length;
    if (dipakai > 0) {
      return jsonResponse(res, null, `Sarpras "${kat.nama_kategori}" dipakai pada ${dipakai} laporan sehingga tidak dapat dihapus.`, 409);
    }
    db.kategori_fasilitas = db.kategori_fasilitas.filter((k) => k.id_fasilitas !== idFasilitas);
    return jsonResponse(res, null, 'Sarpras berhasil dihapus.');
  }

  // PUT / PATCH
  if (!nama) return jsonResponse(res, null, 'Nama sarpras wajib diisi.', 400);
  if (nama.length > 100) return jsonResponse(res, null, 'Nama sarpras maksimal 100 karakter.', 400);
  if (deskripsi.length > 500) return jsonResponse(res, null, 'Deskripsi maksimal 500 karakter.', 400);
  if (db.kategori_fasilitas.some((k) => k.id_fasilitas !== idFasilitas && k.nama_kategori.toLowerCase() === nama.toLowerCase())) {
    return jsonResponse(res, null, `Sarpras "${nama}" sudah ada.`, 409);
  }
  kat.nama_kategori = nama;
  kat.deskripsi = deskripsi || null;
  return jsonResponse(res, null, 'Data sarpras berhasil diperbarui.');
});

/* ---------- LAPORAN & STATISTIK ---------- */
apiRouter.get('/laporan/daftar.php', (req, res) => {
  const idVerifikator = Number(req.query.id_verifikator ?? 0);
  const vUser = db.users.find((u) => u.id_user === idVerifikator);
  if (!vUser || vUser.role !== 'sekjur') {
    return res.status(403).json({ ok: false, message: 'Akses ditolak: hanya verifikator yang boleh membuka daftar laporan.' });
  }

  let items = [...db.pengaduan].map(formatPengaduan);
  let tanggalDari = null;
  let tanggalSampai = null;
  let perPage = 10;
  let page = 1;

  if (req.query.id_pengaduan !== undefined) {
    const idPengaduan = Number(req.query.id_pengaduan);
    if (!Number.isInteger(idPengaduan) || idPengaduan <= 0) {
      return res.status(400).json({ ok: false, message: 'ID laporan tidak valid.' });
    }
    perPage = 1;
    items = items.filter((x) => x.id_pengaduan === idPengaduan);
  } else {
    const perPageVal = Number(req.query.per_page || 10);
    perPage = [10, 25, 50].includes(perPageVal) ? perPageVal : 10;
    const pageVal = Number(req.query.page || 1);
    page = Number.isInteger(pageVal) && pageVal > 0 ? pageVal : 1;

    const statusMap = {
      menunggu_verifikasi: 'Menunggu Verifikasi',
      diteruskan_ke_pusat: 'Diteruskan ke Pusat',
      dalam_perbaikan: 'Dalam Perbaikan',
      menunggu_review_hasil: 'Menunggu Review Hasil',
      selesai: 'Selesai',
      ditolak: 'Ditolak',
    };
    let status = String(req.query.status ?? '').trim();
    if (status === 'Semua') status = '';
    status = statusMap[status] || status;

    const tanggalAda = Boolean(req.query.tanggal_dari || req.query.tanggal_sampai);
    const semuaTanggal = req.query.tanggal_semua === '1' || (!tanggalAda && status !== '');
    if (!semuaTanggal) {
      const todayStr = jakartaDateYmd(new Date());
      const sevenDaysAgoStr = jakartaDateYmd(daysAgo(7));
      tanggalDari = req.query.tanggal_dari ? String(req.query.tanggal_dari) : sevenDaysAgoStr;
      tanggalSampai = req.query.tanggal_sampai ? String(req.query.tanggal_sampai) : todayStr;
      if (tanggalDari > tanggalSampai) {
        return res.status(400).json({ ok: false, message: 'Tanggal dari tidak boleh melewati tanggal sampai.' });
      }
      items = items.filter((item) => {
        const ymd = jakartaDateYmd(item.tanggal_lapor);
        return ymd >= tanggalDari && ymd <= tanggalSampai;
      });
    }

    if (status) {
      items = items.filter((item) => item.status_ui === status);
    }
  }

  items.sort((a, b) => new Date(b.tanggal_lapor) - new Date(a.tanggal_lapor) || b.id_pengaduan - a.id_pengaduan);
  const total = items.length;
  const totalPages = Math.ceil(total / perPage);
  page = Math.min(page, Math.max(1, totalPages));
  const offset = (page - 1) * perPage;
  const paged = items.slice(offset, offset + perPage).map((item) => ({
    ...item,
    riwayat_status: ambilRiwayat(item.id_pengaduan),
  }));

  return res.json({
    ok: true,
    data: paged,
    meta: {
      total,
      page,
      per_page: perPage,
      total_pages: totalPages,
      tanggal_dari: tanggalDari,
      tanggal_sampai: tanggalSampai,
    },
  });
});

apiRouter.get('/laporan/mengendap.php', (req, res) => {
  const idVerifikator = Number(req.query.id_verifikator ?? 0);
  const vUser = db.users.find((u) => u.id_user === idVerifikator);
  if (!vUser || vUser.role !== 'sekjur') {
    return res.status(403).json({ ok: false, pesan: 'Akses ditolak.' });
  }

  const todayYmd = jakartaDateYmd(new Date());
  const todayUtc = new Date(todayYmd + 'T00:00:00Z');

  const data = db.pengaduan
    .filter((p) => p.status === 'Diteruskan ke Pusat')
    .map((p) => {
      const pusatLogs = db.riwayat_status.filter(
        (rs) => rs.id_pengaduan === p.id_pengaduan && rs.status_baru === 'Diteruskan ke Pusat'
      );
      if (!pusatLogs.length) return null;
      const latest = pusatLogs.reduce((a, b) => (new Date(a.timestamp) > new Date(b.timestamp) ? a : b));
      const logUtc = new Date(jakartaDateYmd(latest.timestamp) + 'T00:00:00Z');
      const hariMengendap = Math.round((todayUtc - logUtc) / 86400000);
      if (hariMengendap <= 3) return null;
      const r = db.ruangan.find((x) => x.id_ruangan === p.id_ruangan);
      return {
        id_pengaduan: p.id_pengaduan,
        judul: p.judul_laporan,
        lokasi: r ? r.nama_ruangan : '-',
        hari_mengendap: hariMengendap,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.hari_mengendap - a.hari_mengendap || b.id_pengaduan - a.id_pengaduan);

  return res.json({ ok: true, data, meta: { total: data.length } });
});

apiRouter.get('/statistik/ringkasan.php', (req, res) => {
  const idVerifikator = Number(req.query.id_verifikator ?? 0);
  if (idVerifikator <= 0) return res.status(400).json({ ok: false, message: 'ID verifikator wajib diisi.' });
  const vUser = db.users.find((u) => u.id_user === idVerifikator);
  if (!vUser) return res.status(403).json({ ok: false, message: 'Verifikator tidak ditemukan.' });
  if (vUser.role !== 'sekjur') {
    return res.status(403).json({ ok: false, message: 'Akses ditolak: hanya verifikator yang boleh membuka ringkasan laporan.' });
  }

  const formatted = db.pengaduan.map(formatPengaduan);
  const count = (fn) => formatted.filter(fn).length;
  return res.json({
    ok: true,
    data: {
      menunggu_verifikasi: count((x) => x.status === 'Menunggu Verifikasi'),
      diteruskan_ke_pusat: count((x) => x.status === 'Diteruskan ke Pusat'),
      dalam_perbaikan: count((x) => x.status_ui === 'Dalam Perbaikan'),
      menunggu_review_hasil: count((x) => x.status_ui === 'Menunggu Review Hasil'),
      selesai: count((x) => x.status === 'Selesai'),
      ditolak: count((x) => x.status === 'Ditolak'),
      total: formatted.length,
    },
  });
});

/* ---------- NOTIFIKASI PELAPOR ---------- */
function formatRelativeTime(dateInput) {
  const d = new Date(dateInput);
  const detik = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (detik < 60) return 'Baru saja';
  if (detik < 3600) return `${Math.floor(detik / 60)} menit lalu`;
  if (detik < 86400) return `${Math.floor(detik / 3600)} jam lalu`;
  const yesterday = jakartaDateYmd(daysAgo(1));
  if (jakartaDateYmd(d) === yesterday) return 'Kemarin';
  if (detik < 604800) return `${Math.floor(detik / 86400)} hari lalu`;
  const bulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const jd = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${String(jd.getUTCDate()).padStart(2, '0')} ${bulan[jd.getUTCMonth()]} ${jd.getUTCFullYear()}`;
}

apiRouter.get('/notifikasi.php', (req, res) => {
  const pelapor = autentikasiToken(req, res, ['mahasiswa', 'dosen']);
  if (!pelapor) return;

  const tab = String(req.query.tab ?? 'semua');
  if (!['semua', 'belum'].includes(tab)) {
    return jsonResponse(res, null, 'Tab notifikasi tidak valid.', 400);
  }
  const limitVal = Number(req.query.limit || 5);
  const pageVal = Number(req.query.page || 1);
  const limit = Number.isInteger(limitVal) && limitVal > 0 ? Math.min(limitVal, 50) : 5;
  const page = Number.isInteger(pageVal) && pageVal > 0 ? pageVal : 1;
  const offset = (page - 1) * limit;

  const allUserNotifs = db.notifikasi.filter((n) => n.id_pelapor === pelapor.id_user);
  const unreadCount = allUserNotifs.filter((n) => n.dibaca_pada === null).length;

  const filtered = allUserNotifs
    .filter((n) => tab !== 'belum' || n.dibaca_pada === null)
    .sort((a, b) => new Date(b.dibuat_pada) - new Date(a.dibuat_pada) || b.id_notifikasi - a.id_notifikasi)
    .slice(offset, offset + limit)
    .map((n) => ({
      id: n.id_notifikasi,
      tipe: n.tipe,
      judul: n.judul,
      pesan: n.pesan,
      id_pengaduan: n.id_pengaduan,
      dibaca: n.dibaca_pada !== null,
      waktu_relatif: formatRelativeTime(n.dibuat_pada),
      dibuat_pada: toJakartaIso(n.dibuat_pada),
    }));

  return jsonResponse(res, { jumlah_belum_dibaca: unreadCount, items: filtered }, 'Notifikasi berhasil dimuat.');
});

apiRouter.post('/notifikasi_baca.php', (req, res) => {
  const pelapor = autentikasiToken(req, res, ['mahasiswa', 'dosen']);
  if (!pelapor) return;
  const id = Number(req.body?.id ?? 0);
  if (!Number.isInteger(id) || id <= 0) {
    return jsonResponse(res, null, 'ID notifikasi tidak valid.', 400);
  }
  const notif = db.notifikasi.find((n) => n.id_notifikasi === id && n.id_pelapor === pelapor.id_user);
  if (!notif) return jsonResponse(res, null, 'Notifikasi tidak ditemukan.', 404);
  if (!notif.dibaca_pada) notif.dibaca_pada = new Date();
  return jsonResponse(res, { id, dibaca: true }, 'Notifikasi ditandai sudah dibaca.');
});

apiRouter.post('/notifikasi_baca_semua.php', (req, res) => {
  const pelapor = autentikasiToken(req, res, ['mahasiswa', 'dosen']);
  if (!pelapor) return;
  let count = 0;
  for (const n of db.notifikasi) {
    if (n.id_pelapor === pelapor.id_user && n.dibaca_pada === null) {
      n.dibaca_pada = new Date();
      count++;
    }
  }
  return jsonResponse(res, { ditandai: count }, 'Semua notifikasi ditandai sudah dibaca.');
});

/* ---------- EXPORT WORD (.DOCX) ---------- */
function tanggalIndonesia(dateInput = new Date()) {
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  const jd = new Date(d.getTime() + 7 * 3600 * 1000);
  return `${jd.getUTCDate()} ${bulan[jd.getUTCMonth()]} ${jd.getUTCFullYear()}`;
}

apiRouter.post('/export_dokumen.php', async (req, res) => {
  try {
    const input = req.body || {};
    const ids = [...new Set((Array.isArray(input.ids) ? input.ids : []).map((v) => Number(v)).filter((v) => Number.isInteger(v) && v > 0))];
    if (!ids.length) return jsonResponse(res, null, 'Tidak ada laporan yang dipilih.', 400);
    if (ids.length > 40) return jsonResponse(res, null, 'Maksimal 40 laporan per dokumen. Pilih lebih sedikit laporan.', 400);

    const verifikator = ambilUser(res, Number(input.id_verifikator ?? 0), ['sekjur'], 'verifikator');
    if (!verifikator) return;

    const rows = db.pengaduan
      .filter((p) => ids.includes(p.id_pengaduan))
      .sort((a, b) => new Date(a.tanggal_lapor) - new Date(b.tanggal_lapor) || a.id_pengaduan - b.id_pengaduan)
      .map(formatPengaduan);

    if (!rows.length) return jsonResponse(res, null, 'Data laporan tidak ditemukan.', 404);

    const nomorSurat = String(input.nomor_surat ?? '').trim() || `……../TI/RT/${new Date().getFullYear()}`;
    const border = { style: BorderStyle.SINGLE, size: 4, color: '94a3b8' };
    const borders = { top: border, bottom: border, left: border, right: border };

    const headerCells = ['No', 'Tanggal', 'Lokasi', 'Kategori', 'Kerusakan', 'Pelapor'].map(
      (label) =>
        new TableCell({
          borders,
          children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, size: 20 })] })],
        })
    );

    const dataRows = rows.map((row, idx) => {
      const lokasi = `${row.nama_ruangan}${row.lantai ? ' Lantai ' + row.lantai : ''}`;
      const cells = [
        String(idx + 1),
        tanggalIndonesia(row.tanggal_lapor),
        lokasi,
        row.nama_kategori,
        `${row.judul_laporan}\n${row.deskripsi}`,
        row.nama_pelapor,
      ];
      return new TableRow({
        children: cells.map(
          (val) =>
            new TableCell({
              borders,
              children: [new Paragraph({ children: [new TextRun({ text: String(val || '-'), size: 18 })] })],
            })
        ),
      });
    });

    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              heading: HeadingLevel.HEADING_2,
              alignment: AlignmentType.CENTER,
              children: [new TextRun({ text: 'JURUSAN TEKNOLOGI INFORMASI - POLITEKNIK NEGERI MALANG', bold: true })],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 240 },
              children: [new TextRun({ text: 'Laporan Kerusakan Sarana & Prasarana untuk UPA PP Pusat', bold: true })],
            }),
            new Paragraph({ children: [new TextRun({ text: `Nomor Surat : ${nomorSurat}` })] }),
            new Paragraph({ children: [new TextRun({ text: `Tanggal     : ${tanggalIndonesia()}` })] }),
            new Paragraph({
              spacing: { after: 240 },
              children: [new TextRun({ text: `Total Laporan: ${rows.length} laporan` })],
            }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [new TableRow({ children: headerCells }), ...dataRows],
            }),
          ],
        },
      ],
    });

    const buffer = await Packer.toBuffer(doc);
    const namaFile = `Laporan_Kerusakan_UPA_PP_${jakartaDateYmd()}.docx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    res.setHeader('Content-Disposition', `attachment; filename="${namaFile}"`);
    res.setHeader('Content-Length', buffer.length);
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(buffer);
  } catch (err) {
    return jsonResponse(res, null, 'Gagal membuat dokumen Word: ' + err.message, 500);
  }
});

// Mount API router at both root (/) and /api so all frontend paths resolve
app.use('/api', apiRouter);
app.use('/', apiRouter);

// Redirect typo route if ever visited directly
app.get('/verifikator/laporan_pusat.html', (req, res) => {
  res.redirect(302, '/verifikator/laporan-pusat.html');
});

// Serve uploads and static frontend
app.use('/uploads', express.static(UPLOADS_DIR));
app.use(express.static(FRONTEND_DIR));

app.listen(PORT, HOST, () => {
  console.log(`ADUIN server running at http://${HOST}:${PORT}`);
});
