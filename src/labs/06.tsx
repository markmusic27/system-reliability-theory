"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const SHIFT = 480;
const BASE_TAKE = 20;

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const CHECKS = [
  { key: "mount", name: "Bolts to the mount", miss: "It cannot be attached." },
  { key: "harness", name: "Matches the harness", miss: "It cannot be connected." },
  { key: "firmware", name: "Runs compatible firmware", miss: "The host cannot use it." },
  {
    key: "calibration",
    name: "Passes calibration",
    miss: "It powers on, but its view cannot be trusted.",
  },
] as const;

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Outcome = "main" | "rescued" | "transfer" | "unready";
/** Every trial draws all three numbers, so moving a slider reuses the same luck. */
function runTrials(n: number, seed: number, p: number, r: number, s: number) {
  const rand = mulberry32(seed * 7919 + 17);
  const out: Outcome[] = [];
  for (let i = 0; i < n; i++) {
    const a = rand();
    const b = rand();
    const c = rand();
    out.push(a < p ? "main" : b >= r ? "unready" : c < s ? "rescued" : "transfer");
  }
  return out;
}

type Take = { from: number; to: number; done: boolean };
/** Back-to-back takes. A pause within budget is spliced into the current take; a longer one ends it. */
function shiftTakes(fail: number, delay: number, budget: number, swapped: boolean, take: number) {
  const takes: Take[] = [];
  let at = 0;
  let failed = false;
  while (at < SHIFT) {
    if (!failed && at + take > fail) {
      failed = true;
      if (at < fail && swapped && delay <= budget) {
        const end = at + take + delay;
        if (end <= SHIFT) takes.push({ from: at, to: end, done: true });
        at = end;
        continue;
      }
      if (at < fail) takes.push({ from: at, to: fail, done: false });
      if (!swapped) break;
      at = fail + delay;
      continue;
    }
    if (at + take > SHIFT) break;
    takes.push({ from: at, to: at + take, done: true });
    at += take;
  }
  return takes;
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next) setWidth(Math.max(260, Math.round(next)));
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
        style={{ width: "100%" }}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </div>
  );
}

const box: CSSProperties = { minWidth: 0, overflow: "hidden" };
const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";
const AMBER = "var(--warning)";

