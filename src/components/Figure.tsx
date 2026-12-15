import { useEffect, useRef } from "react";
import apps from "../assets/forms/apps.bin?url";
import calendar from "../assets/forms/calendar.bin?url";
import games from "../assets/forms/games.bin?url";
import goals from "../assets/forms/goals.bin?url";
import history from "../assets/forms/history.bin?url";
import music from "../assets/forms/music.bin?url";
import reports from "../assets/forms/reports.bin?url";
import sites from "../assets/forms/sites.bin?url";
import { pointStage } from "../lib/pointStage";
import { useUi } from "../store/ui";

const FILES = { apps, calendar, games, goals, history, music, reports, sites };
export type FigureName = keyof typeof FILES;

/** Where the figure of a banner stands; the relief under it is drawn for this place. */
export const FIGURE_PLACE = "absolute inset-y-0 right-0 h-full w-[62%]";

/** Turn in which each one is recognised at once; `spin` goes all the way round, the others sway. */
const POSE: Record<FigureName, { rest: [number, number]; scale: number; spin?: boolean }> = {
  apps: { rest: [0.28, 0.42], scale: 0.86 },
  calendar: { rest: [0.5, 0.28], scale: 0.94 },
  games: { rest: [-0.42, 0.5], scale: 1 },
  goals: { rest: [0.45, 0.2], scale: 0.92 },
  history: { rest: [0.42, 0.18], scale: 0.82 },
  music: { rest: [0.16, 0.14], scale: 0.98 },
  reports: { rest: [0.5, 0.3], scale: 0.84 },
  sites: { rest: [0, 0.32], scale: 0.95, spin: true },
};

const VERTEX = `
attribute vec4 p; attribute vec4 n; // place and material, direction the surface looks
uniform vec2 tilt; uniform float mixed, aspect, size, scale; uniform mediump float solid;
varying float light; varying float gold;
vec3 turn(vec3 v){
  float s1 = sin(tilt.x), c1 = cos(tilt.x), s2 = sin(tilt.y), c2 = cos(tilt.y);
  v = vec3(v.x * c1 + v.z * s1, v.y, v.z * c1 - v.x * s1);
  return vec3(v.x, v.y * c2 - v.z * s2, v.y * s2 + v.z * c2);
}
void main(){
  // the points gather on the surface, the lower ones first
  float e = clamp(mixed * 1.6 - (p.y * 4. + 1.) * .3, 0., 1.);
  e = 1. - (1. - e) * (1. - e) * (1. - e);
  vec3 k = normalize(n.xyz);
  vec3 v = turn((p.xyz * 4. + k * (1. - e) * .55) * scale), m = turn(k);
  float key = .5 + .5 * dot(m, normalize(vec3(.15, .7, .7)));
  float edge = pow(1. - abs(m.z), 3.);
  light = (.1 + .95 * key * key + .2 * edge) * e;
  gold = p.w * 4.;
  float depth = 4.2 - v.z;
  gl_Position = vec4(v.x * 3.5 / aspect, v.y * 3.5, (v.z * -.4 + solid * .03) * depth, depth);
  gl_PointSize = size * mix((1.25 + 1.15 * light) * 4.2 / depth, 7.5 * scale * e, solid);
}`;

const FRAGMENT = `
precision mediump float;
uniform vec3 lo, hi, peakLo, peakHi; uniform mediump float solid;
varying float light; varying float gold;
void main(){
  float d = length(gl_PointCoord - .5);
  if (d > .5) discard;
  if (solid > .5) { gl_FragColor = vec4(mix(lo, peakLo, gold) * (.12 + .25 * min(light, 1.)), 1.); return; }
  float a = smoothstep(.5, .28, d) * mix(.2, 1., min(light, 1.));
  vec3 c = mix(mix(lo, hi, min(light, 1.)), mix(peakLo, peakHi, min(light, 1.)), gold);
  gl_FragColor = vec4(c * a, a);
}`;

const loaded = new Map<string, Promise<ArrayBuffer>>();
const load = (url: string) => {
  let file = loaded.get(url);
  if (!file) {
    file = fetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${url}: ${r.status}`))));
    file.catch(() => loaded.delete(url));
    loaded.set(url, file);
  }
  return file;
};

/** What the section is about as a body of points, lit from above. Drawn by scripts/art/forms.py. */
export function Figure({ name, className = "" }: { name: FigureName; className?: string }) {
  // the colours are read once
  const accent = useUi((s) => s.accent);
  return <Points key={`${name}-${accent}`} name={name} className={className} />;
}

function Points({ name, className }: { name: FigureName; className: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const { rest, scale, spin } = POSE[name];
    return pointStage(ref.current!, {
      vertex: VERTEX,
      fragment: FRAGMENT,
      rest,
      swing: [0.9, 0.6],
      pace: 1 / 1.3,
      scene: (gl, program, stage) => {
        const u = (n: string) => gl.getUniformLocation(program, n);
        const [uTilt, uMixed, uSolid] = ["tilt", "mixed", "solid"].map(u);
        gl.uniform1f(u("scale"), scale);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const buffer = gl.createBuffer();
        let count = 0;
        let gone = false;
        load(FILES[name]).then(
          (data) => {
            if (gone) return;
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            const [p, n] = ["p", "n"].map((a) => gl.getAttribLocation(program, a));
            gl.enableVertexAttribArray(p);
            gl.enableVertexAttribArray(n);
            gl.vertexAttribPointer(p, 4, gl.SHORT, true, 12, 0);
            gl.vertexAttribPointer(n, 4, gl.BYTE, true, 12, 8);
            count = data.byteLength / 12;
            stage.restart();
          },
          (e) => console.error("figure not loaded", e),
        );
        return {
          draw: ({ time, mixed, tilt }) => {
            gl.uniform2f(uTilt, tilt[0] + (spin ? time * 0.22 : Math.sin(time * 0.55) * 0.3), tilt[1]);
            gl.uniform1f(uMixed, mixed);
            gl.depthMask(true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (!count) return;
            // first a dark body of wide dots: what is behind it, the relief included, stays hidden
            gl.uniform1f(uSolid, 1);
            gl.drawArrays(gl.POINTS, 0, count);
            gl.depthMask(false);
            gl.uniform1f(uSolid, 0);
            gl.drawArrays(gl.POINTS, 0, count);
          },
          dispose: () => {
            gone = true;
            gl.deleteBuffer(buffer);
          },
        };
      },
    });
  }, [name]);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none ${className}`} />;
}
