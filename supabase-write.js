// Menulis perubahan ke Supabase: pengirim, barang, transaksi pengecer, diluar, pembayaran, dan rincian pembayaran.
// Membandingkan keadaan aplikasi dengan keadaan terakhir yang tersimpan, lalu hanya menulis yang berubah.
// Hapus dilakukan sebagai hapus lunak (dihapus = true), kecuali rincian pembayaran yang dihapus langsung.

const SUPA = { uuid: {}, base: {}, aktif: {}, rinc: new Map(), pec: new Map(), berjalan: false, antrean: false };
const TABEL_TULIS = ['pengirim', 'barang_masuk', 'transaksi_pengecer', 'diluar', 'pembayaran', 'setoran_pengirim', 'uang_makan_anak', 'uang_makan_bayar', 'uang_makan_absen', 'riwayat'];

const kunciSupa = (...a) => a.map(x => String(x ?? '').trim().toLowerCase()).join('|');
const isUuid = s => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(String(s || ''));

function normPec(list) {
  return list
    .map(r => ({ urutan: Number(r.urutan) || 0, qty: Number(r.qty) || 0, modal: Number(r.modal) || 0 }))
    .sort((a, b) => a.urutan - b.urutan);
}

function normRinc(list) {
  return list
    .map(r => ({ transaksi_id: String(r.transaksi_id), jenis_transaksi: r.jenis_transaksi, jumlah: Number(r.jumlah) || 0 }))
    .sort((a, b) => (a.transaksi_id + a.jenis_transaksi).localeCompare(b.transaksi_id + b.jenis_transaksi));
}

// Dipanggil sekali saat data dimuat dari Supabase.
function inisialisasiSupabase(app, db) {
  SUPA.uuid.grup = new Map();
  for (const t of TABEL_TULIS) {
    SUPA.uuid[t] = new Map(db[t].map(r => [String(r.id_lama), r.id]));
    SUPA.aktif[t] = new Set(db[t].map(r => r.id));
  }
  const sekarang = pemetaanSupabase(app);
  for (const t of TABEL_TULIS) {
    SUPA.base[t] = new Map(sekarang[t].map(r => [r.id, JSON.stringify(r)]));
  }
  // Transaksi & pembayaran ditulis ulang sekali, supaya baris Lapak yang sempat ditandai terhapus dipulihkan.
  SUPA.base.transaksi_pengecer = new Map();
  SUPA.base.pembayaran = new Map();
  SUPA.rinc = new Map();
  for (const [pid, list] of sekarang.rincian) SUPA.rinc.set(pid, JSON.stringify(normRinc(list)));
  SUPA.pec = new Map();
  for (const [bu, list] of sekarang.pecahan) SUPA.pec.set(bu, JSON.stringify(normPec(list)));
  setTimeout(() => simpanKeSupabase(app), 2000);
}

function uuidSupa(t, idApp) {
  const k = String(idApp);
  if (!SUPA.uuid[t]) SUPA.uuid[t] = new Map();
  if (!SUPA.uuid[t].has(k)) SUPA.uuid[t].set(k, crypto.randomUUID());
  return SUPA.uuid[t].get(k);
}

