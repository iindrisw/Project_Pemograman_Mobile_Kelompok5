import React, { useEffect, useRef } from 'react';
import SHADER from './splashShader';

/* Versi web (browser): shader yang sama, digambar dengan WebGL biasa. Tidak perlu install apa pun. */
const FRAGMEN = `precision highp float;
uniform float skala;
uniform float tinggiKanvas;
${SHADER
    .replace(/float2x2/g, 'mat2')
    .replace(/float([234])/g, 'vec$1')
    .replace(/half([34])/g, 'vec$1')
    .replace('vec4 main(vec2 p)', 'vec4 warnai(vec2 p)')}
void main() {
  gl_FragColor = warnai(vec2(gl_FragCoord.x, tinggiKanvas - gl_FragCoord.y) / skala);
}`;

export function siapkanEfek() {
  if (typeof document === 'undefined') return null;
  return document.createElement('canvas').getContext('webgl') ? true : null;
}

function buatProgram(gl) {
  const program = gl.createProgram();
  [
    [gl.VERTEX_SHADER, 'attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }'],
    [gl.FRAGMENT_SHADER, FRAGMEN],
  ].forEach(([jenis, kode]) => {
    const s = gl.createShader(jenis);
    gl.shaderSource(s, kode);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('[splash]', gl.getShaderInfoLog(s));
    gl.attachShader(program, s);
  });
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

export function Cairan({ data, ukuran, total, speed, pindahPada }) {
  const kanvas = useRef(null);
  const skala = Math.min(window.devicePixelRatio || 1, 1.5);

  useEffect(() => {
    const el = kanvas.current;
    const gl = el.getContext('webgl');
    const program = gl && buatProgram(gl);
    let frame = 0;

    if (program) {
      gl.viewport(0, 0, el.width, el.height);
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const a = gl.getAttribLocation(program, 'a');
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);

      const di = (nama) => gl.getUniformLocation(program, nama);
      const u = data.uniforms;
      gl.uniform1f(di('skala'), skala);
      gl.uniform1f(di('tinggiKanvas'), el.height);
      gl.uniform2fv(di('res'), u.res);
      gl.uniform1f(di('n'), u.n);
      gl.uniform4fv(di('kotak[0]'), u.kotak);
      ['latar', 'kartu', 'terang', 'pekat'].forEach((k) => gl.uniform3fv(di(k), u[k]));

      const waktu = di('t');
      let mulai = null;
      const gambar = (sekarang) => {
        if (mulai === null) mulai = sekarang;
        const t = Math.min((sekarang - mulai) / speed, total);
        gl.uniform1f(waktu, t);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        if (t < total) frame = requestAnimationFrame(gambar);
      };
      frame = requestAnimationFrame(gambar);
    }

    const jam = [
      setTimeout(() => data.grid.forEach((g) => g.sembunyi()), 90 * speed),
      setTimeout(data.pindah, pindahPada * speed),
      setTimeout(data.selesai, total * speed + 40),
    ];
    return () => {
      cancelAnimationFrame(frame);
      jam.forEach(clearTimeout);
    };
  }, [data, skala, total, speed, pindahPada]);

  return (
    <canvas
      ref={kanvas}
      width={Math.round(ukuran.width * skala)}
      height={Math.round(ukuran.height * skala)}
      style={{ width: ukuran.width, height: ukuran.height, display: 'block' }}
    />
  );
}
