// Modul baca data Supabase untuk ATS-TSURAYYA.
// Tahap ini HANYA MEMBACA. Tidak ada fungsi tulis di file ini.

const SUPABASE_URL = 'https://whxvywscqqvahiiszbkh.supabase.co';
const SUPABASE_KEY = 'sb_publishable_HdqAnyzcioy4VzMH8JDZ-A_6xkCpilT';
const sbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const TABEL_ATS = [
  'pengirim', 'barang_masuk', 'transaksi_pengecer', 'diluar',
  'pembayaran', 'pembayaran_rincian', 'setoran_pengirim', 'pecahan_nota',
  'uang_makan_anak', 'uang_makan_bayar', 'uang_makan_absen', 'riwayat'
];

// Jumlah baris yang seharusnya ada (sesuai hasil migrasi).
const JUMLAH_SEHARUSNYA = {
  pengirim: 79, barang_masuk: 240, transaksi_pengecer: 620, diluar: 101,
  pembayaran: 590, pembayaran_rincian: 680, setoran_pengirim: 73, pecahan_nota: 2,
  uang_makan_anak: 3, uang_makan_bayar: 3, uang_makan_absen: 9, riwayat: 300
};

async function sudahLogin() {
  const { data } = await sbClient.auth.getSession();
  return data.session ? data.session.user.email : null;
}

async function loginEmail(email, password) {
  const { error } = await sbClient.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  return true;
}

// Ambil semua baris aktif (dihapus = false) dari satu tabel, per 1000 baris.
async function ambilTabel(tabel) {
  const hasil = [];
  const UKURAN = 1000;
  for (let dari = 0; ; dari += UKURAN) {
    const { data, error } = await sbClient
      .from(tabel)
      .select('*')
      .eq('dihapus', false)
      .order('dibuat_pada', { ascending: true })
      .order('id', { ascending: true })
      .range(dari, dari + UKURAN - 1);
    if (error) throw new Error(tabel + ': ' + JSON.stringify(error));
    hasil.push(...data);
    if (data.length < UKURAN) break;
  }
  // Urutkan sesuai urutan asli di aplikasi (ID lama = urutan pembuatan).
  if (hasil.length && hasil.every(r => r.id_lama !== undefined && r.id_lama !== null && /^\d+$/.test(r.id_lama))) {
    hasil.sort((a, b) => Number(a.id_lama) - Number(b.id_lama));
  }
  return hasil;
}

// Ambil semua tabel sekaligus. Hasilnya objek: { pengirim: [...], barang_masuk: [...], ... }
async function ambilSemuaTabel() {
  const out = {};
  for (const t of TABEL_ATS) out[t] = await ambilTabel(t);
  return out;
}