function EventTree({ p, r, s }: { p: number; r: number; s: number }) {
  const [ref, w] = useWidth();
  const h = 282;
  const leafX = w - (w < 420 ? 78 : 150);
  const x0 = 14;
  const x1 = leafX * 0.36;
  const x2 = leafX * 0.7;
  const f = 1 - p;
  const thick = (v: number) => (v <= 0 ? 0 : 1.5 + 24 * v);
  const branch = (xa: number, ya: number, xb: number, yb: number, v: number, color: string) => {
    const bend = Math.min(26, (xb - xa) / 2);
    return v > 0 ? (
      <path
        d={`M${xa},${ya} L${xa + bend},${yb} L${xb},${yb}`}
        fill="none"
        stroke={color}
        strokeWidth={thick(v)}
        strokeLinejoin="round"
      />
    ) : (
      <path
        d={`M${xa},${ya} L${xa + bend},${yb} L${xb},${yb}`}
        fill="none"
        stroke={LINE}
        strokeWidth={1.5}
        strokeDasharray="3 4"
      />
    );
  };
  const leaf = (y: number, name: string, v: number, good: boolean) => (
    <g>
      {good ? (
        <circle cx={leafX + 6} cy={y} r={5} fill={TEAL} />
      ) : (
        <path d={`M${leafX + 2},${y - 4} l8,8 m0,-8 l-8,8`} stroke={RED} strokeWidth={2.2} />
      )}
      <text x={leafX + 17} y={y - 2} fill={FG} style={ui}>
        {name}
      </text>
      <text x={leafX + 17} y={y + 13} fill={FG} style={{ ...mono, fontWeight: 700 }}>
        {v.toFixed(4)}
      </text>
    </g>
  );
  const tag = (x: number, y: number, text: string) => (
    <text x={x} y={y} fill={FG} style={mono}>
      {text}
    </text>
  );
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Event tree. Main finishes: ${p.toFixed(4)}. Main fails and spare rescues: ${(f * r * s).toFixed(4)}. Transfer fails: ${(f * r * (1 - s)).toFixed(4)}. Spare not ready: ${(f * (1 - r)).toFixed(4)}.`}
      >
        <text x={x0} y={14} fill={MUTED} style={ui}>
          Main?
        </text>
        <text x={x1} y={14} fill={MUTED} style={ui}>
          Spare ready?
        </text>
        <text x={x2} y={14} fill={MUTED} style={ui}>
          {w < 420 ? "Switch?" : "Transfer works?"}
        </text>
        {branch(x0, 122, leafX, 60, p, TEAL)}
        {branch(x0, 122, x1, 182, f, AMBER)}
        {branch(x1, 182, x2, 148, f * r, AMBER)}
        {branch(x1, 182, leafX, 256, f * (1 - r), RED)}
        {branch(x2, 148, leafX, 122, f * r * s, TEAL)}
        {branch(x2, 148, leafX, 196, f * r * (1 - s), RED)}
        {tag(x0 + 30, 60 - thick(p) / 2 - 5, `works ${p.toFixed(2)}`)}
        {tag(x0 + 6, 182 + thick(f) / 2 + 14, `fails ${f.toFixed(2)}`)}
        {tag(x1 + 20, 148 - thick(f * r) / 2 - 5, `yes ${r.toFixed(2)}`)}
        {tag(x1 + 30, 256 - thick(f * (1 - r)) / 2 - 5, `no ${(1 - r).toFixed(2)}`)}
        {tag(x2 + 14, 122 - thick(f * r * s) / 2 - 5, `yes ${s.toFixed(2)}`)}
        {tag(x2 + 24, 196 + thick(f * r * (1 - s)) / 2 + 13, `no ${(1 - s).toFixed(2)}`)}
        {leaf(60, "Finished", p, true)}
        {leaf(122, "Rescued", f * r * s, true)}
        {leaf(196, "Lost", f * r * (1 - s), false)}
        {leaf(256, "Lost", f * (1 - r), false)}
      </svg>
    </div>
  );
}

function TrialDots({ trials }: { trials: Outcome[] }) {
  const [ref, w] = useWidth();
  const cell = 14;
  const shown = trials.slice(0, 200);
  const cols = Math.max(10, Math.min(40, Math.floor(w / cell)));
  const h = Math.ceil(shown.length / cols) * cell + 4;
  const rescued = shown.filter((t) => t === "rescued").length;
  const lost = shown.filter((t) => t === "transfer" || t === "unready").length;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="xMinYMin meet"
        style={{ display: "block" }}
        role="img"
        aria-label={`First ${shown.length} trials: ${shown.length - rescued - lost} finished on the main unit, ${rescued} rescued, ${lost} lost.`}
      >
        {shown.map((t, i) => {
          const cx = (i % cols) * cell + 7;
          const cy = Math.floor(i / cols) * cell + 8;
          if (t === "main")
            return (
              <rect
                key={i}
                x={cx - 3}
                y={cy - 3}
                width={6}
                height={6}
                fill="none"
                stroke={MUTED}
                strokeOpacity={0.6}
              />
            );
          if (t === "rescued") return <circle key={i} cx={cx} cy={cy} r={5.5} fill={TEAL} />;
          return (
            <path
              key={i}
              d={`M${cx - 4},${cy - 4} l8,8 m0,-8 l-8,8`}
              stroke={RED}
              strokeWidth={2.2}
            />
          );
        })}
      </svg>
    </div>
  );
}

function RunningEstimate({ trials, exact }: { trials: Outcome[]; exact: number }) {
  const [ref, w] = useWidth();
  const n = trials.length;
  const h = 190;
  const top = 12;
  const base = 146;
  const left = 42;
  const right = w - 8;
  const lo = Math.max(0, exact - 0.15);
  const hi = Math.min(1, exact + 0.15);
  const x = (i: number) => left + (i / n) * (right - left);
  const y = (v: number) => base - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (base - top);
  const step = Math.max(1, Math.floor(n / 250));
  const half = (i: number) => 1.96 * Math.sqrt((exact * (1 - exact)) / i);
  let wins = 0;
  let line = "";
  let upper = "";
  const lower: string[] = [];
  trials.forEach((t, k) => {
    if (t === "main" || t === "rescued") wins++;
    const i = k + 1;
    if (i !== 1 && i % step !== 0 && i !== n) return;
    line += `${line ? "L" : "M"}${x(i).toFixed(1)},${y(wins / i).toFixed(1)}`;
    upper += `${upper ? "L" : "M"}${x(i).toFixed(1)},${y(exact + half(i)).toFixed(1)}`;
    lower.unshift(`L${x(i).toFixed(1)},${y(exact - half(i)).toFixed(1)}`);
  });
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Running success rate across ${n} trials ends at ${(wins / n).toFixed(4)}. Branch calculation is ${exact.toFixed(4)}.`}
      >
        {[lo, hi].map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
            <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {v.toFixed(2)}
            </text>
          </g>
        ))}
        <path d={`${upper}${lower.join("")}Z`} fill={TEAL} fillOpacity={0.13} />
        <line x1={left} x2={right} y1={y(exact)} y2={y(exact)} stroke={FG} strokeDasharray="5 4" />
        <path d={line} fill="none" stroke={TEAL} strokeWidth={2} />
        <text x={right} y={base - 6} textAnchor="end" fill={FG} style={mono}>
          dashed: exact {exact.toFixed(4)}
        </text>
        <text x={left} y={base + 16} fill={MUTED} style={mono}>
          1
        </text>
        <text x={right} y={base + 16} textAnchor="end" fill={MUTED} style={mono}>
          {n}
        </text>
        <text x={(left + right) / 2} y={base + 33} textAnchor="middle" fill={MUTED} style={ui}>
          trials so far
        </text>
      </svg>
    </div>
  );
}

