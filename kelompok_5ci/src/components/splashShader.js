/* Bentuk, kilap, dan gerak cairan madu (dipakai versi HP dan web) */
export default `
uniform float2 res;
uniform float t;
uniform float n;
uniform float4 kotak[14];
uniform float3 latar;
uniform float3 kartu;
uniform float3 terang;
uniform float3 pekat;

float halus(float a, float b, float x) { return smoothstep(a, b, x); }

float gabung(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float kotakBulat(float2 p, float2 c, float2 b, float r) {
  float2 q = abs(p - c) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// garis tebal yang menipis: leher tetesan
float tetes(float2 p, float2 a, float2 b, float ra, float rb) {
  float2 pa = p - a;
  float2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 0.001), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

float acak(float2 p) { return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453); }

float noise(float2 p) {
  float2 i = floor(p);
  float2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(acak(i), acak(i + float2(1.0, 0.0)), f.x),
             mix(acak(i + float2(0.0, 1.0)), acak(i + float2(1.0, 1.0)), f.x), f.y);
}

// beberapa lapis noise yang diputar, supaya tidak terlihat kotak-kotak
float kabut(float2 p) {
  float2x2 putar = float2x2(0.8, 0.6, -0.6, 0.8);
  float v = 0.55 * noise(p);
  p = putar * p * 2.03;
  v += 0.3 * noise(p);
  p = putar * p * 2.01;
  return v + 0.15 * noise(p);
}

float medan(float2 p) {
  float d = 10000.0;

  for (int i = 0; i < 14; i++) {
    if (float(i) >= n) break;
    float4 r = kotak[i];
    float fi = float(i);
    float w = t - fi * 28.0;

    float leleh = halus(0.0, 380.0, w);
    float jatuh = clamp((w - 260.0) / 640.0, 0.0, 1.0);
    float depan = jatuh * jatuh;               // bagian bawah duluan (gravitasi)
    float ekor = jatuh * jatuh * jatuh;        // bagian atas tertinggal, jadi melar
    float dasar = res.y + 90.0;

    float atas = mix(r.y + r.w * 0.28 * leleh, dasar, ekor);
    float bawah = mix(r.y + r.w + 12.0 * leleh, dasar + 60.0, depan);
    float lebar = r.z * mix(1.0, 0.42, halus(0.0, 1.0, jatuh));
    float cx = r.x + r.z * 0.5;

    float2 q = p;
    q.x += sin(p.y * 0.038 + t * 0.005 + fi * 1.7) * 6.0 * leleh;

    float2 setengah = float2(lebar * 0.5, max((bawah - atas) * 0.5, 4.0));
    float bulat = mix(14.0, min(setengah.x, setengah.y), leleh * leleh);
    float b = kotakBulat(q, float2(cx, (atas + bawah) * 0.5), setengah, bulat);

    // tiga tetesan menjulur dari bawah tiap grid
    for (int j = 0; j < 3; j++) {
      float fj = float(j);
      float benih = acak(float2(fi + 3.0, fj + 7.0));
      float x = cx + (fj - 1.0) * lebar * 0.3 + (benih - 0.5) * lebar * 0.14;
      float panjang = (28.0 + 90.0 * benih) * halus(40.0 + 120.0 * benih, 620.0, w);
      float2 pangkal = float2(x, bawah - 8.0);
      float2 ujung = float2(x, bawah - 8.0 + panjang);
      float leher = tetes(q, pangkal, ujung, 8.0 * leleh, 3.0 * leleh);
      float butir = length(q - ujung) - (5.0 + 6.0 * benih) * leleh;
      b = min(b, gabung(leher, butir, 9.0));
    }

    // butiran yang tertinggal di atas
    float2 sisa = float2(cx + (acak(float2(fi, 2.0)) - 0.5) * lebar * 0.7,
                         mix(r.y + r.w * 0.5, dasar, clamp((w - 420.0) / 600.0, 0.0, 1.0)));
    b = gabung(b, length(q - sisa) - 9.0 * halus(300.0, 460.0, w), 22.0);

    d = gabung(d, b, 26.0);
  }

  // genangan: terkumpul di bawah, lalu naik memenuhi layar
  float naik = halus(780.0, 1190.0, t);
  float tinggi = mix(res.y + 70.0, res.y * 0.85, halus(380.0, 850.0, t));
  tinggi = mix(tinggi, -110.0, naik);
  float riak = (1.0 - naik * 0.5);
  tinggi += (sin(p.x * 0.021 + t * 0.006) * 15.0 + sin(p.x * 0.052 - t * 0.009) * 7.0) * riak;
  tinggi += noise(float2(p.x * 0.022, t * 0.002)) * 46.0 * naik * (1.0 - naik) * 2.0;
  return gabung(d, tinggi - p.y, 46.0);
}

half4 main(float2 p) {
  float kering = halus(1220.0, 1730.0, t);
  float pudar = 1.0 - halus(1750.0, 2100.0, t);
  float d = medan(p);
  float muncul = halus(0.0, 110.0, t);

  if (d > 1.0) {
    // bayangan lembut di sekitar cairan
    float b = medan(p - float2(3.0, 9.0));
    float a = (1.0 - halus(-6.0, 16.0, b)) * 0.2 * muncul * (1.0 - kering) * pudar;
    return half4(half3(pekat * 0.35 * a), a);
  }

  float2 g = float2(medan(p + float2(1.5, 0.0)) - d, medan(p + float2(0.0, 1.5)) - d);
  g /= max(length(g), 0.001);

  // permukaan menggembung di tepi, bergelombang di tengah
  float miring = 1.0 - clamp(-d / 24.0, 0.0, 1.0);
  miring *= miring * 0.4 + 0.55;
  // lipatan kental di permukaan: gelombang halus yang saling membengkokkan
  float2 q = p * 0.011;
  q += 0.9 * float2(sin(q.y * 1.3 + t * 0.0021), sin(q.x * 1.1 - t * 0.0017));
  q += 0.5 * float2(sin(q.y * 2.1 - t * 0.0026), sin(q.x * 1.9 + t * 0.0023));
  float2 ombak = float2(cos(q.x * 1.7 + q.y * 0.6), cos(q.y * 1.5 - q.x * 0.4));
  float2 nxy = g * miring + ombak * 0.23 * (1.0 - miring * 0.6) * (1.0 - kering);
  nxy *= min(1.0, 0.98 / max(length(nxy), 0.001));
  float3 nor = float3(nxy, sqrt(1.0 - dot(nxy, nxy)));

  float3 cahaya = normalize(float3(-0.45, -0.65, 0.62));
  float3 setengahArah = normalize(cahaya + float3(0.0, 0.0, 1.0));
  float sebar = clamp(dot(nor, cahaya), 0.0, 1.0);
  float kilap = pow(clamp(dot(nor, setengahArah), 0.0, 1.0), 70.0);
  float kilapLebar = pow(clamp(dot(nor, setengahArah), 0.0, 1.0), 12.0);
  float tebal = clamp(-d / 60.0, 0.0, 1.0);

  float3 warna = mix(terang, mix(terang, pekat, 0.55), tebal * (0.45 + 0.3 * sin(q.x + q.y)));
  warna *= 0.72 + 0.42 * sebar;
  warna = mix(warna, pekat * 0.8, miring * miring * 0.55);          // tepi lebih pekat
  warna += float3(1.0, 0.82, 0.35) * pow(clamp(dot(g, float2(0.45, 0.89)), 0.0, 1.0), 2.0) * miring * 0.35; // cahaya tembus
  warna += float3(1.0, 0.97, 0.88) * (kilap * 0.95 + kilapLebar * 0.16) * (1.0 - kering);

  // awalnya sewarna kartu, lalu berubah jadi cairan
  warna = mix(kartu, warna, halus(40.0, 330.0, t));

  // mengering tidak rata, sampai persis sama dengan background
  float bercak = clamp((kabut(p * 0.009) - 0.5) * 1.5 + 0.5, 0.0, 1.0);
  float k = halus(bercak - 0.3, bercak + 0.3, kering * 1.7 - 0.35);
  warna = mix(warna, latar, k);

  float a = (1.0 - halus(-0.9, 0.9, d)) * muncul * pudar;
  return half4(half3(clamp(warna, 0.0, 1.0) * a), a);
}
`;
