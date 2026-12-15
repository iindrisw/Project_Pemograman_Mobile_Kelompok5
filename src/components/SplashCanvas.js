import React, { useEffect } from 'react';
import { Canvas, Fill, Shader, Skia } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import SHADER from './splashShader';

/* Versi HP (Android / iOS): digambar dengan Skia */
let efek;

// Disiapkan saat pertama dipakai. Kalau gagal, app tetap jalan tanpa efek.
export function siapkanEfek() {
  if (efek !== undefined) return efek;
  try {
    efek = Skia.RuntimeEffect.Make(SHADER);
    if (!efek) console.warn('[splash] shader gagal dikompilasi');
  } catch (e) {
    efek = null;
    console.warn('[splash] Skia tidak tersedia:', e?.message || e);
  }
  return efek;
}

export function Cairan({ data, ukuran, total, speed, pindahPada }) {
  const t = useSharedValue(0);
  const uniforms = useDerivedValue(() => ({ ...data.uniforms, t: t.value }), [data]);

  useEffect(() => {
    t.value = 0;
    t.value = withTiming(total, { duration: total * speed, easing: Easing.linear });
    const jam = [
      setTimeout(() => data.grid.forEach((g) => g.sembunyi()), 90 * speed),
      setTimeout(data.pindah, pindahPada * speed),
      setTimeout(data.selesai, total * speed + 40),
    ];
    return () => jam.forEach(clearTimeout);
  }, [data, t, total, speed, pindahPada]);

  return (
    <Canvas style={ukuran}>
      <Fill>
        <Shader source={efek} uniforms={uniforms} />
      </Fill>
    </Canvas>
  );
}
