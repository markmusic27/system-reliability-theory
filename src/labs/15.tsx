"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const TARGET = 0.8; // pilot rule: on average at most two failures in ten missions
const OLD_PASS = 45; // Revision B record
const OLD_FAIL = 5;
const BAD_LOT_PASS = 0.6;
const GOOD_LOT_PASS = 0.98;

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const pct = (v: number, d = 1) => `${(100 * v).toFixed(d)}%`;
const tidy = (v: number) => String(Math.round(v * 100) / 100);

function logGamma(z: number): number {
  // Lanczos, g = 7. Every argument here is positive.
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  const x = z - 1;
  let a = c[0];
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  const t = x + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}
const logBeta = (a: number, b: number) => logGamma(a) + logGamma(b) - logGamma(a + b);
const logChoose = (n: number, k: number) => logGamma(n + 1) - logGamma(k + 1) - logGamma(n - k + 1);
const density = (p: number, a: number, b: number) =>
  Math.exp((a - 1) * Math.log(p) + (b - 1) * Math.log(1 - p) - logBeta(a, b));

/** Regularized incomplete beta by continued fraction. */
function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  if (x > (a + 1) / (a + b + 2)) return 1 - betaCdf(1 - x, b, a);
  const front = Math.exp(a * Math.log(x) + b * Math.log(1 - x) - logBeta(a, b)) / a;
  const tiny = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let f = d;
  for (let m = 1; m <= 300; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / (1 + even * d || tiny);
    c = 1 + even / c || tiny;
    f *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / (1 + odd * d || tiny);
    c = 1 + odd / c || tiny;
    const step = d * c;
    f *= step;
    if (Math.abs(step - 1) < 1e-12) break;
  }
  return front * f;
}
function betaQuantile(q: number, a: number, b: number) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < q) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
/** Failures in m future missions with p integrated over Beta(a, b). */
const betaBinomial = (m: number, a: number, b: number) =>
  Array.from({ length: m + 1 }, (_, x) =>
    Math.exp(logChoose(m, x) + logBeta(a + m - x, b + x) - logBeta(a, b)),
  );
/** Failures in m future missions with success chance p known exactly. */
const binomial = (m: number, p: number) =>
  Array.from(
    { length: m + 1 },
    (_, x) => Math.exp(logChoose(m, x)) * Math.pow(p, m - x) * Math.pow(1 - p, x),
  );
const above = (dist: number[], stock: number) => dist.slice(stock + 1).reduce((a, b) => a + b, 0);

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

const box: CSSProperties = { minWidth: 0, overflow: "hidden" };
const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";

function Key({
  items,
}: {
  items: { name: string; color: string; dash?: string; block?: boolean }[];
}) {
  return (
    <div className="lab-row" style={{ gap: 14 }}>
      {items.map((l) => (
        <span
          key={l.name}
          className="lab-hint"
          style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
        >
          <svg width={22} height={10} aria-hidden="true">
            {l.block ? (
              <rect width={14} height={10} x={4} fill={l.color} />
            ) : (
              <line
                x1={0}
                x2={22}
                y1={5}
                y2={5}
                stroke={l.color}
                strokeWidth={2.5}
                strokeDasharray={l.dash}
              />
            )}
          </svg>
          {l.name}
        </span>
      ))}
    </div>
  );
}

