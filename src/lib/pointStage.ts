/** Keeps moving this long after the pointer stopped, ms. */
const SETTLE = 5000;

export interface Frame {
  /** Seconds of movement so far; stands still at rest. */
  time: number;
  /** 0..1 since the last `restart`. */
  mixed: number;
  /** Turn of the view, follows the pointer. */
  tilt: [number, number];
}

export interface Scene {
  draw: (f: Frame) => void;
  /** Buffers of the scene; the program is freed by the stage. */
  dispose: () => void;
}

export interface Stage {
  /** Plays the change from the beginning. */
  restart: () => void;
  /** How far the running change has gone, 0..1. */
  mixed: () => number;
}

interface Options {
  vertex: string;
  fragment: string;
  /** Turn of the view while the pointer is in the middle, and how far it goes to the sides. */
  rest: [number, number];
  swing: [number, number];
  /** Share of the change done in a second. */
  pace: number;
  scene: (gl: WebGLRenderingContext, program: WebGLProgram, stage: Stage) => Scene;
}

/**
 * A live figure of points in a banner. It turns after the pointer, then comes to rest and costs nothing
 * until the next movement. Shaders get `aspect`, `size` and the colours lo, hi, peakLo, peakHi of the profile.
 */
export function pointStage(canvas: HTMLCanvasElement, o: Options): () => void {
  const area = canvas.closest<HTMLElement>(".banner, .switch-art") ?? canvas;
  const gl = canvas.getContext("webgl", { antialias: false, alpha: true, powerPreference: "low-power" });
  if (!gl) return () => {};
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  let dispose = () => {};

  const start = () => {
    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, o.vertex],
      [gl.FRAGMENT_SHADER, o.fragment],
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
    const [uAspect, uSize] = ["aspect", "size"].map(u);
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
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const f: Frame = { time: 0, mixed: 1, tilt: [...o.rest] };
    const goal = [...o.rest];
    let speed = 1;
    let last = 0;
    let until = 0;
    let frame = 0;
    let visible = true;

    const loop = (now: number) => {
      const passed = (now - (last || now)) / 1000;
      const dt = Math.min(0.05, passed);
      last = now;
      // the movement fades out instead of stopping dead
      speed += ((now < until ? 1 : 0) - speed) * Math.min(1, dt * 1.6);
      f.time += dt * speed;
      f.mixed = Math.min(1, f.mixed + Math.min(0.3, passed) * o.pace);
      for (const i of [0, 1]) f.tilt[i] += (goal[i] - f.tilt[i]) * Math.min(1, dt * 4);
      scene.draw(f);
      const moving = speed > 0.01 || f.mixed < 1;
      frame = moving && visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    };
    const wake = () => {
      if (still.matches) {
        f.mixed = 1;
        scene.draw(f);
        return;
      }
      until = performance.now() + SETTLE;
      if (!frame && visible && !document.hidden) {
        last = 0;
        frame = requestAnimationFrame(loop);
      }
    };
    const resize = () => {
      const ratio = Math.min(2, devicePixelRatio);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      canvas.width = w * ratio;
      canvas.height = h * ratio;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(uAspect, w / h);
      gl.uniform1f(uSize, ratio * Math.min(1.35, h / 240));
      scene.draw(f);
    };
    const move = (e: PointerEvent) => {
      const r = area.getBoundingClientRect();
      goal[0] = o.rest[0] + ((e.clientX - r.left) / r.width - 0.5) * o.swing[0];
      goal[1] = o.rest[1] + ((e.clientY - r.top) / r.height - 0.5) * o.swing[1];
      wake();
    };
    const scene = o.scene(gl, program, {
      restart: () => {
        f.mixed = 0;
        wake();
      },
      mixed: () => f.mixed,
    });
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible && (performance.now() < until || f.mixed < 1)) wake();
    });
    io.observe(canvas);
    area.addEventListener("pointermove", move, { passive: true });
    dispose = () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      area.removeEventListener("pointermove", move);
      scene.dispose();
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
}
