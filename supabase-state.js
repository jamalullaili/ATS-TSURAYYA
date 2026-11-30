// Mengubah data dari Supabase menjadi bentuk yang dipakai aplikasi (sama seperti file JSON).
// Hanya fungsi murni: tidak membaca dan tidak menulis ke database.

function bentukState(d) {
  const num = v => Number(v) || 0;
  const oldId = r => Number(r.id_lama);
  const pById = new Map(d.pengirim.map(r => [r.id, r]));
  const bById = new Map(d.barang_masuk.map(r => [r.id, r]));
  const tById = new Map(d.transaksi_pengecer.map(r => [r.id, r]));
  const dById = new Map(d.diluar.map(r => [r.id, r]));
  const pembById = new Map(d.pembayaran.map(r => [r.id, r]));
  const anakById = new Map(d.uang_makan_anak.map(r => [r.id, r]));

  // Rincian pembayaran: L = jumlah bayar Lapak, P/D = daftar transaksi yang dilunasi
  const lapakBayar = new Map();
  const targetPerBayar = new Map();
  for (const r of d.pembayaran_rincian) {
    if (!pembById.has(r.pembayaran_id)) continue;
    if (r.jenis_transaksi === 'L') { lapakBayar.set(r.transaksi_id, num(r.jumlah)); continue; }
    const ref = r.jenis_transaksi === 'D' ? dById.get(r.transaksi_id) : tById.get(r.transaksi_id);
    if (!ref) continue;
    if (!targetPerBayar.has(r.pembayaran_id)) targetPerBayar.set(r.pembayaran_id, []);
    targetPerBayar.get(r.pembayaran_id).push(Number(ref.id_lama));
  }

  const semuaHari = [...d.transaksi_pengecer, ...d.barang_masuk, ...d.pengirim, ...d.diluar].map(r => r.hari);
  const tglBayarMakan = d.uang_makan_bayar.map(r => r.tanggal);
  const tglAbsen = d.uang_makan_absen.map(r => r.hari);
  const awalMakan = [...tglBayarMakan, ...tglAbsen].sort()[0] || '';

  return {
    days: [...new Set(semuaHari)].sort(),
    currentDay: new Date().toLocaleDateString('sv-SE'),

    pengirim: d.pengirim.map(r => ({ id: oldId(r), hari: r.hari, nama: r.nama, jenis: r.jenis, ongkos: num(r.ongkos) })),

    barang: d.barang_masuk.map(r => {
      const p = pById.get(r.pengirim_id);
      return { id: oldId(r), hari: r.hari, pengirim: p ? p.nama : '', nama: r.nama, dus: num(r.dus), qty: num(r.qty), modal: num(r.modal) };
    }),

    trx: d.transaksi_pengecer.map(r => {
      const b = bById.get(r.barang_masuk_id);
      const p = b ? pById.get(b.pengirim_id) : null;
      const lapak = (r.jenis || '').startsWith('Lapak');
      return {
        id: oldId(r), hari: r.hari, pengirim: p ? p.nama : '', barang: b ? b.nama : '',
        jenis: r.jenis, pengecer: r.pengecer, qty: num(r.qty), harga: num(r.harga), total: num(r.total),
        bayar: lapak ? (lapakBayar.has(r.id) ? lapakBayar.get(r.id) : num(r.total)) : '',
        status: '', tanggal: ''
      };
    }),

    diluar: d.diluar.map(r => ({ id: oldId(r), hari: r.hari, nama: r.nama, mode: r.mode, nominal: num(r.nominal), items: r.items || [] })),

    pembayaran: d.pembayaran.filter(r => r.kind !== 'L').map(r => {
      const niat = r.niat === 'Lunas' ? 'Lunas' : 'TU';
      return {
        id: oldId(r), kind: r.kind, nama: r.nama, tgl: r.tgl, jumlah: num(r.jumlah),
        metode: r.metode, jenis: niat, niat, potongan: !!r.potongan,
        targetIds: niat === 'Lunas' ? (r.target_ids || []).map(u => {
          const x = (r.kind === 'D' ? dById : tById).get(u);
          return x ? Number(x.id_lama) : null;
        }).filter(x => x !== null) : [],
        selectedScope: niat === 'Lunas', scopeAll: niat !== 'Lunas', grupId: r.grup_id || null
      };
    }),

    setoran: [],

    pembayaranP: d.setoran_pengirim.map(r => {
      const p = pById.get(r.pengirim_id);
      return {
        id: Number(r.id_lama), supplier: p ? p.nama : '', tgl: r.tanggal, jumlah: num(r.jumlah),
        metode: r.metode, ket: r.metode === 'Tf' ? 'TF' : 'Cash', niat: r.niat, potongan: !!r.potongan, targetIds: (r.tanggal_tagihan && r.tanggal_tagihan.length) ? r.tanggal_tagihan : [r.hari]
      };
    }),

    notaPecah: (() => {
      const out = {};
      for (const r of [...d.pecahan_nota].sort((a, b) => a.urutan - b.urutan)) {
        const b = bById.get(r.barang_masuk_id);
        if (!b) continue;
        const k = String(b.id_lama);
        if (!out[k]) out[k] = { pieces: [] };
        out[k].pieces.push({ id: r.urutan, qty: num(r.qty), modal: num(r.modal) });
      }
      return out;
    })(),

    riwayat: d.riwayat.map(r => ({
      id: oldId(r),
      waktu: new Date(r.waktu).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
      nama: r.nama, teks: r.teks
    })),

    anakBuah: d.uang_makan_anak.map(r => ({ id: r.id_lama, nama: r.nama })),
    bayarMakan: d.uang_makan_bayar.map(r => ({ id: Number(r.id_lama), anakId: (anakById.get(r.anak_id) || {}).id_lama, tanggal: r.tanggal, jumlah: num(r.jumlah) })),
    absenMakan: d.uang_makan_absen.filter(r => r.tidak_hadir).map(r => ({ id: Number(r.id_lama), hari: r.hari, anakId: (anakById.get(r.anak_id) || {}).id_lama })),
    makanMulai: awalMakan
  };
}
