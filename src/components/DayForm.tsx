import { useEffect, useRef } from "react";

/** Points around the ring and around its band. */
const AROUND = 300;
const ACROSS = 34;
/** Keeps turning this long after the pointer stopped, ms. */
const SETTLE = 5000;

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

  useEffect(() => {
    const canvas = ref.current!;
    const area = canvas.closest<HTMLElement>(".banner") ?? canvas;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: true, powerPreference: "low-power" });
    if (!gl) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let dispose = () => {};

    const start = () => {
      const program = gl.createProgram()!;
      for (const [type, source] of [
        [gl.VERTEX_SHADER, VERTEX],
        [gl.FRAGMENT_SHADER, FRAGMENT],
      ] as const) {
        const s = gl.createShader(type)!;
        gl.shaderSource(s, source);
        gl.compileShader(s);
        gl.attachShader(program, s);
        gl.deleteShader(s);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
      gl.useProgram(program);
      const u = (n: string) => gl.getUniformLocation(program, n);
      const [uTilt, uTime, uMixed, uAspect, uSize] = ["tilt", "time", "mixed", "aspect", "size"].map(u);
      const css = getComputedStyle(canvas);
      for (const [uniform, token] of [
        ["lo", "--form-lo"],
        ["hi", "--form-hi"],
        ["peakLo", "--peak-lo"],
        ["peakHi", "--peak-hi"],
      ]) {
        const c = parseInt(css.getPropertyValue(token).trim().slice(1), 16);
        gl.uniform3f(u(uniform), (c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);
      }

      const points = new Float32Array(AROUND * ACROSS * 4);
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const at = gl.getAttribLocation(program, "p");
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, 4, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      let from: Float32Array = new Float32Array(AROUND);
      let to: Float32Array = from;
      let mixed = 1;
      let time = 0;
      let speed = 1;
      let last = 0;
      let until = 0;
      let frame = 0;
      let visible = true;
      const tilt = [0.5, 0.8];
      const goal = [0.5, 0.8];

      const draw = () => {
        gl.uniform2f(uTilt, tilt[0] + time * 0.12, tilt[1]);
        gl.uniform1f(uTime, time);
        gl.uniform1f(uMixed, mixed);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.POINTS, 0, AROUND * ACROSS);
      };
      const loop = (now: number) => {
        const dt = Math.min(0.05, (now - (last || now)) / 1000);
        last = now;
        // the movement fades out instead of stopping dead
        speed += ((now < until ? 1 : 0) - speed) * Math.min(1, dt * 1.6);
        time += dt * speed;
        mixed = Math.min(1, mixed + dt / 0.9);
        for (const i of [0, 1]) tilt[i] += (goal[i] - tilt[i]) * Math.min(1, dt * 4);
        draw();
        const moving = speed > 0.01 || mixed < 1;
        frame = moving && visible && !document.hidden ? requestAnimationFrame(loop) : 0;
      };
      const wake = () => {
        if (still.matches) {
          mixed = 1;
          draw();
          return;
        }
        until = performance.now() + SETTLE;
        if (!frame && visible && !document.hidden) {
          last = 0;
          frame = requestAnimationFrame(loop);
        }
      };
      const setHours = (h: number[]) => {
        const e = mixed * mixed * (3 - 2 * mixed);
        from = to.map((v, i) => from[i] + (v - from[i]) * e);
        to = around(h);
        mixed = 0;
        for (let i = 0, o = 0; i < AROUND; i++)
          for (let j = 0; j < ACROSS; j++, o += 4) {
            points[o] = (i / AROUND) * Math.PI * 2;
            // every second row is shifted: the points read as a woven mesh
            points[o + 1] = ((j + (i % 2) / 2) / ACROSS) * Math.PI * 2;
            points[o + 2] = to[i];
            points[o + 3] = from[i];
          }
        gl.bufferData(gl.ARRAY_BUFFER, points, gl.DYNAMIC_DRAW);
        wake();
      };
      const resize = () => {
        const ratio = Math.min(1.5, devicePixelRatio);
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;
        if (!w || !h) return;
        canvas.width = w * ratio;
        canvas.height = h * ratio;
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.uniform1f(uAspect, w / h);
        gl.uniform1f(uSize, ratio * Math.min(1.35, h / 240));
        draw();
      };
      const move = (e: PointerEvent) => {
        const r = area.getBoundingClientRect();
        goal[0] = 0.5 + ((e.clientX - r.left) / r.width - 0.5) * 1.1;
        goal[1] = 0.8 + ((e.clientY - r.top) / r.height - 0.5) * 0.9;
        wake();
      };
      setHours(latest.current);
      update.current = setHours;
      const ro = new ResizeObserver(resize);
      ro.observe(canvas);
      const io = new IntersectionObserver(([e]) => {
        visible = e.isIntersecting;
        if (visible && performance.now() < until) wake();
      });
      io.observe(canvas);
      area.addEventListener("pointermove", move, { passive: true });
      dispose = () => {
        cancelAnimationFrame(frame);
        ro.disconnect();
        io.disconnect();
        area.removeEventListener("pointermove", move);
        update.current = null;
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
      };
    };

    start();
    // The graphics driver may drop the context (sleep, driver update).
    const lost = (e: Event) => {
      e.preventDefault();
      dispose();
      dispose = () => {};
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", start);
    return () => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", start);
      dispose();
      // frees the context at once, unless the same canvas is mounted again
      setTimeout(() => !canvas.isConnected && gl.getExtension("WEBGL_lose_context")?.loseContext());
    };
  }, []);

  useEffect(() => update.current?.(latest.current), [shape]);

  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
