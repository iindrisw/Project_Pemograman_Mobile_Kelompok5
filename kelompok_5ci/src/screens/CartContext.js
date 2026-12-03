import React, { createContext, useContext, useState, useCallback, useMemo, useRef } from 'react';
import { catatKeranjang } from '../lib/rekomendasi';

const CartContext = createContext(null);

// Paham "Rp 25.000" (titik = pemisah ribuan) dan format lama "$6.50"
const parsePrice = (p) => {
  if (typeof p === 'number') return p;
  const s = String(p ?? '');
  if (/rp/i.test(s)) return Number(s.replace(/[^0-9]/g, '')) || 0;
  return parseFloat(s.replace('$', '')) || 0;
};

export function CartProvider({ children }) {
  // Diset kosong ([]) agar keranjang tidak ada isi default-nya
  const [cartItems, setCartItems] = useState([]);

  // Salinan terbaru keranjang yang selalu sinkron. Perubahan dihitung dari sini (bukan di dalam
  // fungsi updater setState), sehingga pencatatan log di bawah hanya terjadi SEKALI per aksi:
  // tidak terpengaruh render ulang atau pemanggilan ganda updater oleh React.
  const cartRef = useRef([]);
  const terapkan = useCallback((next) => {
    cartRef.current = next;
    setCartItems(next);
  }, []);

  // Tambah produk ke keranjang. jumlah > 1 dipakai halaman detail (satu ketukan = satu aktivitas).
  // Mengembalikan true kalau keranjang berubah. Log keranjang dicatat hanya setelah itu.
  const addToCart = useCallback((item, jumlah = 1) => {
    const n = Math.floor(Number(jumlah));
    if (!item || item.id == null || !(n > 0)) return false;

    const prev = cartRef.current;
    const idx = prev.findIndex((i) => i.id === item.id);
    const next = idx > -1
      ? prev.map((i, k) => (k === idx ? { ...i, quantity: i.quantity + n } : i))
      : [
          ...prev,
          {
            id: item.id,
            name: item.name,
            price: parsePrice(item.price),
            quantity: n,
            image: item.image,
          },
        ];
    terapkan(next);
    catatKeranjang(item.id); // riwayat keranjang untuk model rekomendasi
    return true;
  }, [terapkan]);

  // Tombol "+" di halaman keranjang: tambah 1 unit dan catat 1 aktivitas.
  const increaseQty = useCallback((id) => {
    const prev = cartRef.current;
    if (!prev.some((i) => i.id === id)) return false;
    terapkan(prev.map((i) => (i.id === id ? { ...i, quantity: i.quantity + 1 } : i)));
    catatKeranjang(id);
    return true;
  }, [terapkan]);

  // Tombol "-": mengurangi jumlah, TIDAK dicatat dan tidak menambah poin ketertarikan.
  const decreaseQty = useCallback((id) => {
    terapkan(
      cartRef.current
        .map((i) => (i.id === id ? { ...i, quantity: i.quantity - 1 } : i))
        .filter((i) => i.quantity > 0),
    );
  }, [terapkan]);

  const clearCart = useCallback(() => terapkan([]), [terapkan]);

  const subtotal = useMemo(
    () => cartItems.reduce((s, i) => s + i.price * i.quantity, 0),
    [cartItems]
  );
  const totalCount = useMemo(
    () => cartItems.reduce((s, i) => s + i.quantity, 0),
    [cartItems]
  );

  const value = {
    cartItems, addToCart, increaseQty, decreaseQty, clearCart, subtotal, totalCount,
  };

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