function EvidenceBar({ prior, old, fresh }: { prior: number; old: number; fresh: number }) {
  const [ref, w] = useWidth();
  const total = prior + old + fresh;
  const parts = [
    { name: "prior", v: prior, fill: MUTED, op: 0.4 },
    { name: "Rev B", v: old, fill: "var(--warning)", op: 0.45 },
    { name: "tested", v: fresh, fill: TEAL, op: 0.45 },
  ];
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={52}
        viewBox={`0 0 ${w} 52`}
        role="img"
        aria-label={`The posterior weighs ${tidy(total)} missions: ${tidy(prior)} from the prior, ${tidy(old)} from Revision B and ${fresh} actually tested.`}
      >
        <text x={0} y={12} fill={FG} style={ui}>
          Who is talking, in missions
        </text>
        {parts.map((p, i) => {
          const from = parts.slice(0, i).reduce((a, b) => a + b.v, 0);
          const width = (p.v / total) * w;
          const label = `${p.name} ${tidy(p.v)}`;
          return (
            <g key={p.name}>
              <rect
                x={(from / total) * w}
                y={20}
                width={width}
                height={28}
                fill={p.fill}
                fillOpacity={p.op}
                stroke="var(--background)"
              />
              {width > label.length * 7 + 6 && (
                <text
                  x={(from / total) * w + width / 2}
                  y={38}
                  textAnchor="middle"
                  fill={FG}
                  style={mono}
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function BeliefChart({
  prior,
  data,
  post,
  interval,
  mean,
}: {
  prior: [number, number];
  data: [number, number];
  post: [number, number];
  interval: [number, number];
  mean: number;
}) {
  const [ref, w] = useWidth();
  const h = 250;
  const top = 24;
  const base = 202;
  const left = 10;
  const right = w - 10;
  const grid = Array.from({ length: 199 }, (_, i) => (i + 1) / 200);
  const likelihood: [number, number] = [data[0] + 1, data[1] + 1];
  const max =
    Math.max(...grid.map((p) => Math.max(density(p, ...post), density(p, ...likelihood)))) * 1.06;
  const x = (p: number) => left + p * (right - left);
  const y = (v: number) => base - (Math.min(v, max) / max) * (base - top);
  const path = (ab: [number, number], ps = grid) =>
    ps
      .map((p, i) => `${i ? "L" : "M"}${x(p).toFixed(1)},${y(density(p, ...ab)).toFixed(1)}`)
      .join("");
  const inner = [
    interval[0],
    ...grid.filter((p) => p > interval[0] && p < interval[1]),
    interval[1],
  ];
  const flip = mean > 0.6;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Belief about mission success chance. Posterior Beta(${tidy(post[0])}, ${tidy(post[1])}) has mean ${mean.toFixed(3)} and a middle 90 percent from ${interval[0].toFixed(2)} to ${interval[1].toFixed(2)}.`}
      >
        <text x={2} y={13} fill={FG} style={ui}>
          Relative belief in each success chance
        </text>
        <line x1={left} x2={right} y1={base} y2={base} stroke={LINE} />
        <path
          d={`${path(post, inner)}L${x(interval[1])},${base}L${x(interval[0])},${base}Z`}
          fill={TEAL}
          fillOpacity={0.2}
        />
        <path d={path(prior)} fill="none" stroke={MUTED} strokeWidth={2} strokeDasharray="2 4" />
        <path d={path(post)} fill="none" stroke={TEAL} strokeWidth={3} />
        <path d={path(likelihood)} fill="none" stroke={RED} strokeWidth={2} strokeDasharray="7 4" />
        <line x1={x(mean)} x2={x(mean)} y1={top} y2={base} stroke={FG} strokeDasharray="3 3" />
        <text
          x={x(mean) + (flip ? -6 : 6)}
          y={top + 10}
          textAnchor={flip ? "end" : "start"}
          fill={FG}
          style={{ ...mono, fontWeight: 700 }}
        >
          mean {mean.toFixed(3)}
        </text>
        {[0, 0.25, 0.5, 0.75, 1].map((p) => (
          <text
            key={p}
            x={x(p)}
            y={base + 15}
            textAnchor={p === 0 ? "start" : p === 1 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {p}
          </text>
        ))}
        <text x={w / 2} y={base + 36} textAnchor="middle" fill={MUTED} style={ui}>
          chance that one mission succeeds, p
        </text>
      </svg>
    </div>
  );
}

function FailureBars({
  main,
  ghost,
  stock,
  label,
}: {
  main: number[];
  ghost: number[];
  stock: number;
  label: string;
}) {
  const [ref, w] = useWidth();
  const h = 242;
  const top = 34;
  const base = 192;
  const left = 4;
  const right = w - 4;
  const slot = (right - left) / main.length;
  const max = Math.max(...main, ...ghost) * 1.08;
  const y = (v: number) => base - (v / max) * (base - top);
  const every = slot < 20 ? 2 : 1;
  const peak = main.indexOf(Math.max(...main));
  const stockX = left + (stock + 1) * slot;
  return (
    <div ref={ref} style={box}>
      <svg width="100%" height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={label}>
        <text x={2} y={13} fill={FG} style={ui}>
          Chance of each failure count
        </text>
        <line x1={left} x2={right} y1={base} y2={base} stroke={LINE} />
        {main.map((v, i) => {
          const x = left + i * slot;
          return (
            <g key={i}>
              <rect
                x={x + slot * 0.12}
                y={y(v)}
                width={slot * 0.76}
                height={base - y(v)}
                fill={i > stock ? RED : TEAL}
                fillOpacity={0.6}
              />
              <line
                x1={x + slot * 0.04}
                x2={x + slot * 0.96}
                y1={y(ghost[i])}
                y2={y(ghost[i])}
                stroke={FG}
                strokeWidth={2}
              />
              {i % every === 0 && (
                <text x={x + slot / 2} y={base + 15} textAnchor="middle" fill={MUTED} style={mono}>
                  {i}
                </text>
              )}
              {(i === peak || (i === 0 && (peak !== 1 || slot > 24))) && (
                <text
                  x={Math.max(x + slot / 2, 18)}
                  y={
                    ghost[i] <= v || base - y(v) < 22
                      ? Math.min(y(v), y(ghost[i])) - 5
                      : Math.max(y(v), y(ghost[i]) + 2) + 14
                  }
                  textAnchor="middle"
                  fill={FG}
                  style={{ ...mono, fontWeight: 700 }}
                >
                  {pct(v, 0)}
                </text>
              )}
            </g>
          );
        })}
        {stock < main.length - 1 && (
          <>
            <line x1={stockX} x2={stockX} y1={24} y2={base} stroke={FG} strokeDasharray="4 3" />
            <text
              x={stockX + (stockX > w * 0.55 ? -5 : 5)}
              y={30}
              textAnchor={stockX > w * 0.55 ? "end" : "start"}
              fill={RED}
              style={mono}
            >
              {stockX > w * 0.55 ? "shelf empty →" : "→ shelf empty"}
            </text>
          </>
        )}
        <text x={w / 2} y={base + 36} textAnchor="middle" fill={MUTED} style={ui}>
          failures in the next {main.length - 1} missions
        </text>
      </svg>
    </div>
  );
}

function TransferChart({
  mean,
  weight,
  flip,
}: {
  mean: (w: number) => number;
  weight: number;
  flip: number | null;
}) {
  const [ref, w] = useWidth();
  const h = 206;
  const top = 24;
  const base = 160;
  const left = 38;
  const right = w - 12;
  const ends = [mean(0), mean(1), TARGET];
  const lo = Math.floor((Math.min(...ends) - 0.02) * 20) / 20;
  const hi = Math.min(1, Math.ceil((Math.max(...ends) + 0.02) * 20) / 20);
  const x = (v: number) => left + v * (right - left);
  const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - top);
  const d = Array.from(
    { length: 51 },
    (_, i) => `${i ? "L" : "M"}${x(i / 50).toFixed(1)},${y(mean(i / 50)).toFixed(1)}`,
  ).join("");
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Mean success for Revision C rises from ${mean(0).toFixed(3)} with no old data to ${mean(1).toFixed(3)} with all of it. ${flip === null ? "It never crosses the pilot line." : `It crosses 0.80 at a weight of ${flip.toFixed(2)}.`} Your weight is ${weight.toFixed(2)}.`}
      >
        <text x={2} y={13} fill={FG} style={ui}>
          Posterior mean for Revision C
        </text>
        <rect
          x={left}
          y={top}
          width={right - left}
          height={Math.max(0, y(TARGET) - top)}
          fill={TEAL}
          fillOpacity={0.1}
        />
        <line
          x1={left}
          x2={right}
          y1={y(TARGET)}
          y2={y(TARGET)}
          stroke={TEAL}
          strokeDasharray="5 4"
        />
        <text x={right - 3} y={y(TARGET) + 14} textAnchor="end" fill={FG} style={mono}>
          pilot line 0.80
        </text>
        {[lo, hi].map((v) => (
          <text key={v} x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
            {v.toFixed(2)}
          </text>
        ))}
        <path d={d} fill="none" stroke={TEAL} strokeWidth={2.5} />
        {flip !== null && (
          <>
            <line
              x1={x(flip)}
              x2={x(flip)}
              y1={y(TARGET)}
              y2={base}
              stroke={RED}
              strokeWidth={1.5}
            />
            <text
              x={x(flip) + (flip > 0.7 ? -5 : 5)}
              y={base - 6}
              textAnchor={flip > 0.7 ? "end" : "start"}
              fill={RED}
              style={{ ...mono, fontWeight: 700 }}
            >
              flips at {flip.toFixed(2)}
            </text>
          </>
        )}
        <circle
          cx={x(weight)}
          cy={y(mean(weight))}
          r={5.5}
          fill={FG}
          stroke="var(--background)"
          strokeWidth={2}
        />
        {[0, 0.5, 1].map((v) => (
          <text
            key={v}
            x={x(v)}
            y={base + 15}
            textAnchor={v === 1 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {v}
          </text>
        ))}
        <text x={(left + right) / 2} y={base + 35} textAnchor="middle" fill={MUTED} style={ui}>
          worth of one old mission
        </text>
      </svg>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const s = Math.round(num(value.pass, 8, 0, 100));
  const f = Math.round(num(value.fail, 2, 0, 30));
  const priorMean = num(value.priorMean, 0.5, 0.1, 0.9);
  const priorWeight = Math.round(num(value.priorWeight, 2, 2, 100));
  const m = Math.round(num(value.missions, 10, 1, 20));
  const stock = Math.round(num(value.stock, 4, 0, 10));
  const w = num(value.transfer, 0, 0, 1);
  const suspect = num(value.suspect, 10, 0, 50) / 100;
  const guess = typeof value.guess === "string" ? value.guess : "";
  const lotOpen = value.lotOpen === true;

  const a0 = priorMean * priorWeight;
  const b0 = priorWeight - a0;
  const a = a0 + s + OLD_PASS * w;
  const b = b0 + f + OLD_FAIL * w;
  const mean = a / (a + b);
  const interval: [number, number] = [betaQuantile(0.05, a, b), betaQuantile(0.95, a, b)];
  const predictive = betaBinomial(m, a, b);
  const plug = binomial(m, mean);
  const expected = (m * b) / (a + b);

  const meanAt = (v: number) =>
    (a0 + s + OLD_PASS * v) / (priorWeight + s + f + (OLD_PASS + OLD_FAIL) * v);
  const crossing =
    (TARGET * (priorWeight + s + f) - a0 - s) / (OLD_PASS - TARGET * (OLD_PASS + OLD_FAIL));
  const flip = crossing > 0 && crossing <= 1 ? crossing : null;
  const release = mean >= TARGET - 1e-9;

  // Two-story lot model. Same test record, with one hidden cause shared by the lot.
  const logBad = s * Math.log(BAD_LOT_PASS) + f * Math.log(1 - BAD_LOT_PASS);
  const logGood = s * Math.log(GOOD_LOT_PASS) + f * Math.log(1 - GOOD_LOT_PASS);
  const bad = suspect === 0 ? 0 : 1 / (1 + ((1 - suspect) / suspect) * Math.exp(logGood - logBad));
  const lotMean = bad * BAD_LOT_PASS + (1 - bad) * GOOD_LOT_PASS;
  const badBars = binomial(m, BAD_LOT_PASS);
  const goodBars = binomial(m, GOOD_LOT_PASS);
  const lotBars = badBars.map((v, i) => bad * v + (1 - bad) * goodBars[i]);
  const lotPlug = binomial(m, lotMean);
  const isQuay = s === 8 && f === 2;
  const isLarch = s === 80 && f === 20;

  return (
    <div className="lab-stack">
      <p>
        One mission is a 30-minute reach-and-carry that ends with or without a motor stop. Set what
        you believed, add the test record, then predict missions nobody has run.
      </p>
      <div className="lab-row" role="group" aria-label="Supplier test record">
        <button type="button" aria-pressed={isQuay} onClick={() => onChange({ pass: 8, fail: 2 })}>
          Quay, 8 of 10
        </button>
        <button
          type="button"
          aria-pressed={isLarch}
          onClick={() => onChange({ pass: 80, fail: 20 })}
        >
          Larch, 80 of 100
        </button>
      </div>
      <div className="lab-grid">
        <Slider
          label="Passes"
          shown={String(s)}
          value={s}
          min={0}
          max={100}
          step={1}
          onChange={(v) => onChange({ pass: v })}
        />
        <Slider
          label="Failures"
          shown={String(f)}
          value={f}
          min={0}
          max={30}
          step={1}
          onChange={(v) => onChange({ fail: v })}
        />
        <Slider
          label="Prior mean"
          shown={priorMean.toFixed(2)}
          value={priorMean}
          min={0.1}
          max={0.9}
          step={0.05}
          onChange={(v) => onChange({ priorMean: Math.round(v * 100) / 100 })}
        />
        <Slider
          label="Prior weight"
          shown={`${priorWeight} missions`}
          value={priorWeight}
          min={2}
          max={100}
          step={1}
          onChange={(v) => onChange({ priorWeight: v })}
        />
      </div>
      <EvidenceBar prior={priorWeight} old={(OLD_PASS + OLD_FAIL) * w} fresh={s + f} />
      <Key
        items={[
          { name: `Prior Beta(${tidy(a0)}, ${tidy(b0)})`, color: MUTED, dash: "2 4" },
          { name: "Test record alone", color: RED, dash: "7 4" },
          { name: `Posterior Beta(${tidy(a)}, ${tidy(b)})`, color: TEAL },
        ]}
      />
      <BeliefChart prior={[a0, b0]} data={[s, f]} post={[a, b]} interval={interval} mean={mean} />
      <div className="lab-grid">
        <div className="lab-stat">
          <div>Next mission succeeds</div>
          <div className="lab-value">{mean.toFixed(3)}</div>
          <div className="lab-hint">
            {s + f > 0 ? `raw record says ${(s / (s + f)).toFixed(3)}` : "nothing tested yet"}
          </div>
        </div>
        <div className="lab-stat">
          <div>Middle 90% for p</div>
          <div className="lab-value">
            {interval[0].toFixed(2)}–{interval[1].toFixed(2)}
          </div>
          <div className="lab-hint">shaded, given this model and prior</div>
        </div>
      </div>
      <p className="lab-hint">
        The record’s curve is rescaled to area one so the shapes can be compared.
        {priorMean === 0.5 && priorWeight === 2 && w === 0
          ? " Your prior is flat, so the posterior sits exactly on top of it."
          : ""}
        {w > 0 ? ` Revision B is included at weight ${w.toFixed(2)}.` : ""}
      </p>

      <h3>What might the next {m} missions do?</h3>
      <p>Before you look, how likely is a run of {m} with no failure at all?</p>
      <div className="lab-row" role="group" aria-label="Predict the chance of a clean run">
        {(
          [
            ["a", "About 1%"],
            ["b", "About 6%"],
            ["c", "About 12%"],
            ["d", "About 25%"],
          ] as const
        ).map(([k, name]) => (
          <button
            key={k}
            type="button"
            aria-pressed={guess === k}
            onClick={() => onChange({ guess: k })}
          >
            {name}
          </button>
        ))}
      </div>
      {guess && (
        <>
          <div className="lab-grid">
            <Slider
              label="Future missions"
              shown={String(m)}
              value={m}
              min={1}
              max={20}
              step={1}
              onChange={(v) => onChange({ missions: v })}
            />
            <Slider
              label="Spares on the shelf"
              shown={String(stock)}
              value={stock}
              min={0}
              max={10}
              step={1}
              onChange={(v) => onChange({ stock: v })}
            />
          </div>
          <Key
            items={[
              { name: "Predictive, p uncertain", color: TEAL, block: true },
              { name: "More failures than spares", color: RED, block: true },
              { name: `Shortcut, p = ${mean.toFixed(3)} exactly`, color: FG },
            ]}
          />
          <FailureBars
            main={predictive}
            ghost={plug}
            stock={stock}
            label={`Predictive distribution of failures in ${m} missions. Expected ${expected.toFixed(2)}. No failures: ${pct(predictive[0])}. More than ${stock}: ${pct(above(predictive, stock))}.`}
          />
          <div className="lab-grid">
            <div className="lab-stat">
              <div>Expected failures</div>
              <div className="lab-value">{expected.toFixed(2)}</div>
              <div className="lab-hint">the shortcut agrees</div>
            </div>
            <div className="lab-stat">
              <div>Clean run</div>
              <div className="lab-value">{pct(predictive[0])}</div>
              <div className="lab-hint">shortcut says {pct(plug[0])}</div>
            </div>
            <div className="lab-stat">
              <div>More than {stock} fail</div>
              <div className="lab-value">{pct(above(predictive, stock))}</div>
              <div className="lab-hint">shortcut says {pct(above(plug, stock))}</div>
            </div>
          </div>
          <p role="status">
            <strong>
              {m === 1
                ? "For a single mission the two answers match. The gap appears when missions share the same unknown p."
                : "Both versions average the same number of failures. Not knowing p makes the perfect run and the terrible run more likely than the shortcut admits."}
            </strong>{" "}
            {priorWeight >= 30 && s + f < 30
              ? `Your prior outweighs the ${s + f} tested missions. Ask which old missions earned that weight.`
              : "Now raise the prior weight and see how little ten tests can say against it."}
          </p>
          <details>
            <summary>See the counts as a table</summary>
            <div className="lab-scroll">
              <table style={{ overflowWrap: "normal" }}>
                <thead>
                  <tr>
                    <th scope="col">Failures</th>
                    <th scope="col">Predictive</th>
                    <th scope="col">Shortcut</th>
                  </tr>
                </thead>
                <tbody>
                  {predictive.map((v, i) => (
                    <tr key={i}>
                      <th scope="row">{i}</th>
                      <td>{pct(v)}</td>
                      <td>{pct(plug[i])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}

      <h3>Counterfactual: borrow from the old gearbox</h3>
      <p>
        Revision B passed 45 missions and failed 5. Revision C has a redesigned gearbox. How many
        new missions is one old mission worth? The pilot rule asks for a mean of 0.80 or better.
      </p>
      <Slider
        label="Transfer weight"
        shown={w.toFixed(2)}
        value={w}
        min={0}
        max={1}
        step={0.02}
        onChange={(v) => onChange({ transfer: Math.round(v * 100) / 100 })}
      />
      <TransferChart mean={meanAt} weight={w} flip={flip} />
      <p role="status">
        <strong>
          {release ? "Meets the pilot rule" : "Misses the pilot rule"}, mean {mean.toFixed(3)}.
        </strong>{" "}
        {flip !== null
          ? `The answer flips at ${flip.toFixed(2)}, so the argument is whether an old mission deserves that much credit after the redesign.`
          : meanAt(0) >= TARGET
            ? "It passes even with no old data, so the transfer dispute can wait."
            : "No weight up to 1 rescues it."}{" "}
        This weight also feeds the charts above.
      </p>

      <h3>Complication: one crimp for the whole lot</h3>
      <p>
        Drop the Beta model for a moment. Suppose a lot is either sound, passing 98% of missions, or
        badly crimped, passing 60%. All the replacements come from the same reel.
      </p>
      <div>
        <button
          type="button"
          aria-expanded={lotOpen}
          onClick={() => onChange({ lotOpen: !lotOpen })}
        >
          {lotOpen ? "Hide the shared-lot model" : "Test the shared-lot model"}
        </button>
      </div>
      {lotOpen && (
        <>
          <div className="lab-grid">
            <Slider
              label="Chance of a bad lot before testing"
              shown={pct(suspect, 0)}
              value={Math.round(suspect * 100)}
              min={0}
              max={50}
              step={1}
              onChange={(v) => onChange({ suspect: v })}
            />
            <Slider
              label="Spares on the shelf"
              shown={String(stock)}
              value={stock}
              min={0}
              max={10}
              step={1}
              onChange={(v) => onChange({ stock: v })}
            />
          </div>
          <Key
            items={[
              { name: "Lot sound or bad together", color: TEAL, block: true },
              { name: "More failures than spares", color: RED, block: true },
              { name: "Same average, no shared cause", color: FG },
            ]}
          />
          <FailureBars
            main={lotBars}
            ghost={lotPlug}
            stock={stock}
            label={`Failures in ${m} missions from one lot. More than ${stock}: ${pct(above(lotBars, stock))}, against ${pct(above(lotPlug, stock))} with no shared cause.`}
          />
          <div className="lab-grid">
            <div className="lab-stat">
              <div>Lot is bad, after testing</div>
              <div className="lab-value">{pct(bad, 0)}</div>
              <div className="lab-hint">
                from {s} passes and {f} failures
              </div>
            </div>
            <div className="lab-stat">
              <div>Expected failures</div>
              <div className="lab-value">{(m * (1 - lotMean)).toFixed(2)}</div>
              <div className="lab-hint">same for both models</div>
            </div>
            <div className="lab-stat">
              <div>Shelf runs dry</div>
              <div className="lab-value">{pct(above(lotBars, stock), 0)}</div>
              <div className="lab-hint">{pct(above(lotPlug, stock), 0)} with no shared cause</div>
            </div>
          </div>
          <p>
            The mean demand is identical. In a bad lot, the failures arrive together and the
            replacements are suspect too.
          </p>
        </>
      )}
      <p className="lab-hint">
        Assumes missions are exchangeable and independent once p is fixed. No aging, motor-to-motor
        spread or change of duty. Suppliers, counts and the pilot rule are invented, and hours of
        running would need a rate model instead.
      </p>
    </div>
  );
}
