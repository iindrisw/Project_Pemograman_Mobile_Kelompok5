import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, Stop } from 'react-native-svg';

/*
 * MeltEdge
 * Tepi cairan yang meleleh: badan bergelombang halus + tetesan organik
 * (melebar di pangkal, menyempit di batang, membulat di ujung) dengan kilap basah.
 * Dipakai di hero (krim) dan footer (warna latar halaman yang "meleleh" ke panel coklat).
 *
 * Perlu: npx expo install react-native-svg
 */

export const creamPalette = (isDark) =>
  isDark
    ? { base: '#F2DDB0', deep: '#DDB878', shadow: 'rgba(0,0,0,0.35)', gloss: 'rgba(255,255,255,0.6)' }
    : { base: '#FFEFC9', deep: '#F7D895', shadow: 'rgba(120,70,10,0.28)', gloss: 'rgba(255,255,255,0.85)' };

/* Kedalaman gelombang di titik 0..10: titik ganjil dalam (tempat tetesan menggantung) */
export const DEPTHS_DEFAULT = [8, 24, 9, 30, 10, 24, 8, 28, 10, 24, 8];

function wavePath(width, baseY, depths, { closed, dy = 0 }) {
  const n = depths.length - 1;
  const s = width / n;
  const y = (k) => baseY + depths[k] + dy;
  let d = closed ? `M0 0 L0 ${y(0)}` : `M0 ${y(0)}`;
  for (let k = 1; k <= n; k += 1) {
    const x0 = (k - 1) * s;
    const x1 = k * s;
    d += ` C ${x0 + s * 0.5} ${y(k - 1)} ${x1 - s * 0.5} ${y(k)} ${x1} ${y(k)}`;
  }
  if (closed) d += ` L ${width} 0 Z`;
  return d;
}

function dripPath({ tw, sw, r, L }) {
  const cx = tw / 2;
  const y1 = L * 0.4;
  const y2 = Math.max(y1 + 6, L - r * 2.4);
  const xl = cx - sw / 2;
  const xr = cx + sw / 2;
  return [
    'M0 0',
    `C ${tw * 0.2} 0 ${xl} ${y1 * 0.45} ${xl} ${y1}`,
    `L ${xl} ${y2}`,
    `C ${xl} ${y2 + r * 0.3} ${cx - r} ${y2 + r * 0.5} ${cx - r} ${L - r}`,
    `A ${r} ${r} 0 0 0 ${cx + r} ${L - r}`,
    `C ${cx + r} ${y2 + r * 0.5} ${xr} ${y2 + r * 0.3} ${xr} ${y2}`,
    `L ${xr} ${y1}`,
    `C ${xr} ${y1 * 0.45} ${tw * 0.8} 0 ${tw} 0`,
    'Z',
  ].join(' ');
}

function DripSvg({ d, id, palette }) {
  const { tw, sw, r, L } = d;
  const cx = tw / 2;
  const y1 = L * 0.4;
  const y2 = Math.max(y1 + 6, L - r * 2.4);
  const path = dripPath(d);
  return (
    <Svg width={tw + 6} height={L + 6}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={palette.base} />
          <Stop offset="0.45" stopColor={palette.base} />
          <Stop offset="1" stopColor={palette.deep} />
        </LinearGradient>
      </Defs>
      <G x={2.5} y={3}>
        <Path d={path} fill={palette.shadow} />
      </G>
      <Path d={path} fill={`url(#${id})`} />
      {/* kilap basah di batang dan di bulatan ujung */}
      <Path
        d={`M ${cx - sw * 0.2} ${y1 + 8} L ${cx - sw * 0.2} ${y2 - 2}`}
        stroke={palette.gloss}
        strokeWidth={Math.max(2, sw * 0.12)}
        strokeLinecap="round"
        fill="none"
      />
      <Ellipse cx={cx - r * 0.38} cy={L - r * 1.15} rx={r * 0.16} ry={r * 0.3} fill={palette.gloss} />
    </Svg>
  );
}

