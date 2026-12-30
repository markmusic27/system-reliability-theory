"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { LabProps } from "@/lib/types";

const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";
const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

/** SVGs are drawn at their real pixel width, so labels keep one size at 300 or 840 px. */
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
  disabled?: boolean;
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
        disabled={props.disabled}
        aria-valuetext={props.shown}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Choice<T extends string | number>(props: {
  label: string;
  value: T | null;
  options: readonly (readonly [T, string])[];
  onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id} style={{ minWidth: 0 }}>
      <div id={id} style={{ fontSize: 13, marginBottom: 5 }}>
        {props.label}
      </div>
      <div className="lab-row">
        {props.options.map(([key, name]) => (
          <button
            key={key}
            type="button"
            aria-pressed={props.value === key}
            onClick={() => props.onChange(key)}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="lab-stat">
      <div>{label}</div>
      <div className="lab-value">{value}</div>
      {hint && <div className="lab-hint">{hint}</div>}
    </div>
  );
}

type Fleet = { n: number; s: number; c: number; life: number; repair: number };
type Metric = "avg" | "full";

/** Birth and death chain. j counts unavailable arms, from 0 to n + s. */
function solve({ n, s, c, life, repair }: Fleet) {
  const m = n + s;
  const up = (j: number) => Math.min(n, m - j) / life;
  const down = (j: number) => Math.min(j, c) / repair;
  const weight = [1];
  for (let j = 0; j < m; j++) weight.push((weight[j] * up(j)) / down(j + 1));
  const total = weight.reduce((a, b) => a + b, 0);
  const p = weight.map((v) => v / total);
  const running = p.map((_, j) => Math.min(n, m - j));
  return {
    p,
    running,
    up,
    down,
    avg: p.reduce((a, v, j) => a + v * running[j], 0) / n,
    full: p.reduce((a, v, j) => a + (running[j] === n ? v : 0), 0),
    // Time with more broken arms than technicians.
    queued: p.reduce((a, v, j) => a + (j > c ? v : 0), 0),
  };
}

const moreTech = (f: Fleet): Fleet => ({ ...f, c: f.c + 1 });
const moreSpare = (f: Fleet): Fleet => ({ ...f, s: f.s + 1 });
const pct = (v: number, d = 1) => `${(100 * v).toFixed(d)}%`;
const REPAIR_MAX = 60;

/** Mean repair at which the two bids tie, if there is a crossing within the slider's range. */
function flip(f: Fleet, metric: Metric) {
  const gap = (r: number) =>
    solve(moreTech({ ...f, repair: r }))[metric] - solve(moreSpare({ ...f, repair: r }))[metric];
  for (let r = 2; r < REPAIR_MAX; r++) {
    if (gap(r) < 0 && gap(r + 1) >= 0) {
      let lo = r;
      let hi = r + 1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (gap(mid) < 0) lo = mid;
        else hi = mid;
      }
      return hi;
    }
  }
  return null;
}

const HORIZON = 30;
const FAILURES = [2, 5];
type Note = { day: number; text: string };
/** One station with dated events at day starts. A failed arm returns only when repair is allowed. */
function calendar(spares: number, techs: number, delivery: number, repairDays: number | null) {
  let shelf = spares;
  let active = true;
  const free = Array.from({ length: techs }, () => 0);
  const returns: number[] = [];
  const lit: boolean[] = [];
  const stock: number[] = [];
  const notes: Note[] = [];
  for (let day = 1; day <= HORIZON; day++) {
    if (day === delivery) {
      shelf++;
      notes.push({ day, text: "New arm arrives" });
    }
    const back = returns.filter((d) => d === day).length;
    if (back) {
      shelf += back;
      notes.push({ day, text: "Repaired arm returns" });
    }
    if (!active && shelf > 0) {
      shelf--;
      active = true;
      notes.push({ day, text: "Station runs again" });
    }
    if (FAILURES.includes(day)) {
      if (!active) notes.push({ day, text: "No active arm, so this failure cannot happen" });
      else {
        active = false;
        if (repairDays !== null) {
          const who = free.indexOf(Math.min(...free));
          free[who] = Math.max(free[who], day) + repairDays;
          returns.push(free[who]);
        }
        if (shelf > 0) {
          shelf--;
          active = true;
          notes.push({ day, text: "Active arm fails, a spare goes in" });
        } else notes.push({ day, text: "Active arm fails, station goes dark" });
      }
    }
    lit.push(active);
    stock.push(shelf);
  }
  return { lit, stock, notes, lost: lit.filter((v) => !v).length };
}

function FloorPicture({ f, j }: { f: Fleet; j: number }) {
  const [ref, w] = useWidth();
  const m = f.n + f.s;
  const running = Math.min(f.n, m - j);
  const shelf = m - j - running;
  const benches = Math.min(j, f.c);
  const queue = j - benches;
  const rows: [string, { on: boolean; kind: string }[]][] = [
    ["Stations", Array.from({ length: f.n }, (_, i) => ({ on: i < running, kind: "station" }))],
    ["Spare shelf", Array.from({ length: f.s }, (_, i) => ({ on: i < shelf, kind: "spare" }))],
    ["Technicians", Array.from({ length: f.c }, (_, i) => ({ on: i < benches, kind: "bench" }))],
    ["Waiting for hands", Array.from({ length: queue }, () => ({ on: true, kind: "queue" }))],
  ];
  const h = rows.length * 38 + 4;
  const left = 122;
  const cell = Math.min(40, (w - left) / 9);
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`${j} arms unavailable. ${running} of ${f.n} stations running, ${shelf} spares on the shelf, ${benches} arms being repaired, ${queue} waiting for a technician.`}
      >
        {rows.map(([name, cells], r) => (
          <g key={name} transform={`translate(0 ${r * 38})`}>
            <text x={0} y={23} fill={FG} style={ui}>
              {name}
            </text>
            {cells.length === 0 && (
              <text x={left} y={23} fill={MUTED} style={ui}>
                none
              </text>
            )}
            {cells.map((c, i) => {
              const good = c.on && (c.kind === "station" || c.kind === "spare");
              const broken = c.on && !good;
              return (
                <g key={i} transform={`translate(${left + i * cell} 4)`}>
                  <rect
                    width={cell - 5}
                    height={29}
                    fill={good && c.kind === "station" ? TEAL : "none"}
                    fillOpacity={0.16}
                    stroke={good ? TEAL : broken ? RED : MUTED}
                    strokeDasharray={c.on ? undefined : "3 3"}
                  />
                  {c.on && (
                    <path
                      transform={`translate(${cell / 2 - 5} 25)`}
                      d="M-5,0 H5 M0,0 L-4,-10 L6,-18 L11,-11"
                      fill="none"
                      stroke={good ? TEAL : RED}
                      strokeWidth={2.5}
                    />
                  )}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
    </div>
  );
}

function Ladder({ f, j, onPick }: { f: Fleet; j: number; onPick: (j: number) => void }) {
  const r = solve(f);
  return (
    <div className="lab-scroll">
      <table style={{ minWidth: 500 }}>
        <thead>
          <tr>
            <th scope="col">Arms down</th>
            <th scope="col">Running</th>
            <th scope="col">To j+1</th>
            <th scope="col">To j−1</th>
            <th scope="col" style={{ width: "38%" }}>
              Time spent here
            </th>
          </tr>
        </thead>
        <tbody>
          {r.p.map((p, i) => (
            <tr key={i}>
              <th scope="row">
                <button
                  type="button"
                  aria-pressed={i === j}
                  aria-label={`Show state with ${i} arms down`}
                  onClick={() => onPick(i)}
                >
                  {i}
                </button>
              </th>
              <td>
                {r.running[i]} of {f.n}
              </td>
              <td style={{ whiteSpace: "nowrap" }}>
                {r.up(i) ? `${r.up(i).toFixed(4)}/h` : "none"}
              </td>
              <td style={{ whiteSpace: "nowrap" }}>{i ? `${r.down(i).toFixed(4)}/h` : "none"}</td>
              <td>
                <span style={{ fontFamily: "var(--font-mono)" }}>{pct(p, p < 0.01 ? 2 : 1)}</span>
                <span
                  aria-hidden="true"
                  style={{
                    display: "block",
                    height: 7,
                    minWidth: 90,
                    background: "var(--secondary)",
                  }}
                >
                  <span
                    style={{
                      display: "block",
                      height: 7,
                      width: `${100 * p}%`,
                      background: r.running[i] === f.n ? TEAL : RED,
                    }}
                  />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function FlipPlot({ f, metric, at }: { f: Fleet; metric: Metric; at: number | null }) {
  const [ref, w] = useWidth();
  const h = 226;
  const left = 42;
  const right = w - 12;
  const top = 14;
  const base = 178;
  const span = Array.from({ length: REPAIR_MAX - 1 }, (_, i) => i + 2);
  const lines = [
    {
      name: "As set",
      of: (r: number) => solve({ ...f, repair: r })[metric],
      color: MUTED,
      dash: "2 4",
    },
    {
      name: "+1 technician",
      of: (r: number) => solve(moreTech({ ...f, repair: r }))[metric],
      color: FG,
      dash: "7 4",
    },
    {
      name: "+1 spare",
      of: (r: number) => solve(moreSpare({ ...f, repair: r }))[metric],
      color: TEAL,
      dash: undefined,
    },
  ];
  const worst = Math.max(...lines.map((l) => 1 - l.of(REPAIR_MAX)));
  const max = Math.min(1, Math.max(0.05, Math.ceil(worst * 10) / 10));
  const x = (r: number) => left + (r / REPAIR_MAX) * (right - left);
  const y = (lost: number) => base - (lost / max) * (base - top);
  return (
    <div style={{ minWidth: 0 }}>
      <div className="lab-row" style={{ gap: 14 }}>
        {lines.map((l) => (
          <span
            key={l.name}
            className="lab-hint"
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <svg width={24} height={8} aria-hidden="true">
              <line
                x1={0}
                x2={24}
                y1={4}
                y2={4}
                stroke={l.color}
                strokeWidth={2.5}
                strokeDasharray={l.dash}
              />
            </svg>
            {l.name}
          </span>
        ))}
      </div>
      <div ref={ref}>
        <svg
          width="100%"
          height={h}
          viewBox={`0 0 ${w} ${h}`}
          role="img"
          style={{ display: "block" }}
          aria-label={`Service lost against mean repair time. At ${f.repair} hours: ${lines.map((l) => `${l.name} ${pct(1 - l.of(f.repair))}`).join(", ")}. ${at ? `The two bids tie near ${at.toFixed(1)} hours.` : "The two bids do not swap places in this range."}`}
        >
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={left} x2={right} y1={y(v * max)} y2={y(v * max)} stroke={LINE} />
              <text x={left - 5} y={y(v * max) + 4} textAnchor="end" fill={MUTED} style={mono}>
                {(100 * v * max).toFixed(max < 0.1 ? 1 : 0)}%
              </text>
            </g>
          ))}
          {[0, 20, 40, 60].map((t) => (
            <text
              key={t}
              x={x(t)}
              y={base + 16}
              textAnchor={t === 60 ? "end" : "middle"}
              fill={MUTED}
              style={mono}
            >
              {t}
            </text>
          ))}
          <text x={(left + right) / 2} y={base + 36} textAnchor="middle" fill={MUTED} style={ui}>
            mean repair, h (lower lines lose less)
          </text>
          <line
            x1={x(f.repair)}
            x2={x(f.repair)}
            y1={top}
            y2={base}
            stroke={FG}
            strokeDasharray="3 3"
          />
          {lines.map((l) => (
            <path
              key={l.name}
              fill="none"
              stroke={l.color}
              strokeWidth={2.5}
              strokeDasharray={l.dash}
              d={span
                .map((r, i) => `${i ? "L" : "M"}${x(r).toFixed(1)},${y(1 - l.of(r)).toFixed(1)}`)
                .join("")}
            />
          ))}
          {at !== null && (
            <g>
              <circle
                cx={x(at)}
                cy={y(1 - solve(moreSpare({ ...f, repair: at }))[metric])}
                r={5}
                fill={TEAL}
                stroke="var(--background)"
                strokeWidth={2}
              />
              <text
                x={x(at)}
                y={top + 10}
                textAnchor={at > 40 ? "end" : "middle"}
                fill={FG}
                stroke="var(--background)"
                strokeWidth={4}
                paintOrder="stroke"
                style={{ ...mono, fontWeight: 700 }}
              >
                flips at {at.toFixed(1)} h
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

function CalendarStrip({ run, delivery }: { run: ReturnType<typeof calendar>; delivery: number }) {
  const [ref, w] = useWidth();
  const h = 118;
  const step = (w - 2) / HORIZON;
  const marks = [
    ...FAILURES.map((d) => [d, "fail", RED] as const),
    [delivery, "arrives", TEAL] as const,
  ];
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Thirty day calendar. ${run.notes.map((n) => `Day ${n.day}: ${n.text}`).join(". ")}. ${run.lost} station-days lost.`}
      >
        {marks.map(([d, text, color]) => (
          <g key={`${text}${d}`}>
            <path
              d={`M${1 + (d - 0.5) * step - 5},${text === "fail" ? 20 : 20} h10 l-5,8 z`}
              fill={color}
            />
            {(text !== "fail" || d === FAILURES[1]) && (
              <text
                x={text === "fail" ? 1 : Math.min(w - 26, 1 + (d - 0.5) * step)}
                y={14}
                textAnchor={text === "fail" ? "start" : "middle"}
                fill={color}
                style={ui}
              >
                {text === "fail" ? "failures" : text}
              </text>
            )}
          </g>
        ))}
        {run.lit.map((on, i) => (
          <g key={i}>
            <rect
              x={1 + i * step}
              y={32}
              width={step - 1.5}
              height={34}
              fill={on ? TEAL : RED}
              fillOpacity={on ? 0.8 : 0.22}
              stroke={on ? TEAL : RED}
            />
            {run.stock[i] > 0 && (
              <text
                x={1 + (i + 0.5) * step}
                y={83}
                textAnchor="middle"
                fill={FG}
                style={{ ...mono, fontSize: 10 }}
              >
                {run.stock[i]}
              </text>
            )}
            {[1, 5, 10, 15, 20, 25, 30].includes(i + 1) && (
              <text x={1 + (i + 0.5) * step} y={104} textAnchor="middle" fill={MUTED} style={mono}>
                {i + 1}
              </text>
            )}
          </g>
        ))}
        <line x1={0} x2={w} y1={90} y2={90} stroke={LINE} />
      </svg>
      <p className="lab-hint">
        Filled days run, outlined red days are dark. The small number below a day is the shelf after
        that morning’s events.
      </p>
    </div>
  );
}

const PRESETS = [
  { name: "One station", f: { n: 1, s: 0, c: 1, life: 100, repair: 10 }, j: 0 },
  { name: "Two stations, one running", f: { n: 2, s: 0, c: 1, life: 100, repair: 10 }, j: 1 },
  { name: "Opening floor", f: { n: 3, s: 1, c: 1, life: 200, repair: 20 }, j: 2 },
];

export default function Lab({ value, onChange }: LabProps) {
  const view = value.view === "dates" ? "dates" : "rates";
  const f: Fleet = {
    n: Math.round(num(value.n, 1, 1, 5)),
    s: Math.round(num(value.s, 0, 0, 3)),
    c: Math.round(num(value.c, 1, 1, 4)),
    life: num(value.life, 100, 50, 400),
    repair: num(value.repair, 10, 2, REPAIR_MAX),
  };
  const j = Math.round(num(value.j, 0, 0, f.n + f.s));
  const metric: Metric = value.metric === "full" ? "full" : "avg";
  const bid = value.bid === "tech" || value.bid === "spare" ? value.bid : null;
  const saver =
    value.saver === "tech" || value.saver === "spare" || value.saver === "none"
      ? value.saver
      : null;
  const spares = Math.round(num(value.spares, 1, 0, 3));
  const techs = Math.round(num(value.techs, 1, 1, 4));
  const delivery = Math.round(num(value.delivery, 21, 6, 30));
  const repairable = value.repairable === true;
  const repairDays = Math.round(num(value.repairDays, 4, 1, 20));

  const now = solve(f);
  const plans = [
    { name: "As set", r: now },
    { name: "+1 technician", r: solve(moreTech(f)) },
    { name: "+1 spare", r: solve(moreSpare(f)) },
  ];
  const running = now.running[j];
  const at = flip(f, metric);
  const techGain = plans[1].r[metric] - now[metric];
  const spareGain = plans[2].r[metric] - now[metric];
  const idle = f.c >= f.n + f.s;
  const tie = Math.abs(techGain - spareGain) < 5e-4;
  const winner = techGain > spareGain ? "tech" : "spare";

  const run = calendar(spares, techs, delivery, repairable ? repairDays : null);
  const runTech = calendar(spares, techs + 1, delivery, repairable ? repairDays : null);
  const runSpare = calendar(spares + 1, techs, delivery, repairable ? repairDays : null);
  const days = (d: number) => `${d} ${d === 1 ? "day" : "days"}`;

  return (
    <div className="lab-stack">
      <Choice
        label="How do arms come back?"
        value={view}
        options={[
          ["rates", "Long run, steady repairs"],
          ["dates", "Thirty dated days, no returns"],
        ]}
        onChange={(v) => onChange({ view: v })}
      />

      {view === "rates" ? (
        <>
          <p>
            A station runs while it has a working arm. A failed arm goes to the bench, and each
            technician repairs one arm at a time. Choose a floor, then change one number and see
            where it spends its time.
          </p>
          <Choice
            label="Start from"
            value={PRESETS.findIndex((p) =>
              (Object.keys(p.f) as (keyof Fleet)[]).every((k) => p.f[k] === f[k]),
            )}
            options={PRESETS.map((p, i) => [i, p.name] as const)}
            onChange={(i) => onChange({ ...PRESETS[i].f, j: PRESETS[i].j, bid: "" })}
          />
          <div className="lab-grid">
            <Slider
              label="Stations, N"
              shown={`${f.n}`}
              value={f.n}
              min={1}
              max={5}
              step={1}
              onChange={(v) => onChange({ n: v })}
            />
            <Slider
              label="Cold spares, S"
              shown={`${f.s}`}
              value={f.s}
              min={0}
              max={3}
              step={1}
              onChange={(v) => onChange({ s: v })}
            />
            <Slider
              label="Technicians, c"
              shown={`${f.c}`}
              value={f.c}
              min={1}
              max={4}
              step={1}
              onChange={(v) => onChange({ c: v })}
            />
            <Slider
              label="Mean active life, 1/λ"
              shown={`${f.life} h`}
              value={f.life}
              min={50}
              max={400}
              step={10}
              onChange={(v) => onChange({ life: v })}
            />
            <Slider
              label="Mean repair, 1/μ"
              shown={`${f.repair} h`}
              value={f.repair}
              min={2}
              max={REPAIR_MAX}
              step={1}
              onChange={(v) => onChange({ repair: v })}
            />
          </div>

          <h3>
            One moment on the floor: {j} {j === 1 ? "arm" : "arms"} down
          </h3>
          <FloorPicture f={f} j={j} />
          <div className="lab-grid">
            <Stat
              label="Full capacity now?"
              value={running === f.n ? "1" : "0"}
              hint={running === f.n ? "every station runs" : "at least one is dark"}
            />
            <Stat
              label="Fraction running now"
              value={`${running}/${f.n}`}
              hint={pct(running / f.n)}
            />
          </div>
          <p className="lab-hint">
            Every state, with its two exits and its long-run share of time. Choose one to redraw the
            floor above.
          </p>
          <Ladder f={f} j={j} onPick={(v) => onChange({ j: v })} />

          <h3>Over the long run</h3>
          <div className="lab-grid">
            <Stat
              label="Average station availability"
              value={pct(now.avg)}
              hint={`${Math.round(1000 * f.n * (1 - now.avg))} of ${(1000 * f.n).toLocaleString("en-US")} station-hours lost`}
            />
            <Stat
              label="Full capacity"
              value={pct(now.full)}
              hint="share of time with every station running"
            />
            <Stat
              label="Arms waiting for hands"
              value={pct(now.queued)}
              hint="share of time with more broken arms than technicians"
            />
          </div>

          <h3>One hire or one arm?</h3>
          <Choice
            label="Which bid would you approve for this floor?"
            value={bid}
            options={[
              ["tech", "+1 technician"],
              ["spare", "+1 spare"],
            ]}
            onChange={(v) => onChange({ bid: v })}
          />
          {bid && (
            <>
              <div className="lab-scroll">
                <table style={{ minWidth: 440 }}>
                  <thead>
                    <tr>
                      <th scope="col">Floor</th>
                      <th scope="col">Average availability</th>
                      <th scope="col">Full capacity</th>
                      <th scope="col">Station-hours lost per 1,000 h</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plans.map((p) => (
                      <tr key={p.name}>
                        <th scope="row">{p.name}</th>
                        <td>{pct(p.r.avg)}</td>
                        <td>{pct(p.r.full)}</td>
                        <td>{Math.round(1000 * f.n * (1 - p.r.avg))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Choice
                label="Score by"
                value={metric}
                options={[
                  ["avg", "Average availability"],
                  ["full", "Full capacity"],
                ]}
                onChange={(v) => onChange({ metric: v })}
              />
              <p role="status">
                <strong>
                  {idle
                    ? `The technician changes nothing. ${f.n + f.s === 1 ? "Only one arm exists" : `Only ${f.n + f.s} arms exist`}, so nobody is ever short of hands.`
                    : tie
                      ? "The two bids tie on this score, to within a twentieth of a point."
                      : `The ${winner === "tech" ? "technician" : "spare"} wins on this score by ${(100 * Math.abs(techGain - spareGain)).toFixed(1)} points.`}
                  {!tie && ` ${bid === winner ? "You backed it." : "You backed the other one."}`}
                </strong>
              </p>
              <FlipPlot f={f} metric={metric} at={at} />
              <p>
                {at === null
                  ? "No flip between 2 and 60 h of repair. Try the opening floor."
                  : `The spare leads below about ${at.toFixed(1)} h and the technician leads above it. Switch the score and see whether the line moves.`}
              </p>
            </>
          )}
          <p className="lab-hint">
            Assumptions: identical arms, instant swaps, spares that always work, independent
            exponential lives and repairs. A repair occupies one technician from start to finish.
          </p>
        </>
      ) : (
        <>
          <p>
            One station. The active arm fails at the start of day 2, and its replacement fails at
            the start of day 5. The vendor sells no parts, so failed arms are scrap. One new arm is
            on order.
          </p>
          <div className="lab-grid">
            <Slider
              label="Spares on day 1"
              shown={`${spares}`}
              value={spares}
              min={0}
              max={3}
              step={1}
              onChange={(v) => onChange({ spares: v })}
            />
            <Slider
              label="Technicians"
              shown={`${techs}`}
              value={techs}
              min={1}
              max={4}
              step={1}
              onChange={(v) => onChange({ techs: v })}
            />
            <Slider
              label="New arm arrives"
              shown={`day ${delivery}`}
              value={delivery}
              min={6}
              max={30}
              step={1}
              onChange={(v) => onChange({ delivery: v })}
            />
          </div>
          <CalendarStrip run={run} delivery={delivery} />
          <Stat label="Station-days lost" value={`${run.lost}`} hint="of 30 scheduled" />
          <Choice
            label="Which bid would have shortened this outage?"
            value={saver}
            options={[
              ["tech", "One more technician"],
              ["spare", "One more spare"],
              ["none", "Neither"],
            ]}
            onChange={(v) => onChange({ saver: v })}
          />
          {saver && (
            <div className="lab-grid">
              <Stat
                label="Lost with one more technician"
                value={`${runTech.lost}`}
                hint={`saves ${days(run.lost - runTech.lost)}`}
              />
              <Stat
                label="Lost with one more spare"
                value={`${runSpare.lost}`}
                hint={`saves ${days(run.lost - runSpare.lost)}`}
              />
            </div>
          )}
          <div className="lab-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Start of day</th>
                  <th scope="col">What happened</th>
                </tr>
              </thead>
              <tbody>
                {run.notes.map((n, i) => (
                  <tr key={i}>
                    <td>{n.day}</td>
                    <td>{n.text}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3>Counterfactual: pretend the scrap can be repaired</h3>
          <label>
            <input
              type="checkbox"
              checked={repairable}
              onChange={(e) => onChange({ repairable: e.target.checked })}
            />
            Let failed arms return after a repair
          </label>
          {repairable && (
            <Slider
              label="Repair takes"
              shown={days(repairDays)}
              value={repairDays}
              min={1}
              max={20}
              step={1}
              onChange={(v) => onChange({ repairDays: v })}
            />
          )}
          <p>
            {repairable
              ? `The loss is now ${days(run.lost)}, against ${days(calendar(spares, techs, delivery, null).lost)} when nothing comes back. The difference comes from arms your records say do not exist.`
              : "A technician has nothing to mend here. Only the shelf and the delivery date move the outage."}
          </p>
          <p className="lab-hint">
            Assumptions: events land at the start of a day, swaps are instant and a stocked or
            delivered arm works. A dark station cannot suffer a second failure.
          </p>
        </>
      )}
    </div>
  );
}
