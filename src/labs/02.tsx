"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const POSES = ["Home", "Reach", "Retract"] as const;
type Route = "A" | "B";
type Range = [number, number];
/** Fictional centimeters: shortest and longest free length that suits each sampled pose. */
const LIMITS: Record<Route, Range[]> = {
  A: [
    [8, 14],
    [13, 17],
    [10, 12],
  ],
  B: [
    [8, 14],
    [11, 17],
    [10, 12],
  ],
};
const AXIS: Range = [5, 18];
/** Invented extra tightness between Home and Reach, zero at both samples. */
const HIDDEN_RISE = 2;

function limitsFor(route: Route, edge: number, cut: number): Range[] {
  return LIMITS[route].map(([lo, hi], i) => [lo, i === edge ? hi - cut : hi]);
}
/** Limits at sweep position s, where 0, 1 and 2 are the sampled poses. */
function limitsAt(limits: Range[], s: number): Range {
  const i = Math.min(1, Math.floor(s));
  const f = s - i;
  const mix = (k: 0 | 1) => limits[i][k] + f * (limits[i + 1][k] - limits[i][k]);
  return [mix(0) + (i === 0 ? HIDDEN_RISE * Math.sin(Math.PI * f) ** 2 : 0), mix(1)];
}
const common = (list: Range[]): Range => [
  Math.max(...list.map((r) => r[0])),
  Math.min(...list.map((r) => r[1])),
];
const SWEEP = Array.from({ length: 401 }, (_, i) => i / 200);

const EPS = 1e-9;
type Fit = "fits" | "pulls" | "snags" | "both";
const fit = (length: number, [lo, hi]: Range): Fit => {
  const tight = length < lo - EPS;
  const loose = length > hi + EPS;
  return tight && loose ? "both" : tight ? "pulls" : loose ? "snags" : "fits";
};
const FIT_TEXT: Record<Fit, string> = {
  fits: "Fits",
  pulls: "Pulls on the port",
  snags: "Snags the edge",
  both: "Pulls and snags",
};

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const cm = (v: number) =>
  Math.abs(v - Math.round(v)) < 1e-6 ? String(Math.round(v)) : v.toFixed(1);

