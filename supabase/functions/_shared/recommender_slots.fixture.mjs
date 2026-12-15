// Snapshot katalog + pesanan Chikara Bake (12 Des 2026), id produk/user dipendekkan
// ke 4 karakter pertama. Hanya untuk uji lokal; bukan bukti evaluasi model.
const L = {
  meat: 'Daging', savory: 'Gurih', herbal: 'Aroma herbal', garlic: 'Bawang putih', crispy: 'Renyah',
  flaky: 'Berlapis', buttery: 'Aroma mentega', butter: 'Mentega', cheese: 'Keju', snack: 'Camilan',
  matcha: 'Matcha', cheesy: 'Aroma keju', sweet: 'Manis', creamy: 'Creamy', soft: 'Lembut',
  fruit: 'Buah', sour: 'Asam', rich: 'Kaya rasa', 'milk-based': 'Berbasis susu', milk: 'Susu',
  'palm-sugar': 'Gula aren', cold: 'Dingin', vegetables: 'Sayuran', salty: 'Asin', chocolate: 'Cokelat',
  coffee: 'Kopi', dessert: 'Dessert', smoky: 'Aroma asap', breakfast: 'Sarapan', fruity: 'Aroma buah',
  refreshing: 'Menyegarkan', earthy: 'Earthy', 'tea-based': 'Berbasis teh', light: 'Ringan',
  milky: 'Berasa susu', fluffy: 'Empuk', chocolatey: 'Aroma cokelat',
};
const tags = (spec) => (spec ? spec.split(',').map((s) => {
  const [tag_type, slug] = s.split(':');
  return { slug, tag_type, label_id: L[slug] };
}) : []);
const P = (id, nama, kategori, stok, deskripsi, spec) => ({ id, nama, kategori, stok, deskripsi, tags: tags(spec) });
const PUFF = 'Pastry berlapis yang renyah dan gurih dengan isian sosis sapi yang juicy. Perpaduan tekstur flaky dan rasa daging yang lezat cocok dinikmati kapan saja.';

export const produk = [
  P('073f', 'Beef Ragout Risoles', 'Pastries', 2, '', 'ingredient:meat,taste:savory'),
  P('0ebc', 'Garlic Herb Palmiers', 'Pastries', 7, PUFF, 'aroma:herbal,ingredient:garlic,taste:savory,texture:crispy,texture:flaky'),
  P('1276', 'Garlic Butter Bruschetta', 'Bread', 1, 'Roti panggang renyah dengan aroma garlic butter yang gurih, dipadukan dengan topping segar dan keju yang lezat. Cocok untuk camilan ringan maupun teman menikmati kopi.', 'aroma:buttery,ingredient:butter,ingredient:cheese,ingredient:garlic,occasion:snack,taste:savory,texture:crispy'),
  P('14ce', 'Mactha Green Tea', 'Bread', 10, '', 'ingredient:matcha'),
  P('1c9f', 'cream cheese Bun', 'Bread', 9, 'Roti lembut dengan perpaduan cream cheese yang gurih dan creamy. Rasanya lembut, sedikit manis, dan cocok untuk kamu yang menyukai camilan dengan cita rasa keju.', 'aroma:cheesy,ingredient:cheese,occasion:snack,taste:savory,taste:sweet,texture:creamy,texture:soft'),
  P('1dfb', 'Kue Nastar', 'Cakes', 1, 'Kue klasik dengan tekstur lembut dan buttery, dipadukan dengan isian selai nanas yang manis dan sedikit asam. Perpaduan rasa yang pas untuk teman santai atau sajian spesial di Hari Raya idulfitri.', 'aroma:buttery,ingredient:butter,ingredient:fruit,occasion:snack,taste:sour,taste:sweet,texture:soft'),
  P('3506', 'Creamy Palm Sugar', 'Drinks', 6, 'Minuman creamy dengan perpaduan susu yang lembut dan manisnya gula aren yang khas. Rasanya rich, smooth, dan cocok dinikmati dingin untuk menemani aktivitasmu.', 'character:rich,drink_base:milk-based,ingredient:milk,ingredient:palm-sugar,taste:sweet,temperature:cold,texture:creamy'),
  P('6dda', 'Spinach & Feta Danish', 'Pastries', 10, 'Pastry Danish yang renyah dengan isian bayam dan keju feta yang gurih. Perpaduan rasa creamy, asin, dan segar membuatnya cocok sebagai pilihan camilan yang lezat.', 'ingredient:cheese,ingredient:vegetables,occasion:snack,taste:salty,taste:savory,texture:creamy,texture:crispy'),
  P('87cb', 'Classic Tiramisu Box', 'Cakes', 2, 'Dessert lembut berlapis dengan perpaduan mascarpone creamy, aroma kopi yang khas, dan taburan cokelat di atasnya. Manis, creamy, dan cocok untuk pencinta dessert klasik.', 'ingredient:chocolate,ingredient:coffee,occasion:dessert,taste:sweet,texture:creamy,texture:soft'),
  P('8fef', 'Smoked Beef & Cheese Croissant', 'Pastries', 7, 'Croissant berlapis yang renyah di luar dan lembut di dalam, dipadukan dengan smoked beef dan keju. Perpaduan rasa gurih dan creamy yang cocok untuk sarapan atau camilan.', 'aroma:smoky,ingredient:cheese,ingredient:meat,occasion:breakfast,taste:savory,texture:crispy,texture:flaky'),
  P('a3f7', 'Hokaido Strawberry Shortcake', 'Cakes', 4, 'Sponge cake lembut dengan lapisan krim yang ringan dan stroberi segar. Rasanya manis, creamy, dan menyegarkan dalam setiap gigitan.', 'aroma:fruity,character:refreshing,ingredient:fruit,occasion:dessert,taste:sweet,texture:creamy,texture:soft'),
  P('a5f0', 'Matcha Latte', 'Drinks', 4, 'Perpaduan matcha yang lembut dan creamy dengan rasa khas teh hijau yang sedikit earthy. Pilihan yang pas untuk menikmati minuman manis dengan sensasi matcha yang menyegarkan.', 'character:earthy,character:refreshing,drink_base:tea-based,ingredient:matcha,taste:sweet,texture:creamy'),
  P('b892', 'Risol Mayo', 'Pastries', 7, 'Risol renyah dengan isian gurih dan creamy, dipadukan dengan mayo yang lezat. Cocok sebagai camilan ringan yang praktis dan mengenyangkan.', 'occasion:snack,taste:savory,texture:creamy,texture:crispy'),
  P('bd07', 'Classic Country Sourdough', 'Bread', 80, 'Roti sourdough fermentasi alami dengan kulit luar yang renyah dan bagian dalam yang lembut serta berongga, cocok untuk sarapan dengan mentega atau selai.', ''),
  P('e176', 'Mactha Green Tea', 'Bread', 6, 'Camilan lembut dengan rasa matcha yang khas, memberikan perpaduan rasa manis dan sedikit earthy. Cocok untuk kamu yang menyukai cita rasa teh hijau yang unik dan menyegarkan.', 'character:earthy,character:refreshing,ingredient:matcha,occasion:snack,taste:sweet,texture:soft'),
  P('e75c', 'Beef Sausage Puff', 'Pastries', 6, PUFF, 'ingredient:meat,occasion:snack,taste:savory,texture:crispy,texture:flaky'),
  P('e950', 'Japanese Milk Bun', 'Bread', 9, 'Roti lembut bergaya Jepang dengan tekstur empuk dan rasa creamy yang ringan. Cocok dinikmati kapan saja sebagai camilan maupun pendamping minuman favorit.', 'character:light,character:milky,ingredient:milk,occasion:snack,texture:creamy,texture:fluffy,texture:soft'),
  P('e97b', 'Nutella Stuffed Bun', 'Bread', 10, 'Roti bun yang lembut dengan isian Nutella cokelat yang lumer di bagian dalam. Perpaduan roti yang empuk dan cokelat manis membuatnya cocok sebagai camilan atau teman ngopi.', 'aroma:chocolatey,ingredient:chocolate,occasion:snack,taste:sweet,texture:fluffy,texture:soft'),
];

