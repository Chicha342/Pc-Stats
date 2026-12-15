import { useEffect, useRef } from "react";
import { pointStage } from "../lib/pointStage";

/** Points around the ring and around its band. */
const AROUND = 300;
const ACROSS = 34;

const VERTEX = `
attribute vec4 p; // angle, position on the band, hours now, hours before
uniform vec2 tilt; uniform float time, mixed, aspect, size;
varying float shade; varying float gold;
void main(){
  float a = p.x, b = p.y;
  float k = mix(p.w, p.z, mixed);
  float twist = a * 1.5 + time * .25;
  float wave = .5 + .5 * sin(a * 3. + b * 2. + time * .6);
  float wide = .26 + .52 * k + .06 * wave, thin = .1 + .3 * k * wave;
  vec2 e = vec2(cos(b) * wide, sin(b) * thin);
  vec2 q = vec2(e.x * cos(twist) - e.y * sin(twist), e.x * sin(twist) + e.y * cos(twist));
  float r = 1. + q.x;
  vec3 v = vec3(r * cos(a), q.y, r * sin(a));
  float s1 = sin(tilt.x), c1 = cos(tilt.x), s2 = sin(tilt.y), c2 = cos(tilt.y);
  v = vec3(v.x * c1 + v.z * s1, v.y, v.z * c1 - v.x * s1);
  v = vec3(v.x, v.y * c2 - v.z * s2, v.y * s2 + v.z * c2);
  float depth = 3.6 - v.z;
  shade = smoothstep(-1.5, 1.4, v.z);
  gold = smoothstep(.72, 1., k);
  gl_Position = vec4(v.x * 2.75 / aspect, v.y * 2.75 + .14, 0., depth);
  gl_PointSize = size * (.9 + 2.1 * shade) * 3.4 / depth;
}`;

const FRAGMENT = `
precision mediump float;
uniform vec3 lo, hi, peakLo, peakHi;
varying float shade; varying float gold;
void main(){
  float d = length(gl_PointCoord - .5);
  float a = smoothstep(.5, .3, d) * mix(.1, 1., shade * shade);
  vec3 c = mix(mix(lo, hi, shade), mix(peakLo, peakHi, shade), gold);
  gl_FragColor = vec4(c * a, a);
}`;

/** 24 hours as a smooth closed line, 0..1 of the busiest hour. */
function around(hours: number[]): Float32Array {
  const max = Math.max(1, ...hours);
  const out = new Float32Array(AROUND);
  for (let i = 0; i < AROUND; i++) {
    const h = (i / AROUND) * 24;
    let sum = 0;
    let weight = 0;
    for (let k = -3; k <= 3; k++) {
      const c = Math.floor(h) + k;
      const g = Math.exp(-((h - c - 0.5) ** 2) / 0.9);
      sum += g * (hours[((c % 24) + 24) % 24] / max);
      weight += g;
    }
    out[i] = sum / weight;
  }
  return out;
}

/**
 * The day as a body: a twisted band of points, one turn is 24 hours, and it swells
 * where the hours were busy (the peak is brass). Turns after the pointer, then comes to
 * rest and costs nothing until the next movement. Reads its colours once: remount on a new accent.
 */
export function DayForm({ hours, className = "" }: { hours: number[]; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const update = useRef<((h: number[]) => void) | null>(null);
  const latest = useRef(hours);
  latest.current = hours;
  const shape = hours.join();

  useEffect(
    () =>
      pointStage(ref.current!, {
        vertex: VERTEX,
        fragment: FRAGMENT,
        rest: [0.5, 0.8],
        swing: [1.1, 0.9],
        pace: 1 / 0.9,
        scene: (gl, program, stage) => {
          const u = (n: string) => gl.getUniformLocation(program, n);
          const [uTilt, uTime, uMixed] = ["tilt", "time", "mixed"].map(u);
          const points = new Float32Array(AROUND * ACROSS * 4);
          const buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
          const at = gl.getAttribLocation(program, "p");
          gl.enableVertexAttribArray(at);
          gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);

          let from: Float32Array = new Float32Array(AROUND);
          let to: Float32Array = from;
          const setHours = (h: number[]) => {
            const m = stage.mixed();
            const e = m * m * (3 - 2 * m);
            from = to.map((v, i) => from[i] + (v - from[i]) * e);
            to = around(h);
            for (let i = 0, o = 0; i < AROUND; i++)
              for (let j = 0; j < ACROSS; j++, o += 4) {
                points[o] = (i / AROUND) * Math.PI * 2;
                // every second row is shifted: the points read as a woven mesh
                points[o + 1] = ((j + (i % 2) / 2) / ACROSS) * Math.PI * 2;
                points[o + 2] = to[i];
                points[o + 3] = from[i];
              }
            gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
            stage.restart();
          };
          update.current = setHours;
          // after the stage has got the scene
          queueMicrotask(() => update.current === setHours && setHours(latest.current));
          return {
            draw: ({ time, mixed, tilt }) => {
              gl.uniform2f(uTilt, tilt[0] + time * 0.12, tilt[1]);
              gl.uniform1f(uTime, time);
              gl.uniform1f(uMixed, mixed);
              gl.clear(gl.COLOR_BUFFER_BIT);
              gl.drawArrays(gl.POINTS, 0, AROUND * ACROSS);
            },
            dispose: () => {
              update.current = null;
              gl.deleteBuffer(buffer);
            },
          };
        },
      }),
    [],
  );

  useEffect(() => update.current?.(latest.current), [shape]);

  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