function ShiftView({
  fail,
  delay,
  budget,
  compatible,
  take,
}: {
  fail: number;
  delay: number;
  budget: number;
  compatible: boolean;
  take: number;
}) {
  const [ref, w] = useWidth();
  const hatch = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const left = 4;
  const right = w - 4;
  const x = (m: number) => left + (m / SHIFT) * (right - left);
  const lanes = [
    { name: "No spare", swapped: false },
    { name: compatible ? "Spare, swap works" : "Spare rejected", swapped: compatible },
  ];
  const h = 192;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Shift timeline. Main fails at minute ${fail}. Without a spare the station is down until minute 480. ${compatible ? `With a working swap it returns at minute ${Math.min(SHIFT, fail + delay)}.` : "The spare does not pass the checklist, so the station also stays down."}`}
      >
        <defs>
          <pattern
            id={hatch}
            width={6}
            height={6}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1={0} x2={0} y1={0} y2={6} stroke={AMBER} strokeWidth={3} />
          </pattern>
        </defs>
        {lanes.map((lane, i) => {
          const y = 30 + i * 66;
          const back = lane.swapped ? Math.min(SHIFT, fail + delay) : SHIFT;
          return (
            <g key={lane.name}>
              <text x={left} y={y - 14} fill={FG} style={ui}>
                {lane.name}
              </text>
              <rect x={x(0)} y={y} width={x(SHIFT) - x(0)} height={30} fill="none" stroke={LINE} />
              {!lane.swapped && (
                <rect
                  x={x(fail)}
                  y={y}
                  width={x(SHIFT) - x(fail)}
                  height={30}
                  fill={RED}
                  fillOpacity={0.2}
                  stroke={RED}
                />
              )}
              {!lane.swapped && x(SHIFT) - x(fail) > 40 && (
                <text
                  x={(x(fail) + x(SHIFT)) / 2}
                  y={y + 19}
                  textAnchor="middle"
                  fill={FG}
                  style={ui}
                >
                  down
                </text>
              )}
              {shiftTakes(fail, delay, budget, lane.swapped, take).map((t) =>
                t.done ? (
                  <rect
                    key={t.from}
                    x={x(t.from) + 1}
                    y={y + 5}
                    width={Math.max(1, x(t.to) - x(t.from) - 2)}
                    height={20}
                    fill={TEAL}
                    fillOpacity={0.75}
                  />
                ) : (
                  <rect
                    key={t.from}
                    x={x(t.from) + 1}
                    y={y + 5}
                    width={Math.max(1, x(t.to) - x(t.from) - 1)}
                    height={20}
                    fill={RED}
                    fillOpacity={0.75}
                  />
                ),
              )}
              {lane.swapped && back > fail && (
                <rect
                  x={x(fail)}
                  y={y}
                  width={Math.max(2, x(back) - x(fail))}
                  height={30}
                  fill={`url(#${hatch})`}
                  stroke={AMBER}
                />
              )}
              <path d={`M${x(fail)},${y - 4} l-4,-7 h8 z`} fill={RED} />
            </g>
          );
        })}
        {[0, 120, 240, 360, 480].map((m) => (
          <text
            key={m}
            x={x(m)}
            y={144}
            textAnchor={m === 0 ? "start" : m === SHIFT ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {m}
          </text>
        ))}
        <text x={(left + right) / 2} y={162} textAnchor="middle" fill={MUTED} style={ui}>
          minutes into the shift
        </text>
        <g transform="translate(4,174)">
          <rect width={10} height={10} fill={TEAL} fillOpacity={0.75} />
          <text x={15} y={10} fill={FG} style={ui}>
            take kept
          </text>
          <rect x={82} width={10} height={10} fill={RED} fillOpacity={0.75} />
          <text x={97} y={10} fill={FG} style={ui}>
            take lost
          </text>
          <rect x={160} width={10} height={10} fill={`url(#${hatch})`} stroke={AMBER} />
          <text x={175} y={10} fill={FG} style={ui}>
            swap
          </text>
        </g>
      </svg>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const p = num(value.main, 0.9, 0.5, 0.99);
  const ready = num(value.ready, 0.8, 0, 1);
  const transfer = num(value.transfer, 0.5, 0, 1);
  const seed = Math.round(num(value.seed, 1, 1, 9999));
  const n = [200, 1000, 5000].includes(Number(value.trials)) ? Number(value.trials) : 1000;
  const fail = num(value.failAt, 130, 10, 460);
  const delay = num(value.delay, 12, 0, 60);
  const budget = num(value.pauseBudget, 0, 0, 30);
  const take = num(value.take, BASE_TAKE, 5, 40);

  const missing = CHECKS.filter((c) => value[c.key] === false);
  const compatible = missing.length === 0;
  const r = compatible ? ready : 0;
  const rescue = r * transfer;
  const exact = p + (1 - p) * rescue;

  const trials = useMemo(() => runTrials(n, seed, p, r, transfer), [n, seed, p, r, transfer]);
  const count = (o: Outcome) => trials.filter((t) => t === o).length;
  const wins = count("main") + count("rescued");
  const se = Math.sqrt((exact * (1 - exact)) / n);

  const pauseOk = delay <= budget;
  // Constant hazard, so the 20 min odds rescale with take length.
  const mainTake = Math.pow(p, take / BASE_TAKE);
  const takeSuccess = pauseOk ? mainTake + (1 - mainTake) * rescue : mainTake;
  const swapReady = compatible ? fail + Math.max(0, SHIFT - fail - delay) : fail;
  const expectedReady = fail + rescue * Math.max(0, SHIFT - fail - delay);
  const kept = (swapped: boolean) =>
    shiftTakes(fail, delay, budget, swapped, take).filter((t) => t.done).length;
  const pc = (v: number) => `${Math.round(v * 100)}%`;
  function shiftOutcome() {
    if (!compatible) return "The spare fails the checklist, so the station stays down.";
    if (rescue === 0) return "The spare never takes over at these odds, so it buys nothing.";
    if (fail + delay >= SHIFT) return "The shift ends before recording can resume.";
    if (kept(true) === kept(false))
      return "The station can come back up, but too little time remains to finish another take.";
    if (fail % take === 0)
      return `The failure falls between takes. A successful swap lets the next take start at minute ${fail + delay}.`;
    return pauseOk
      ? "This swap can save the current take and the rest of the shift."
      : "This spare cannot save the interrupted take. Its value is the next one.";
  }

  return (
    <div className="lab-stack">
      <p>
        A camera on the shelf helps only if it fits, is ready when called and takes over cleanly.
        Start with one mission where the switch is instant. Then charge the real swap time to a
        shift.
      </p>

      <fieldset style={{ border: "1px solid var(--border)", padding: 12, margin: 0, minWidth: 0 }}>
        <legend>Is it really a spare?</legend>
        <div
          className="lab-grid"
          style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))" }}
        >
          {CHECKS.map((c) => (
            <label key={c.key} style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                type="checkbox"
                checked={value[c.key] !== false}
                onChange={(e) => onChange({ [c.key]: e.target.checked })}
              />
              {c.name}
            </label>
          ))}
        </div>
        <p className="lab-hint" role="status" style={{ marginBottom: 0 }}>
          {compatible
            ? "All four pass. Readiness below covers charge, stock and faults found on demand. Untick the harness to try the older connector from Rig 04’s shelf."
            : `Not a usable spare. ${missing.map((m) => m.miss).join(" ")} Its chance of being ready is now zero.`}
        </p>
      </fieldset>

      <div className="lab-grid">
        <Slider
          label="Main finishes"
          shown={pc(p)}
          value={p}
          min={0.5}
          max={0.99}
          step={0.01}
          onChange={(v) => onChange({ main: v })}
        />
        <Slider
          label="Spare ready on demand"
          shown={pc(ready)}
          value={ready}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => onChange({ ready: v })}
        />
        <Slider
          label="Transfer works, if ready"
          shown={pc(transfer)}
          value={transfer}
          min={0}
          max={1}
          step={0.05}
          onChange={(v) => onChange({ transfer: v })}
        />
      </div>

      <h3>Follow the branches</h3>
      <EventTree p={p} r={r} s={transfer} />
      <p style={{ fontFamily: "var(--font-mono)", overflowWrap: "anywhere" }}>
        {p.toFixed(2)} + {(1 - p).toFixed(2)} × {r.toFixed(2)} × {transfer.toFixed(2)} ={" "}
        <strong>{exact.toFixed(4)}</strong>
      </p>
      <div className="lab-grid">
        <div className="lab-stat">
          <div>Mission success</div>
          <div className="lab-value">{(100 * exact).toFixed(2)}%</div>
        </div>
        <div className="lab-stat">
          <div>Main failures rescued</div>
          <div className="lab-value">{(100 * rescue).toFixed(0)}%</div>
        </div>
        <div className="lab-stat">
          <div>If the switch never failed</div>
          <div className="lab-value">{(100 * (p + (1 - p) * r)).toFixed(2)}%</div>
          <div className="lab-hint">what a plain parallel formula assumes</div>
        </div>
      </div>
      <p>
        <strong>Two fixes cost the same. Which one saves more missions?</strong> Pick one, return to
        the baseline odds, then try the other.
      </p>
      <div className="lab-row">
        <button
          type="button"
          disabled={!compatible}
          onClick={() => onChange({ main: 0.9, ready: 1, transfer: 0.5, tried: true })}
        >
          Perfect readiness
        </button>
        <button
          type="button"
          disabled={!compatible}
          onClick={() => onChange({ main: 0.9, ready: 0.8, transfer: 1, tried: true })}
        >
          Perfect transfer
        </button>
        <button type="button" onClick={() => onChange({ main: 0.9, ready: 0.8, transfer: 0.5 })}>
          Baseline odds
        </button>
      </div>
      {value.tried === true && (
        <p role="status">
          From 94%, perfect readiness gives 95% and perfect transfer gives 98%. The rescue chance is
          a product, so the weaker factor has more to give.
        </p>
      )}

      <h3>Check it with trials</h3>
      <div className="lab-row">
        <span role="group" aria-label="Number of trials" className="lab-row">
          {[200, 1000, 5000].map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={n === k}
              onClick={() => onChange({ trials: k })}
            >
              {k.toLocaleString("en-US")}
            </button>
          ))}
        </span>
        <button type="button" onClick={() => onChange({ seed: seed >= 9999 ? 1 : seed + 1 })}>
          Next seed
        </button>
        <span className="lab-hint">seed {seed}</span>
      </div>
      <TrialDots trials={trials} />
      <p className="lab-hint">
        First 200 trials. Open square: main finished. Teal dot: spare rescued it. Red cross: lost.
      </p>
      <RunningEstimate trials={trials} exact={exact} />
      <p role="status">
        Trials give <strong>{(wins / n).toFixed(4)}</strong>. The branches give{" "}
        <strong>{exact.toFixed(4)}</strong>. At this sample size, about 95% of seeds should land
        within ±{(1.96 * se).toFixed(4)}, shown by the shaded band.
      </p>
      <div className="lab-scroll">
        <table style={{ minWidth: 300, overflowWrap: "normal" }}>
          <thead>
            <tr>
              <th scope="col">Path</th>
              <th scope="col">Calculated</th>
              <th scope="col">Trials</th>
            </tr>
          </thead>
          <tbody>
            {(
              [
                ["Main finishes", p, "main"],
                ["Spare rescues", (1 - p) * rescue, "rescued"],
                ["Transfer fails", (1 - p) * r * (1 - transfer), "transfer"],
                ["Spare not ready", (1 - p) * (1 - r), "unready"],
              ] as [string, number, Outcome][]
            ).map(([name, v, key]) => (
              <tr key={key}>
                <th scope="row">{name}</th>
                <td>{v.toFixed(4)}</td>
                <td>
                  {(count(key) / n).toFixed(4)} ({count(key)})
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Now charge the swap to a shift</h3>
      <p>
        Assume the main unit does fail once in this 480 min shift, and no repair arrives before the
        end. Rig 04 lost its camera at minute 130, inside a 20 min take.
      </p>
      <div
        className="lab-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,240px),1fr))" }}
      >
        <Slider
          label="Main fails at"
          shown={`${fail} min`}
          value={fail}
          min={10}
          max={460}
          step={10}
          onChange={(v) => onChange({ failAt: v })}
        />
        <Slider
          label="Swap and validation"
          shown={`${delay} min`}
          value={delay}
          min={0}
          max={60}
          step={1}
          onChange={(v) => onChange({ delay: v })}
        />
        <Slider
          label="Pause a take can absorb"
          shown={`${budget} min`}
          value={budget}
          min={0}
          max={30}
          step={1}
          onChange={(v) => onChange({ pauseBudget: v })}
        />
        <Slider
          label="Length of each take"
          shown={`${take} min`}
          value={take}
          min={5}
          max={40}
          step={5}
          onChange={(v) => onChange({ take: v })}
        />
      </div>
      <ShiftView fail={fail} delay={delay} budget={budget} compatible={compatible} take={take} />
      <div className="lab-scroll">
        <table style={{ minWidth: 300, overflowWrap: "normal" }}>
          <thead>
            <tr>
              <th scope="col">After this failure</th>
              <th scope="col">Ready min</th>
              <th scope="col">Takes kept</th>
              <th scope="col">Recorded min kept</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">No spare</th>
              <td>{fail}</td>
              <td>{kept(false)}</td>
              <td>{kept(false) * take}</td>
            </tr>
            <tr>
              <th scope="row">{compatible ? "Swap works" : "Spare rejected"}</th>
              <td>{swapReady}</td>
              <td>{kept(compatible)}</td>
              <td>{kept(compatible) * take}</td>
            </tr>
            <tr>
              <th scope="row">Expected with your odds</th>
              <td>{expectedReady.toFixed(1)}</td>
              <td>{(kept(false) + rescue * (kept(true) - kept(false))).toFixed(1)}</td>
              <td>{(take * (kept(false) + rescue * (kept(true) - kept(false)))).toFixed(0)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="lab-grid">
        <div className="lab-stat">
          <div>Save this take</div>
          <div className="lab-value">{(100 * takeSuccess).toFixed(1)}%</div>
          <div className="lab-hint">
            {!compatible
              ? "no usable spare, so only the main unit counts"
              : pauseOk
                ? "pause fits the budget"
                : "the pause ends the take, so only the main unit counts"}
          </div>
        </div>
        <div className="lab-stat">
          <div>Station time recovered</div>
          <div className="lab-value">{(expectedReady - fail).toFixed(1)} min</div>
          <div className="lab-hint">expected, given this failure</div>
        </div>
      </div>
      <p role="status">
        <strong>{shiftOutcome()}</strong>
      </p>
      <div className="lab-row">
        <button type="button" onClick={() => onChange({ delay: 0 })}>
          Try a running standby · 0 min
        </button>
        <button type="button" onClick={() => onChange({ delay: 12, pauseBudget: 0 })}>
          Manual swap · 12 min
        </button>
        <button type="button" onClick={() => onChange({ take: take === 5 ? BASE_TAKE : 5 })}>
          {take === 5 ? "Back to 20 min takes" : "Try 5 min takes"}
        </button>
      </div>
      <p className="lab-hint">
        Limits: main, readiness and transfer are independent by assumption. The spare does not fail
        after takeover, and a failed transfer is not retried. &ldquo;Save this take&rdquo; uses the
        mission odds above for a 20 min take and rescales them for other lengths at a constant
        hazard. The starting 90% is deliberately poor and means a camera life of about 3 h. The
        shift view is a separate case with exactly one failure, which has already happened.
      </p>
    </div>
  );
}
