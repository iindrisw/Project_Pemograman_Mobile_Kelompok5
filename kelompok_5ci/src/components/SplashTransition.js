import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
// Metro otomatis memilih SplashCanvas.web.js di browser, SplashCanvas.js di HP
import { Cairan, siapkanEfek } from './SplashCanvas';

/* ------------------------------ Yang boleh diubah ------------------------------ */
const RASA = 'madu';  // 'madu' | 'krim'
const SPEED = 1;      // 0.8 = lebih cepat, 1.2 = lebih lambat (lebih kental)

const WARNA = {
  madu: { terang: [1.0, 0.72, 0.16], pekat: [0.80, 0.40, 0.02] },
  krim: { terang: [1.0, 0.92, 0.74], pekat: [0.91, 0.72, 0.46] },
};

const PINDAH = 1200;  // layar sudah tertutup penuh
const SINGKAP = 1750; // sudah kering, halaman baru muncul
const TOTAL = 2100;
const MAKS = 14;      // jumlah grid maksimal yang meleleh (harus sama dengan di shader)


/* ------------------------- Daftar grid di seluruh layar ------------------------ */
const daftarGrid = new Set();
export function daftarkanGrid(grid) {
  daftarGrid.add(grid);
  return () => daftarGrid.delete(grid);
}

const ukur = (node) => new Promise((selesai) => {
  if (!node?.measureInWindow) { selesai(null); return; }
  const batas = setTimeout(() => selesai(null), 80);
  node.measureInWindow((x, y, w, h) => { clearTimeout(batas); selesai({ x, y, w, h }); });
});

const rgb = (hex) => {
  let h = String(hex || '#ffffff').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const angka = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  return angka.some(Number.isNaN) ? [1, 1, 1] : angka;
};

let buka = null;
let tersingkapPada = 0;

/* Dipanggil layar sebagai pengganti navigation.navigate langsung */
// Mengembalikan false kalau efek sedang berjalan (permintaan ini diabaikan)
export function splashTo(judul, pindah) {
  if (buka && siapkanEfek()) return buka(pindah);
  pindah(); // <SplashHost /> belum dipasang / efek tidak tersedia
  return true;
}

/* Dipakai FadeInView supaya isi halaman baru muncul setelah cairannya kering */
export const sisaSplash = () => Math.max(0, tersingkapPada - Date.now());

export default function SplashHost() {
  const { width, height } = useWindowDimensions();
  const [data, setData] = useState(null);
  const [tinggi, setTinggi] = useState(height);
  const sibuk = useRef(false);
  const wadah = useRef(null);

  useEffect(() => {
    const jalankan = async (pindah) => {
      tersingkapPada = Date.now() + SINGKAP * SPEED;

      const aktif = [...daftarGrid].filter((g) => g.aktif());
      const asal = (await ukur(wadah.current)) || { x: 0, y: 0, w: width, h: height };
      const terukur = await Promise.all(aktif.map(async (g) => ({ g, r: await ukur(g.node()) })));

      // hanya grid yang terlihat; yang berada di dalam grid lain tidak dihitung dua kali
      const terlihat = terukur.filter(({ r }) => r && r.w > 70 && r.h > 30 && r.h < 430
        && r.x - asal.x < width - 20 && r.x - asal.x + r.w > 20
        && r.y - asal.y < asal.h - 10 && r.y - asal.y + r.h > 0);
      const didalam = (a, b) => a.x >= b.x - 2 && a.y >= b.y - 2
        && a.x + a.w <= b.x + b.w + 2 && a.y + a.h <= b.y + b.h + 2;
      const luar = terlihat
        .filter((a) => !terlihat.some((b) => b !== a && didalam(a.r, b.r)))
        .sort((a, b) => b.r.y - a.r.y) // yang paling bawah jatuh duluan
        .slice(0, MAKS);

      const kotak = [];
      for (let i = 0; i < MAKS; i += 1) {
        const r = luar[i]?.r;
        if (r) kotak.push(r.x - asal.x, r.y - asal.y, r.w, r.h);
        else kotak.push(0, 0, 0, 0);
      }
      const tema = aktif[0]?.tema() || { background: '#FBF6EF', card: '#FFFFFF' };

      setTinggi(asal.h);
      setData({
        grid: luar.map(({ g }) => g),
        uniforms: {
          res: [width, asal.h],
          n: luar.length,
          kotak,
          latar: rgb(tema.background),
          kartu: rgb(tema.card || tema.surface),
          terang: WARNA[RASA].terang,
          pekat: WARNA[RASA].pekat,
        },
        pindah,
        selesai: () => {
          sibuk.current = false;
          setData(null);
          aktif.filter((g) => g.aktif()).forEach((g) => g.muncul()); // jaga-jaga kalau tidak jadi pindah
        },
      });
    };
    buka = (pindah) => {
      if (sibuk.current) return false;
      sibuk.current = true;
      jalankan(pindah).catch((e) => {
        // gagal memulai efek: jangan sampai navigasi terkunci
        console.warn('[splash] gagal memulai:', e?.message || e);
        sibuk.current = false;
        tersingkapPada = 0;
        pindah();
      });
      return true;
    };
    return () => { buka = null; };
  }, [width, height]);

  // pengaman: kalau efek macet, lepaskan kunci supaya tombol tidak mati selamanya
  useEffect(() => {
    if (!data) return undefined;
    const jam = setTimeout(data.selesai, TOTAL * SPEED + 1500);
    return () => clearTimeout(jam);
  }, [data]);

  return (
    <View ref={wadah} collapsable={false} style={styles.host} pointerEvents={data ? 'auto' : 'none'}>
      {data ? <Cairan data={data} ukuran={{ width, height: tinggi }} total={TOTAL} speed={SPEED} pindahPada={PINDAH} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { ...StyleSheet.absoluteFillObject, zIndex: 999, elevation: 999 },
});