const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";
const box: CSSProperties = { minWidth: 0, overflow: "hidden" };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next) setWidth(Math.max(240, Math.round(next)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function Slider(props: {
  label: string;
  shown: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div style={{ minWidth: 0 }}>
      <label htmlFor={id} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
        <span>{props.label}</span>
        <span style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>{props.shown}</span>
      </label>
      <input
        id={id}
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        aria-valuetext={props.shown}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Choice<T extends string>(props: {
  label: string;
  value: T | "";
  options: { id: T; name: string }[];
  onPick: (id: T) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <div id={id} style={{ fontSize: 13, marginBottom: 5 }}>
        {props.label}
      </div>
      <div className="lab-row">
        {props.options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={props.value === o.id}
            onClick={() => props.onPick(o.id)}
          >
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Upper-arm and forearm angles, degrees above horizontal. */
const ANGLES: Range[] = [
  [100, 20],
  [38, 8],
  [128, 42],
];
const PX = 8;

function ArmDrawing({
  route,
  s,
  length,
  limits,
}: {
  route: Route;
  s: number;
  length: number;
  limits: Range | null;
}) {
  const i = Math.min(1, Math.floor(s));
  const f = s - i;
  const angle = (k: 0 | 1) =>
    ((ANGLES[i][k] + f * (ANGLES[i + 1][k] - ANGLES[i][k])) * Math.PI) / 180;
  const move = (p: Range, a: number, r: number): Range => [
    p[0] + Math.cos(a) * r,
    p[1] - Math.sin(a) * r,
  ];
  const shoulder: Range = [96, 186];
  const elbow = move(shoulder, angle(0), 82);
  const wrist = move(elbow, angle(1), 92);
  const camera = move(wrist, angle(1), 16);
  const clipAt = move(elbow, angle(1), route === "A" ? 26 : 46);
  const under = ([x, y]: Range): Range => [x, y + 11];
  const c = under(clipAt);
  const p = under(camera);
  const mid: Range = [(c[0] + p[0]) / 2, (c[1] + p[1]) / 2];
  const state = limits ? fit(length, limits) : null;
  const tight = state === "pulls" || state === "both";
  const bad = state !== null && state !== "fits";
  const sag = limits ? Math.max(0, Math.min(88, (length - limits[0]) * PX)) : 20;
  const edgeY = limits ? mid[1] + (limits[1] - limits[0]) * PX : null;
  const color = !limits ? MUTED : bad ? RED : TEAL;
  const ratio = limits && tight ? Math.max(0.55, length / limits[0]) : 1;
  const end: Range = tight ? [c[0] + (p[0] - c[0]) * ratio, c[1] + (p[1] - c[1]) * ratio] : p;
  const nearest =
    Math.abs(s - Math.round(s)) < 1e-6
      ? POSES[Math.round(s)]
      : `between ${POSES[i]} and ${POSES[i + 1]}`;
  return (
    <svg
      viewBox="0 0 340 216"
      width="100%"
      style={{ maxWidth: 520 }}
      role="img"
      aria-label={`Schematic arm, ${nearest}, route ${route}, ${cm(length)} centimeters of free cable. ${state ? FIT_TEXT[state] : "No limits measured here"}.`}
    >
      <line x1={8} x2={332} y1={204} y2={204} stroke={MUTED} strokeWidth={2} />
      <rect x={76} y={188} width={40} height={16} fill="var(--secondary)" stroke={MUTED} />
      <path
        d={`M${shoulder} L${elbow} L${wrist}`}
        fill="none"
        stroke="var(--border-hover)"
        strokeWidth={14}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {[shoulder, elbow, wrist].map((q, k) => (
        <circle
          key={k}
          cx={q[0]}
          cy={q[1]}
          r={4}
          fill="var(--background)"
          stroke={FG}
          strokeWidth={1.5}
        />
      ))}
      <circle
        cx={camera[0]}
        cy={camera[1]}
        r={7.5}
        fill="var(--card)"
        stroke={FG}
        strokeWidth={2}
      />
      <circle cx={camera[0]} cy={camera[1]} r={2.5} fill={FG} />
      <text x={camera[0] + 12} y={camera[1] - 6} fill={FG} style={ui}>
        camera
      </text>
      {edgeY !== null && (
        <g>
          <path
            d={`M${mid[0] - 24},${edgeY + 9} v-7 h48 v7`}
            fill="none"
            stroke={FG}
            strokeWidth={2.5}
          />
          <text x={mid[0] + 29} y={edgeY + 10} fill={MUTED} style={{ ...ui, fontSize: 11 }}>
            edge
          </text>
        </g>
      )}
      {tight && (
        <line
          x1={end[0]}
          y1={end[1]}
          x2={p[0]}
          y2={p[1]}
          stroke={RED}
          strokeWidth={1.5}
          strokeDasharray="2 3"
        />
      )}
      <path
        d={tight ? `M${c} L${end}` : `M${c} Q${mid[0]},${mid[1] + 2 * sag} ${p}`}
        fill="none"
        stroke={color}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeDasharray={limits ? undefined : "4 5"}
      />
      <rect x={c[0] - 4} y={c[1] - 7} width={8} height={9} fill={FG} />
      <text
        x={clipAt[0] - Math.sin(angle(1)) * 12}
        y={clipAt[1] - Math.cos(angle(1)) * 12}
        textAnchor="end"
        fill={FG}
        style={{ ...ui, fontSize: 11 }}
      >
        clip
      </text>
      <text x={332} y={18} textAnchor="end" fill={FG} style={ui}>
        {nearest[0].toUpperCase() + nearest.slice(1)}
      </text>
      <text x={332} y={35} textAnchor="end" fill={color} style={{ ...ui, fontWeight: 700 }}>
        {state ? FIT_TEXT[state] : "Not sampled"}
      </text>
    </svg>
  );
}

function Ranges({
  limits,
  base,
  length,
  window: win,
  edge,
}: {
  limits: Range[];
  base: Range[];
  length: number;
  window: Range;
  edge: number;
}) {
  const [ref, w] = useWidth();
  const left = 58;
  const right = w - 12;
  const x = (v: number) => left + ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * (right - left);
  const h = 196;
  const open = win[0] <= win[1];
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Allowed free length by pose. ${limits.map((r, i) => `${POSES[i]} ${r[1] >= r[0] ? `${cm(r[0])} to ${cm(r[1])}` : "no length"} centimeters.`).join(" ")} ${open ? `Shared range ${cm(win[0])} to ${cm(win[1])}.` : "No shared range."} Cable set to ${cm(length)}.`}
      >
        <text
          x={x(win[0] <= win[1] ? (win[0] + win[1]) / 2 : 11.5)}
          y={14}
          textAnchor="middle"
          fill={open ? TEAL : RED}
          style={{ ...ui, fontWeight: 700 }}
        >
          {open
            ? win[0] === win[1]
              ? `only ${cm(win[0])} cm`
              : `${cm(win[0])}–${cm(win[1])} cm fits all`
            : "no shared length"}
        </text>
        {open ? (
          <rect
            x={x(win[0]) - 1}
            y={20}
            width={Math.max(2, x(win[1]) - x(win[0]) + 2)}
            height={132}
            fill="var(--accent-bg)"
            stroke={TEAL}
          />
        ) : (
          <rect
            x={x(win[1])}
            y={20}
            width={x(win[0]) - x(win[1])}
            height={132}
            fill="var(--danger-bg)"
            stroke={RED}
            strokeDasharray="3 3"
          />
        )}
        {limits.map((r, i) => {
          const y = 34 + i * 40;
          const state = fit(length, r);
          return (
            <g key={POSES[i]}>
              <text x={4} y={y + 15} fill={FG} style={ui}>
                {POSES[i]}
              </text>
              {i === edge && base[i][1] > r[1] && (
                <rect
                  x={x(Math.max(AXIS[0], r[1]))}
                  y={y}
                  width={x(base[i][1]) - x(Math.max(AXIS[0], r[1]))}
                  height={22}
                  fill="none"
                  stroke={MUTED}
                  strokeDasharray="3 3"
                />
              )}
              {r[1] >= r[0] ? (
                <rect
                  x={x(r[0])}
                  y={y}
                  width={Math.max(3, x(r[1]) - x(r[0]))}
                  height={22}
                  fill={state === "fits" ? TEAL : "var(--border-hover)"}
                />
              ) : (
                <text x={x(r[0]) + 4} y={y + 15} fill={RED} style={ui}>
                  none
                </text>
              )}
            </g>
          );
        })}
        <line x1={x(length)} x2={x(length)} y1={20} y2={158} stroke={FG} strokeWidth={2} />
        {limits.map(([low, high], index) => (
          <g
            key={POSES[index]}
            transform={`translate(0 ${49 + index * 40})`}
            fill={FG}
            stroke="var(--card)"
            strokeWidth={5}
            paintOrder="stroke"
            style={mono}
          >
            <text x={x(low) - 4} textAnchor="end">
              {cm(low)}
            </text>
            {high >= low && <text x={x(high) + 4}>{cm(high)}</text>}
          </g>
        ))}
        <path d={`M${x(length) - 6},166 h12 l-6,-8 z`} fill={FG} />
        {[6, 9, 12, 15, 18].map((v) => (
          <text key={v} x={x(v)} y={180} textAnchor="middle" fill={MUTED} style={mono}>
            {v}
          </text>
        ))}
        <text x={4} y={180} fill={MUTED} style={ui}>
          cm
        </text>
      </svg>
    </div>
  );
}

function SweepPlot({ limits, length, s }: { limits: Range[]; length: number; s: number }) {
  const [ref, w] = useWidth();
  const left = 30;
  const right = w - 26;
  const x = (v: number) => left + (v / 2) * (right - left);
  const y = (v: number) => 176 - ((v - AXIS[0]) / (AXIS[1] - AXIS[0])) * 152;
  const pts = SWEEP.map((v) => ({ v, r: limitsAt(limits, v) }));
  const lower = pts.map(({ v, r }) => `${x(v).toFixed(1)},${y(r[0]).toFixed(1)}`);
  const upper = pts.map(
    ({ v, r }) => `${x(v).toFixed(1)},${y(Math.max(r[1], AXIS[0])).toFixed(1)}`,
  );
  const bad = pts.filter(({ r }) => fit(length, r) !== "fits");
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={214}
        viewBox={`0 0 ${w} 214`}
        role="img"
        aria-label={`Allowed length across the whole sweep. The lower limit rises between Home and Reach. At ${cm(length)} centimeters the cable fails at ${Math.round((100 * bad.length) / pts.length)} percent of swept positions.`}
      >
        {[6, 9, 12, 15, 18].map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
            <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {v}
            </text>
          </g>
        ))}
        <polygon points={[...lower, ...[...upper].reverse()].join(" ")} fill="var(--accent-bg)" />
        <polyline points={lower.join(" ")} fill="none" stroke={TEAL} strokeWidth={2.5} />
        <polyline
          points={upper.join(" ")}
          fill="none"
          stroke={MUTED}
          strokeWidth={2}
          strokeDasharray="6 3"
        />
        <line x1={left} x2={right} y1={y(length)} y2={y(length)} stroke={FG} strokeWidth={2} />
        {bad.map(({ v }) => (
          <rect
            key={v}
            x={x(v) - 1}
            y={y(length) - 3}
            width={Math.max(2, (right - left) / 380)}
            height={6}
            fill={RED}
          />
        ))}
        {limits.map((r, i) =>
          r.map((v, k) => (
            <circle
              key={`${i}${k}`}
              cx={x(i)}
              cy={y(Math.max(v, AXIS[0]))}
              r={4}
              fill="var(--background)"
              stroke={k ? MUTED : TEAL}
              strokeWidth={2}
            />
          )),
        )}
        <line x1={x(s)} x2={x(s)} y1={24} y2={176} stroke={FG} strokeDasharray="3 3" />
        {POSES.map((p, i) => (
          <text
            key={p}
            x={x(i)}
            y={194}
            textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
            fill={FG}
            style={ui}
          >
            {p}
          </text>
        ))}
        <text x={left} y={12} fill={MUTED} style={{ ...ui, fontSize: 11 }}>
          free length, cm
        </text>
        <text x={right} y={12} textAnchor="end" fill={MUTED} style={{ ...ui, fontSize: 11 }}>
          dashed: longest · teal: shortest
        </text>
        <text x={left} y={210} fill={RED} style={{ ...ui, fontSize: 11 }}>
          {bad.length ? "Red marks where your cable fails" : ""}
        </text>
      </svg>
    </div>
  );
}

const GUESSES = [
  { id: "fixed", name: "All three fit" },
  { id: "moved", name: "A different pose fails" },
  { id: "same", name: "Reach still fails" },
] as const;
const EDGES = [
  { id: "none", name: "No rack" },
  { id: "0", name: "Near home" },
  { id: "1", name: "Near reach" },
  { id: "2", name: "Near retract" },
] as const;

export default function Lab({ value, onChange }: LabProps) {
  const route: Route = value.route === "B" ? "B" : "A";
  const length = num(value.length, 12, 6, 18);
  const s = num(value.pose, 1, 0, 2);
  const edgeId = EDGES.find((e) => e.id === value.edge)?.id ?? "none";
  const edge = edgeId === "none" ? -1 : Number(edgeId);
  const cut = num(value.cut, 1.5, 0, 7);
  const swept = value.swept === true;
  const guess = GUESSES.find((g) => g.id === value.guess)?.id ?? "";

  const base = LIMITS[route];
  const limits = limitsFor(route, edge, cut);
  const win = common(limits);
  const open = win[0] <= win[1];
  const states = limits.map((r) => fit(length, r));
  const passes = states.filter((v) => v === "fits").length;
  const tightest = POSES[limits.findIndex((r) => r[0] === win[0])];
  const loosest = POSES[limits.findIndex((r) => r[1] === win[1])];
  const sampled = Math.abs(s - Math.round(s)) < 1e-6;
  const here = sampled ? limits[Math.round(s)] : swept ? limitsAt(limits, s) : null;
  const sweepWin = common(SWEEP.map((v) => limitsAt(limits, v)));
  const sweepOpen = sweepWin[0] <= sweepWin[1];
  const sweepLo = (Math.ceil(sweepWin[0] * 100 - 1e-6) / 100).toFixed(2);
  const sweepHi = (Math.floor(sweepWin[1] * 100 + 1e-6) / 100).toFixed(2);
  const sweepBad = SWEEP.some((v) => fit(length, limitsAt(limits, v)) !== "fits");

  return (
    <div className="lab-stack">
      <Choice
        label="Make a call first. On route A, 12 cm of cable pulls at reach. The technician adds 2 cm. What happens?"
        value={guess}
        options={[...GUESSES]}
        onPick={(id) => onChange({ guess: id, route: "A", length: 14, pose: 2, edge: "none" })}
      />
      {guess && (
        <p role="status">
          <strong>{guess === "moved" ? "Yes, the failure moves." : "The failure moves."}</strong> At
          14 cm the reach passes, and the extra loop now snags at retract, where 12 cm is the most
          the route allows.
        </p>
      )}

      <div className="lab-grid">
        <Choice
          label="Anchor and route"
          value={route}
          options={[
            { id: "A", name: "A · original clip" },
            { id: "B", name: "B · clip moved" },
          ]}
          onPick={(id) => onChange({ route: id })}
        />
        <Slider
          label="Free cable length"
          shown={`${cm(length)} cm`}
          value={length}
          min={6}
          max={18}
          step={0.5}
          onChange={(v) => onChange({ length: v })}
        />
      </div>

      <div className="lab-row" role="group" aria-label="Jump to a sampled pose">
        {POSES.map((p, i) => (
          <button
            key={p}
            type="button"
            aria-pressed={sampled && Math.round(s) === i}
            onClick={() => onChange({ pose: i })}
          >
            {p}
          </button>
        ))}
      </div>
      <Slider
        label="Scrub the arm"
        shown={
          sampled
            ? POSES[Math.round(s)]
            : `${POSES[Math.floor(s)]} → ${POSES[Math.floor(s) + 1]} ${Math.round((s % 1) * 100)}%`
        }
        value={s}
        min={0}
        max={2}
        step={0.05}
        onChange={(v) => onChange({ pose: Math.round(v * 100) / 100 })}
      />
      <ArmDrawing route={route} s={s} length={length} limits={here} />

      <div>
        <h3>One length has to cross all three bars</h3>
        <Ranges limits={limits} base={base} length={length} window={win} edge={edge} />
        <p aria-live="polite">
          {open ? (
            <>
              Shared range is{" "}
              <strong>
                {win[0] === win[1]
                  ? `exactly ${cm(win[0])} cm`
                  : `${cm(win[0])} to ${cm(win[1])} cm`}
              </strong>
              .{" "}
              {passes === 3
                ? `Your ${cm(length)} cm passes all three samples.`
                : `Your ${cm(length)} cm passes ${passes} of 3.`}
            </>
          ) : (
            <>
              <strong>No length works.</strong>{" "}
              {tightest === loosest
                ? `${tightest} alone needs at least ${cm(win[0])} cm and tolerates at most ${cm(win[1])}.`
                : `${tightest} needs at least ${cm(win[0])} cm. ${loosest} tolerates at most ${cm(win[1])}.`}{" "}
              Your {cm(length)} cm passes {passes} of 3.
            </>
          )}
        </p>
      </div>
      <div className="lab-scroll">
        <table style={{ overflowWrap: "normal" }}>
          <thead>
            <tr>
              <th scope="col">Pose</th>
              <th scope="col">Shortest, cm</th>
              <th scope="col">Longest, cm</th>
              <th scope="col">At {cm(length)} cm</th>
            </tr>
          </thead>
          <tbody>
            {limits.map((r, i) => (
              <tr key={POSES[i]}>
                <th scope="row">{POSES[i]}</th>
                <td>{cm(r[0])}</td>
                <td>{cm(r[1])}</td>
                <td style={{ color: states[i] === "fits" ? TEAL : RED }}>{FIT_TEXT[states[i]]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="lab-stack">
        <div>
          <h3>Complication: the task moves to a rack</h3>
          <p>
            A rack edge lowers the longest safe loop at one pose. Try the same edge in different
            places on route B.
          </p>
        </div>
        <Choice
          label="Where the edge sits"
          value={edgeId}
          options={[...EDGES]}
          onPick={(id) => onChange({ edge: id })}
        />
        {edge >= 0 && (
          <>
            <Slider
              label="Clearance the edge takes"
              shown={`${cm(cut)} cm`}
              value={cut}
              min={0}
              max={7}
              step={0.5}
              onChange={(v) => onChange({ cut: v })}
            />
            <div className="lab-scroll">
              <table style={{ overflowWrap: "normal" }}>
                <caption className="lab-hint" style={{ textAlign: "left" }}>
                  Shared range left on route {route} with a {cm(cut)} cm edge at each pose
                </caption>
                <thead>
                  <tr>
                    {POSES.map((p) => (
                      <th key={p} scope="col">
                        {p}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {POSES.map((p, i) => {
                      const r = common(limitsFor(route, i, cut));
                      return (
                        <td key={p}>
                          {r[0] > r[1]
                            ? "None"
                            : r[0] === r[1]
                              ? `Only ${cm(r[0])} cm`
                              : `${cm(r[0])}–${cm(r[1])} cm`}
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="lab-stack">
        <div>
          <h3>What about the pose between the poses?</h3>
          <p>
            So far you have three photographs. With no rack, route B at 11 cm passes every one of
            them.
          </p>
        </div>
        <div className="lab-row">
          <button type="button" aria-expanded={swept} onClick={() => onChange({ swept: !swept })}>
            {swept ? "Hide the full sweep" : "Run the full sweep"}
          </button>
          <button
            type="button"
            onClick={() =>
              onChange({ route: "B", length: 11, edge: "none", pose: 0.6, swept: true })
            }
          >
            Test route B at 11 cm
          </button>
        </div>
        {swept && (
          <>
            <SweepPlot limits={limits} length={length} s={s} />
            <p role="status">
              {sweepOpen ? (
                <>
                  Across the sweep the shared range is{" "}
                  <strong>
                    {sweepLo} to {sweepHi} cm
                  </strong>
                  .{" "}
                </>
              ) : (
                <>
                  <strong>No single length survives this sweep.</strong>{" "}
                </>
              )}
              {passes === 3 && sweepBad
                ? `Your ${cm(length)} cm passed all three samples and still pulls between them.`
                : passes === 3
                  ? `Your ${cm(length)} cm clears the swept positions too. Bend, twist, port load and wear remain untested.`
                  : `Your ${cm(length)} cm already failed at a sampled pose.`}
            </p>
          </>
        )}
      </div>
      <p className="lab-hint">
        Assumes invented limits in fictional centimeters and a made-up rise between Home and Reach.
        The drawing exaggerates slack. Nothing here is a device specification, and neither route is
        validated.
      </p>
    </div>
  );
}