/* Tetes yang lepas dari ujung, jatuh pendek, lalu hilang. Diulang pelan-pelan. */
function Drop({ cx, top, size, gap, startAt, palette, active }) {
  const v = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return undefined;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(gap),
        Animated.timing(v, { toValue: 1, duration: 950, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    const t = setTimeout(() => loop.start(), startAt);
    return () => {
      clearTimeout(t);
      loop.stop();
    };
  }, [active, gap, startAt, v]);

  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: cx - size / 2,
        top,
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: palette.base,
        borderBottomWidth: 2,
        borderBottomColor: palette.shadow,
        opacity: v.interpolate({ inputRange: [0, 0.01, 0.7, 1], outputRange: [0, 1, 1, 0] }),
        transform: [
          { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, 36] }) },
          { scaleY: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.4] }) },
        ],
      }}
    />
  );
}

/*
 * width   : lebar area (biasanya lebar layar)
 * baseY   : garis dasar badan cairan. Di atasnya cairan solid penuh (hero: tinggi lapisan krim, footer: 0)
 * drips   : [{ k, tw, sw, r, L, delay, drop?, gap? }]  k = titik gelombang (0..10) tempat tetesan menggantung
 * palette : { base, deep, shadow, gloss }
 * play    : false = tetesan belum turun (dipakai footer, mulai saat hampir terlihat)
 * rim     : garis kilap tipis menyusuri tepi badan
 */
export default function MeltEdge({
  width,
  baseY = 0,
  drips,
  depths = DEPTHS_DEFAULT,
  palette,
  play = true,
  rim = true,
  idPrefix = 'melt',
}) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const grows = useRef(drips.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (mounted) setReduceMotion(on);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      grows.forEach((g) => g.setValue(1));
      return undefined;
    }
    if (!play) return undefined;
    const group = Animated.parallel(
      drips.map((d, i) =>
        Animated.timing(grows[i], {
          toValue: 1,
          duration: 1400,
          delay: d.delay + 200,
          easing: Easing.bezier(0.22, 0.9, 0.3, 1),
          useNativeDriver: true,
        }),
      ),
    );
    group.start();
    return () => group.stop();
  }, [play, reduceMotion, grows, drips]);

  const s = width / (depths.length - 1);
  const maxD = Math.max(...depths);
  const maxL = Math.max(...drips.map((d) => d.L));
  const bodyH = baseY + maxD + 8;
  const START = 0.12; // skala awal tetesan sebelum turun

  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: 0, left: 0, width, height: bodyH + maxL + 40 }}
    >
      {/* Badan cairan */}
      <Svg width={width} height={bodyH} style={{ position: 'absolute', top: 0, left: 0 }}>
        <G x={0} y={4}>
          <Path d={wavePath(width, baseY, depths, { closed: true })} fill={palette.shadow} />
        </G>
        <Path d={wavePath(width, baseY, depths, { closed: true })} fill={palette.base} />
        {rim && (
          <Path
            d={wavePath(width, baseY, depths, { closed: false, dy: -7 })}
            stroke={palette.gloss}
            strokeWidth={2}
            strokeOpacity={0.55}
            strokeLinecap="round"
            fill="none"
          />
        )}
      </Svg>

      {/* Tetesan */}
      {drips.map((d, i) => {
        const h = d.L + 6;
        const translateY = grows[i].interpolate({ inputRange: [0, 1], outputRange: [-h * ((1 - START) / 2), 0] });
        const scaleY = grows[i].interpolate({ inputRange: [0, 1], outputRange: [START, 1] });
        return (
          <Animated.View
            key={`d${d.k}`}
            style={{
              position: 'absolute',
              left: d.k * s - d.tw / 2,
              top: baseY + 2,
              width: d.tw + 6,
              height: h,
              transform: [{ translateY }, { scaleY }],
            }}
          >
            <DripSvg d={d} id={`${idPrefix}${d.k}`} palette={palette} />
          </Animated.View>
        );
      })}

      {/* Tetes jatuh */}
      {drips.map((d) =>
        d.drop ? (
          <Drop
            key={`p${d.k}`}
            cx={d.k * s}
            top={baseY + 2 + d.L - d.r - d.r * 0.55}
            size={Math.round(d.r * 1.1)}
            gap={d.gap}
            startAt={d.delay + 1800}
            palette={palette}
            active={play && !reduceMotion}
          />
        ) : null,
      )}
    </View>
  );
}
