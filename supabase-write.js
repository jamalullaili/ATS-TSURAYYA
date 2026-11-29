// Menulis perubahan pengirim, barang, transaksi pengecer, dan diluar ke Supabase.
// Membandingkan keadaan aplikasi dengan keadaan terakhir yang tersimpan,
// lalu hanya menulis baris yang berubah. Hapus dilakukan sebagai hapus lunak (dihapus = true).

const SUPA = { uuid: {}, base: {}, aktif: {}, berjalan: false, antrean: false };
const TABEL_TULIS = ['pengirim', 'barang_masuk', 'transaksi_pengecer', 'diluar'];

const kunciSupa = (...a) => a.map(x => String(x ?? '').trim().toLowerCase()).join('|');

// Dipanggil sekali saat data dimuat dari Supabase.
function inisialisasiSupabase(app, db) {
  for (const t of TABEL_TULIS) {
    SUPA.uuid[t] = new Map(db[t].map(r => [String(r.id_lama), r.id]));
    SUPA.aktif[t] = new Set(db[t].map(r => r.id));
  }
  const sekarang = pemetaanSupabase(app);
  for (const t of TABEL_TULIS) {
    SUPA.base[t] = new Map(sekarang[t].map(r => [r.id, JSON.stringify(r)]));
  }
}

function uuidSupa(t, idApp) {
  const k = String(idApp);
  if (!SUPA.uuid[t].has(k)) SUPA.uuid[t].set(k, crypto.randomUUID());
  return SUPA.uuid[t].get(k);
}

// Ubah data aplikasi menjadi baris Supabase (hanya field dasar, bukan hasil hitungan).
function pemetaanSupabase(app) {
  const rows = { pengirim: [], barang_masuk: [], transaksi_pengecer: [], diluar: [] };

  const pengirimByKey = new Map();
  for (const p of app.pengirim) {
    const id = uuidSupa('pengirim', p.id);
    pengirimByKey.set(kunciSupa(p.hari, p.nama), id);
    rows.pengirim.push({
      id, id_lama: String(p.id), hari: p.hari, nama: String(p.nama).trim(),
      jenis: p.jenis === 'Centengan' ? 'Centengan' : 'Pengirim',
      ongkos: Number(p.ongkos) || 0, dihapus: false
    });
  }

  const barangByKey = new Map();
  for (const b of app.barang) {
    const pid = pengirimByKey.get(kunciSupa(b.hari, b.pengirim));
    if (!pid) continue;
    const id = uuidSupa('barang_masuk', b.id);
    const k = kunciSupa(b.hari, b.pengirim, b.nama);
    if (!barangByKey.has(k)) barangByKey.set(k, b.id);
    rows.barang_masuk.push({
      id, id_lama: String(b.id), pengirim_id: pid, hari: b.hari, nama: b.nama,
      dus: Number(b.dus) || 0, qty: Number(b.qty) || 0, modal: Number(b.modal) || 0, dihapus: false
    });
  }

  for (const t of app.trx) {
    const barangAppId = barangByKey.get(kunciSupa(t.hari, t.pengirim, t.barang));
    if (barangAppId === undefined) continue;
    rows.transaksi_pengecer.push({
      id: uuidSupa('transaksi_pengecer', t.id), id_lama: String(t.id),
      barang_masuk_id: uuidSupa('barang_masuk', barangAppId),
      hari: t.hari, jenis: t.jenis || 'Lain', pengecer: t.pengecer || '',
      qty: Number(t.qty) || 0, harga: Number(t.harga) || 0, total: Number(t.total) || 0, dihapus: false
    });
  }

  for (const x of app.diluar) {
    rows.diluar.push({
      id: uuidSupa('diluar', x.id), id_lama: String(x.id), hari: x.hari, nama: String(x.nama || '').trim(),
      mode: x.mode === 'nominal' ? 'nominal' : 'rincian', nominal: Number(x.nominal) || 0,
      items: x.items || [], dihapus: false
    });
  }
  return rows;
}

async function simpanKeSupabase(app) {
  if (SUPA.berjalan) { SUPA.antrean = true; return; }
  SUPA.berjalan = true;
  try {
    const rows = pemetaanSupabase(app);
    for (const t of TABEL_TULIS) {
      const base = SUPA.base[t];
      const ubah = rows[t].filter(r => base.get(r.id) !== JSON.stringify(r));
      for (let i = 0; i < ubah.length; i += 200) {
        const { error } = await sbClient.from(t).upsert(ubah.slice(i, i + 200), { onConflict: 'id' });
        if (error) throw new Error(t + ': ' + JSON.stringify(error));
      }
      const sekarang = new Set(rows[t].map(r => r.id));
      const dihapus = [...SUPA.aktif[t]].filter(id => !sekarang.has(id));
      for (const id of dihapus) {
        const { error } = await sbClient.from(t).update({ dihapus: true }).eq('id', id);
        if (error) throw new Error(t + ' hapus: ' + JSON.stringify(error));
      }
      SUPA.base[t] = new Map(rows[t].map(r => [r.id, JSON.stringify(r)]));
      SUPA.aktif[t] = sekarang;
    }
    app.cloudStatus = '✓ Tersimpan ke Supabase · ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    app.cloudStatus = 'GAGAL simpan ke Supabase: ' + e.message;
  } finally {
    SUPA.berjalan = false;
    if (SUPA.antrean) { SUPA.antrean = false; simpanKeSupabase(app); }
  }
}