export const USER = { A: 'u-01e4', B: 'u-2a0e', C: 'u-71c3', D: 'u-5629', E: 'u-e16e', F: 'u-1105' };

// [user, nomor_pesanan, 'id id*qty ...']
const PESANAN = [
  ['A', 'S304L7', 'b892 1276'], ['A', 'D302N5', 'b892 1276'], ['A', '8D0312', 'b892*4'], ['A', '83D26C', 'b892'],
  ['A', 'F71727', '1c9f*15'], ['A', 'E08533', 'e176'], ['A', '470D13', 'e176'], ['A', 'EE5736', 'e176 1c9f'],
  ['A', 'B143D8', 'b892 1dfb*3 3506'], ['A', '4E6724', '1dfb 1276'], ['A', '155D90', 'e176'], ['A', '957934', '3506*2'],
  ['A', 'C47391', '1c9f'], ['A', 'A4F965', '1dfb b892'], ['A', '248015', '1dfb b892'],
  ['A', '9CCC48', '0ebc e75c 073f 1276 8fef'], ['A', '1A662C', '073f 1276 e75c 0ebc 8fef a5f0'],
  ['A', 'CD9E2C', '1dfb a3f7 87cb a5f0'], ['A', '8B61B1', '1dfb*2 87cb'], ['A', 'D66871', '1dfb*2'],
  ['A', '4468A6', '1276*2 073f 0ebc 8fef'], ['A', 'E3BF35', 'a5f0 87cb e75c'], ['A', '84E1AC', 'a5f0'], ['A', '6C66F5', '1dfb'],
  ['B', '541034', '1dfb b892 1276 073f'], ['B', '034BD8', 'b892*3'],
  ['C', '3097FE', '1c9f 1dfb 073f*2'], ['C', 'AA40D5', '1c9f*2'],
  ['D', '93BFAB', '073f 1276'], ['D', 'F3EBC2', '073f 1276 3506 a5f0'],
  ['E', 'CCC17B', '1dfb 1276 a5f0 e75c'],
  ['F', '003B74', 'b892 1c9f'],
];

export const penjualan = PESANAN.flatMap(([u, nomor, items], n) => items.split(' ').map((it) => {
  const [product_id, qty] = it.split('*');
  return { user_id: USER[u], product_id, jumlah: Number(qty || 1), created_at: `2026-11-${String(10 + (n % 18)).padStart(2, '0')}T00:00:00Z`, nomor_pesanan: `#DC-${nomor}` };
}));

// Hanya item yang dimasukkan ke keranjang tetapi tidak dibeli (user A), cukup untuk menguji perilaku itu.
export const keranjang = ['e950', 'e97b', '6dda'].map((product_id, n) => ({
  user_id: USER.A, product_id, aksi: 'tambah', created_at: `2026-12-0${n + 1}T00:00:00Z`,
}));

export const data = { produk, penjualan, keranjang };