// Ubah data aplikasi menjadi baris Supabase (hanya field dasar, bukan hasil hitungan).
function pemetaanSupabase(app) {
  const rows = { pengirim: [], barang_masuk: [], transaksi_pengecer: [], diluar: [], pembayaran: [], setoran_pengirim: [], rincian: new Map(), pecahan: new Map() };

  const pengirimByKey = new Map();
  const pengirimByNama = new Map();
  for (const p of app.pengirim) {
    const id = uuidSupa('pengirim', p.id);
    pengirimByKey.set(kunciSupa(p.hari, p.nama), id);
    pengirimByNama.set(kunciSupa(p.nama), id);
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

  rows.uang_makan_anak = app.anakBuah.map(a => ({
    id: uuidSupa('uang_makan_anak', a.id), id_lama: String(a.id), nama: String(a.nama || '').trim(), dihapus: false
  }));
  const anakIds = new Set(app.anakBuah.map(a => String(a.id)));
  rows.uang_makan_bayar = app.bayarMakan.filter(b => anakIds.has(String(b.anakId))).map(b => ({
    id: uuidSupa('uang_makan_bayar', b.id), id_lama: String(b.id), anak_id: uuidSupa('uang_makan_anak', b.anakId),
    tanggal: b.tanggal, jumlah: Number(b.jumlah) || 0, dihapus: false
  }));
  rows.uang_makan_absen = app.absenMakan.filter(x => anakIds.has(String(x.anakId))).map(x => ({
    id: uuidSupa('uang_makan_absen', x.id), id_lama: String(x.id), anak_id: uuidSupa('uang_makan_anak', x.anakId),
    hari: x.hari, tidak_hadir: true, dihapus: false
  }));

  rows.riwayat = app.riwayat.map(r => {
    const ms = Number(r.id);
    return {
      id: uuidSupa('riwayat', r.id), id_lama: String(r.id),
      waktu: new Date(ms > 1e12 ? ms : Date.now()).toISOString(),
      nama: r.nama || '', teks: r.teks || '', dihapus: false
    };
  });

  for (const x of app.diluar) {
    rows.diluar.push({
      id: uuidSupa('diluar', x.id), id_lama: String(x.id), hari: x.hari, nama: String(x.nama || '').trim(),
      mode: x.mode === 'nominal' ? 'nominal' : 'rincian', nominal: Number(x.nominal) || 0,
      items: x.items || [], dihapus: false
    });
  }

  for (const s of app.pembayaranP) {
    const pid = pengirimByNama.get(kunciSupa(s.supplier));
    if (!pid) continue;
    const tt = (s.targetIds || []).filter(x => /^\d{4}-\d{2}-\d{2}$/.test(String(x)));
    const pj = app.pengirim.find(p => kunciSupa(p.nama) === kunciSupa(s.supplier));
    const metode = (pj && pj.jenis === 'Centengan') ? (s.metode === 'Tf' ? 'Tf' : 'Cash') : 'Tf';
    rows.setoran_pengirim.push({
      id: uuidSupa('setoran_pengirim', s.id), id_lama: String(s.id), pengirim_id: pid,
      hari: tt[0] || s.tgl, tanggal: s.tgl, jumlah: Number(s.jumlah) || 0,
      metode, niat: s.niat === 'Lunas' ? 'Lunas' : 'TU',
      potongan: !!s.potongan,
      tanggal_tagihan: tt.length ? tt : [s.tgl], dihapus: false
    });
  }

  const appPayIds = new Set(app.pembayaran.map(p => String(p.id)));
  const trxAppIds = new Set(app.trx.map(t => String(t.id)));
  const dilAppIds = new Set(app.diluar.map(x => String(x.id)));
  for (const p of app.pembayaran) {
    const id = uuidSupa('pembayaran', p.id);
    const grup = p.grupId == null ? null : (isUuid(p.grupId) ? String(p.grupId) : uuidSupa('grup', p.grupId));
    rows.pembayaran.push({
      id, id_lama: String(p.id), grup_id: grup, kind: p.kind === 'D' ? 'D' : 'P',
      nama: String(p.nama || '').trim(), tgl: p.tgl, jumlah: Number(p.jumlah) || 0,
      metode: p.metode === 'Tf' ? 'Tf' : 'Cash',
      niat: (p.niat || p.jenis) === 'Lunas' ? 'Lunas' : 'TU',
      potongan: !!p.potongan,
      target_ids: (p.targetIds || []).filter(tid => (p.kind === 'D' ? dilAppIds : trxAppIds).has(String(tid)))
        .map(tid => (p.kind === 'D' ? uuidSupa('diluar', tid) : uuidSupa('transaksi_pengecer', tid))).sort(),
      dihapus: false
    });
  }

  for (const t of app.trx) {
    if (!(t.jenis || '').startsWith('Lapak')) continue;
    const bayar = Number(t.bayar) || 0;
    if (bayar <= 0) continue;
    rows.pembayaran.push({
      id: uuidSupa('pembayaran', 'lapak-' + t.id), id_lama: 'lapak-' + t.id, grup_id: null, kind: 'L',
      nama: 'Lapak', tgl: t.tanggal || t.hari, jumlah: bayar, metode: /Tf/.test(t.status || '') ? 'Tf' : 'Cash',
      niat: bayar >= (Number(t.total) || 0) ? 'Lunas' : 'TU', potongan: false, target_ids: [], dihapus: false
    });
  }

  const barangAppIds = new Set(app.barang.map(b => String(b.id)));
  for (const [bidApp, v] of Object.entries(app.notaPecah || {})) {
    if (!barangAppIds.has(String(bidApp))) continue;
    const bu = uuidSupa('barang_masuk', bidApp);
    const list = (v.pieces || []).filter(pc => Number(pc.qty) > 0)
      .map((pc, i) => ({ urutan: i + 1, qty: Number(pc.qty) || 0, modal: Number(pc.modal) || 0 }));
    if (list.length) rows.pecahan.set(bu, list);
  }

  // Rincian: dari rincianBayar setiap transaksi dan diluar (hasil alokasi aplikasi)
  const tambahRinc = (payIdApp, transaksiUuid, jenis, jumlah) => {
    if (!appPayIds.has(String(payIdApp))) return;
    const pid = uuidSupa('pembayaran', payIdApp);
    if (!rows.rincian.has(pid)) rows.rincian.set(pid, []);
    rows.rincian.get(pid).push({ transaksi_id: transaksiUuid, jenis_transaksi: jenis, jumlah: Number(jumlah) || 0 });
  };
  for (const t of app.trx) {
    const tu = uuidSupa('transaksi_pengecer', t.id);
    if ((t.jenis || '').startsWith('Lapak')) {
      const bayar = Number(t.bayar) || 0;
      if (bayar <= 0) continue;
      const pid = uuidSupa('pembayaran', 'lapak-' + t.id);
      if (!rows.rincian.has(pid)) rows.rincian.set(pid, []);
      rows.rincian.get(pid).push({ transaksi_id: tu, jenis_transaksi: 'L', jumlah: bayar });
      continue;
    }
    for (const rb of t.rincianBayar || []) tambahRinc(rb.payId, tu, 'P', rb.jumlah);
  }
  for (const x of app.diluar) {
    const du = uuidSupa('diluar', x.id);
    for (const rb of x.rincianBayar || []) tambahRinc(rb.payId, du, 'D', rb.jumlah);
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

    // Rincian pembayaran: jika isi rincian satu pembayaran berubah, ganti seluruhnya.
    const semuaPid = new Set([...rows.rincian.keys(), ...SUPA.rinc.keys()]);
    for (const pid of semuaPid) {
      const baru = rows.rincian.get(pid) || [];
      const jsonBaru = JSON.stringify(normRinc(baru));
      if ((SUPA.rinc.get(pid) || '[]') === jsonBaru) continue;
      const { error: e1 } = await sbClient.from('pembayaran_rincian').delete().eq('pembayaran_id', pid);
      if (e1) throw new Error('rincian hapus: ' + JSON.stringify(e1));
      if (baru.length) {
        const { error: e2 } = await sbClient.from('pembayaran_rincian').insert(
          baru.map(r => ({ pembayaran_id: pid, transaksi_id: r.transaksi_id, jenis_transaksi: r.jenis_transaksi, jumlah: r.jumlah }))
        );
        if (e2) throw new Error('rincian tulis: ' + JSON.stringify(e2));
        SUPA.rinc.set(pid, jsonBaru);
      } else {
        SUPA.rinc.delete(pid);
      }
    }

    // Pecahan nota: jika pecahan satu barang berubah, daftarnya diganti seluruhnya.
    const semuaBid = new Set([...rows.pecahan.keys(), ...SUPA.pec.keys()]);
    for (const bid of semuaBid) {
      const baru = rows.pecahan.get(bid) || [];
      const jsonBaru = JSON.stringify(normPec(baru));
      if ((SUPA.pec.get(bid) || '[]') === jsonBaru) continue;
      const { error: e1 } = await sbClient.from('pecahan_nota').delete().eq('barang_masuk_id', bid);
      if (e1) throw new Error('pecahan hapus: ' + JSON.stringify(e1));
      if (baru.length) {
        const { error: e2 } = await sbClient.from('pecahan_nota').insert(
          baru.map(r => ({ barang_masuk_id: bid, urutan: r.urutan, qty: r.qty, modal: r.modal }))
        );
        if (e2) throw new Error('pecahan tulis: ' + JSON.stringify(e2));
        SUPA.pec.set(bid, jsonBaru);
      } else {
        SUPA.pec.delete(bid);
      }
    }

    app.cloudStatus = '✓ Tersimpan ke Supabase · ' + new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  } catch (e) {
    app.cloudStatus = 'GAGAL simpan ke Supabase: ' + e.message;
  } finally {
    SUPA.berjalan = false;
    if (SUPA.antrean) { SUPA.antrean = false; simpanKeSupabase(app); }
  }
}
