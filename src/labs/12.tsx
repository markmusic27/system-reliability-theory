"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { LabProps } from "@/lib/types";

const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";
const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const CHECK = { display: "flex", alignItems: "baseline", gap: 2 } as const;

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

const HORIZON = 1000;
const NEW_TASK = 500;
const FLEET = 12;
const BASE_A = 2;
const LIMIT_A = 3;
const USEFUL_H = 100;
const COST = { minute: 1, swap: 260, emergency: 200, inspectMin: 5, inspect: 2, shelf: 0.1 };

type Policy = "fail" | "age" | "calendar" | "condition";
type Rules = {
  threshold: number;
  spacing: number;
  lead: number;
  fit: number;
  interval: number;
  stocked: boolean;
  matched: boolean;
  heavy: boolean;
};
const POLICIES: { key: Policy; name: string }[] = [
  { key: "fail", name: "Run to failure" },
  { key: "age", name: "Age replacement" },
  { key: "calendar", name: "Fixed calendar" },
  { key: "condition", name: "Current alarm" },
];

/** Seeded uniform draw addressed by arm, index and purpose, so every policy meets the same luck. */
function draw(a: number, b: number, c: number) {
  let h =
    Math.imul(a + 1, 0x9e3779b1) ^ Math.imul(b + 7, 0x85ebca6b) ^ Math.imul(c + 13, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
const normal = (a: number, b: number, c: number) =>
  Math.sqrt(-2 * Math.log(1 - draw(a, b, c))) * Math.cos(2 * Math.PI * draw(a, b, c + 1));

/** Motor unit k on an arm. Most wear out with rising current. Some stop with no change in current. */
function motor(arm: number, k: number) {
  const life = Math.min(800, Math.max(130, 340 * Math.exp(0.35 * normal(arm, k, 1))));
  const sudden = draw(arm, k, 3) < 0.12;
  return { life, sudden, end: sudden ? life * (0.25 + 0.5 * draw(arm, k, 4)) : life };
}
const wearCurrent = (wear: number, life: number) =>
  BASE_A + (LIMIT_A - BASE_A) * Math.pow(wear / life, 3);

type Mark = { at: number; until: number; kind: "planned" | "failure" };
type Run = {
  marks: Mark[];
  readings: { t: number; amps: number; alarm: boolean }[];
  truth: (number | null)[];
  failures: number;
  silent: number;
  late: number;
  sudden: number;
  planned: number;
  early: number;
  alarms: number;
  useful: number;
  inspections: number;
  lostMin: number;
  cost: number;
};

/** One arm for 1,000 scheduled hours in one-hour steps. */
function replay(arm: number, policy: Policy, r: Rules): Run {
  const run: Run = {
    marks: [],
    readings: [],
    truth: [],
    failures: 0,
    silent: 0,
    late: 0,
    sudden: 0,
    planned: 0,
    early: 0,
    alarms: 0,
    useful: 0,
    inspections: 0,
    lostMin: 0,
    cost: 0,
  };
  const lead = r.stocked ? 0 : r.lead;
  let k = 0;
  let unit = motor(arm, 0);
  let wear = 0;
  let age = 0;
  let arrival: number | null = null;
  let downUntil = 0;
  const stop = (at: number, hours: number, kind: Mark["kind"]) => {
    downUntil = at + hours;
    run.marks.push({ at, until: Math.min(HORIZON, downUntil), kind });
    arrival = null;
    wear = 0;
    age = 0;
    unit = motor(arm, ++k);
  };
  for (let t = 1; t <= HORIZON; t++) {
    if (t <= downUntil) {
      run.lostMin += 60;
      run.truth.push(null);
      continue;
    }
    const speed = r.heavy && t > NEW_TASK ? 1.5 : 1;
    wear += speed;
    age++;
    run.truth.push(wearCurrent(Math.min(wear, unit.life), unit.life));
    if (wear >= unit.end) {
      run.failures++;
      if (unit.sudden) run.sudden++;
      if (arrival === null) run.silent++;
      else run.late++;
      stop(t, (arrival === null ? lead : Math.max(0, arrival - t)) + r.fit, "failure");
      continue;
    }
    const left = (unit.end - wear) / speed;
    const swap = () => {
      run.planned++;
      if (left >= USEFUL_H) run.early++;
      stop(t, r.fit, "planned");
    };
    if (
      (policy === "age" && age >= r.interval) ||
      (policy === "calendar" && t % r.interval === 0)
    ) {
      swap();
      continue;
    }
    if (policy !== "condition") continue;
    if (arrival !== null) {
      if (t >= arrival) swap();
      continue;
    }
    if (t % r.spacing === 0) {
      run.inspections++;
      run.lostMin += COST.inspectMin;
      const load = r.matched
        ? 0
        : 0.7 * (draw(arm, t, 7) - 0.5) + (r.heavy && t > NEW_TASK ? 0.4 : 0);
      const amps = wearCurrent(wear, unit.life) + 0.06 * normal(arm, t, 5) + load;
      const alarm = amps > r.threshold;
      run.readings.push({ t, amps, alarm });
      if (alarm) {
        run.alarms++;
        if (left < USEFUL_H) run.useful++;
        arrival = t + lead;
        if (lead === 0) swap();
      }
    }
  }
  run.cost =
    run.lostMin * COST.minute +
    (run.planned + run.failures) * COST.swap +
    run.failures * COST.emergency +
    run.inspections * COST.inspect +
    (r.stocked ? COST.shelf * HORIZON : 0);
  return run;
}

function score(first: number, policy: Policy, r: Rules) {
  const total = {
    failures: 0,
    silent: 0,
    late: 0,
    sudden: 0,
    planned: 0,
    early: 0,
    alarms: 0,
    useful: 0,
    lostMin: 0,
    cost: 0,
  };
  for (let i = 0; i < FLEET; i++) {
    const run = replay(first + i, policy, r);
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += run[key];
  }
  return { ...total, perHour: total.cost / (FLEET * HORIZON) };
}

const whole = (v: number) => Math.round(v).toLocaleString("en-US");
const THRESHOLDS = Array.from({ length: 19 }, (_, i) => Math.round((2.05 + i * 0.05) * 100) / 100);

function Race({
  warning,
  lead,
  fit,
  stocked,
}: {
  warning: number;
  lead: number;
  fit: number;
  stocked: boolean;
}) {
  const [ref, w] = useWidth();
  const h = 176;
  const left = 4;
  const right = w - 8;
  const max = Math.max(warning, lead + fit) * 1.12 + 1;
  const x = (t: number) => left + (t / max) * (right - left);
  const step = max > 120 ? 48 : max > 60 ? 24 : max > 30 ? 12 : 6;
  const rows = [
    { name: "Order the part", wait: lead, on: !stocked },
    { name: "Use a stocked spare", wait: 0, on: stocked },
  ];
  const flipLabel = x(warning) > right - 60;
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`The motor fails ${warning} hours after the alarm. Ordering finishes at hour ${lead + fit}. A stocked spare finishes at hour ${fit}.`}
      >
        <rect
          x={x(warning)}
          y={20}
          width={Math.max(0, right - x(warning))}
          height={124}
          fill={RED}
          fillOpacity={0.09}
        />
        {Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step).map((t) => (
          <text
            key={t}
            x={x(t)}
            y={158}
            textAnchor={t === 0 ? "start" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {t}
          </text>
        ))}
        {rows.map((r, i) => {
          const y = 28 + i * 60;
          const wide = x(r.wait) - x(0) > 62;
          return (
            <g key={r.name}>
              <text x={left} y={y + 9} fill={FG} style={{ ...ui, fontWeight: r.on ? 700 : 400 }}>
                {r.name}
              </text>
              {r.wait > 0 && (
                <rect
                  x={x(0)}
                  y={y + 16}
                  width={x(r.wait) - x(0)}
                  height={24}
                  fill={MUTED}
                  fillOpacity={0.22}
                />
              )}
              {r.wait > 0 && wide && (
                <text x={x(0) + 7} y={y + 32} fill={FG} style={ui}>
                  {x(warning) - x(0) > 72 || warning >= r.wait ? "in transit" : ""}
                </text>
              )}
              <rect
                x={x(r.wait)}
                y={y + 16}
                width={Math.max(2, x(r.wait + fit) - x(r.wait))}
                height={24}
                fill={TEAL}
                fillOpacity={r.on ? 1 : 0.45}
              />
              <text
                x={x(r.wait + fit) + 5}
                y={y + 32}
                fill={TEAL}
                stroke="var(--background)"
                strokeWidth={3}
                paintOrder="stroke"
                style={ui}
                textAnchor="start"
              >
                {x(r.wait + fit) > right - 30 ? "" : "fit"}
              </text>
            </g>
          );
        })}
        <line x1={x(warning)} x2={x(warning)} y1={20} y2={144} stroke={RED} strokeWidth={2} />
        <text
          x={x(warning) + (flipLabel ? -4 : 0)}
          y={14}
          textAnchor={flipLabel ? "end" : x(warning) < 34 ? "start" : "middle"}
          fill={RED}
          style={{ ...ui, fontWeight: 600 }}
        >
          motor fails
        </text>
        <text x={(left + right) / 2} y={173} textAnchor="middle" fill={MUTED} style={ui}>
          hours after the alarm
        </text>
      </svg>
    </div>
  );
}

function ArmTrace({ arm, rules }: { arm: number; rules: Rules }) {
  const [ref, w] = useWidth();
  const runs = POLICIES.map((p) => ({ ...p, run: replay(arm, p.key, rules) }));
  const alarm = runs[3].run;
  const h = 392;
  const left = 34;
  const right = w - 10;
  const top = 24;
  const base = 178;
  const lo = 1.6;
  const hi = 3.6;
  const x = (t: number) => left + (t / HORIZON) * (right - left);
  const y = (a: number) => base - ((Math.min(hi, Math.max(lo, a)) - lo) / (hi - lo)) * (base - top);
  const truth = alarm.truth
    .map((v, i) =>
      v === null
        ? ""
        : `${i > 0 && alarm.truth[i - 1] !== null ? "L" : "M"}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`,
    )
    .join("");
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Arm ${arm + 1} over ${HORIZON} scheduled hours. ${runs.map((r) => `${r.name}: ${r.run.failures} failures, ${r.run.planned} planned swaps, ${whole(r.run.lostMin)} minutes lost`).join(". ")}.`}
      >
        <text x={left} y={13} fill={FG} style={ui}>
          Motor current, A
        </text>
        <text x={right} y={13} textAnchor="end" fill={FG} style={ui}>
          dashed: alarm at {rules.threshold.toFixed(2)}
        </text>
        {rules.heavy && (
          <rect
            x={x(NEW_TASK)}
            y={top}
            width={right - x(NEW_TASK)}
            height={base - top}
            fill="var(--secondary)"
          />
        )}
        {rules.heavy && (
          <text x={right - 4} y={base - 7} textAnchor="end" fill={MUTED} style={ui}>
            heavier task
          </text>
        )}
        {[2, 2.5, 3, 3.5].map((a) => (
          <g key={a}>
            <line x1={left} x2={right} y1={y(a)} y2={y(a)} stroke={LINE} />
            <text x={left - 5} y={y(a) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {a.toFixed(1)}
            </text>
          </g>
        ))}
        <path d={truth} fill="none" stroke={MUTED} strokeWidth={2} />
        <text
          x={left + 4}
          y={y(LIMIT_A) - 5}
          fill={RED}
          stroke="var(--background)"
          strokeWidth={4}
          paintOrder="stroke"
          style={ui}
        >
          worn out at {LIMIT_A.toFixed(1)}
        </text>
        <line
          x1={left}
          x2={right}
          y1={y(rules.threshold)}
          y2={y(rules.threshold)}
          stroke={FG}
          strokeWidth={1.5}
          strokeDasharray="6 4"
        />
        {alarm.readings.map((r) => (
          <circle
            key={r.t}
            cx={x(r.t)}
            cy={y(r.amps)}
            r={r.alarm ? 5 : 2.2}
            fill={r.alarm ? "var(--background)" : TEAL}
            stroke={TEAL}
            strokeWidth={r.alarm ? 2.5 : 0}
          />
        ))}
        {runs.map((r, i) => {
          const yy = 212 + i * 38;
          return (
            <g key={r.key}>
              <text x={left} y={yy - 3} fill={FG} style={ui}>
                {r.name}
              </text>
              <rect
                x={left}
                y={yy + 3}
                width={right - left}
                height={11}
                fill={TEAL}
                fillOpacity={0.22}
              />
              {r.run.marks.map((m) => {
                const bad = m.kind === "failure";
                return (
                  <rect
                    key={m.at}
                    x={Math.min(right - 3, x(m.at))}
                    y={yy + (bad ? 0 : 3)}
                    width={Math.max(3, x(m.until) - x(m.at))}
                    height={bad ? 17 : 11}
                    fill={bad ? RED : TEAL}
                  />
                );
              })}
            </g>
          );
        })}
        {[0, 250, 500, 750, 1000].map((t) => (
          <text
            key={t}
            x={x(t)}
            y={361}
            textAnchor={t === 0 ? "start" : t === 1000 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {t}
          </text>
        ))}
        <text x={(left + right) / 2} y={382} textAnchor="middle" fill={MUTED} style={ui}>
          scheduled hour
        </text>
      </svg>
    </div>
  );
}

function Sweep({
  lines,
  threshold,
  bench,
}: {
  lines: { name: string; costs: number[]; main: boolean }[];
  threshold: number;
  bench: number;
}) {
  const [ref, w] = useWidth();
  const h = 220;
  const left = 38;
  const right = w - 12;
  const top = 14;
  const base = 172;
  const all = [...lines.flatMap((l) => l.costs), bench];
  // Very low lines can cost far more than anything worth choosing, so the curve may leave the top.
  const max = Math.max(Math.ceil(bench), Math.min(6, Math.ceil(Math.max(...all))));
  const x = (a: number) => left + ((a - 2) / 1) * (right - left);
  const y = (v: number) => base - (v / max) * (base - top);
  const near = THRESHOLDS.reduce(
    (b, a, i) => (Math.abs(a - threshold) < Math.abs(THRESHOLDS[b] - threshold) ? i : b),
    0,
  );
  const main = lines.find((l) => l.main) ?? lines[0];
  return (
    <div style={{ minWidth: 0 }}>
      <div className="lab-row" style={{ gap: 14 }}>
        {[
          ...lines.map((l) => ({
            name: l.name,
            color: l.main ? TEAL : FG,
            dash: l.main ? undefined : "6 4",
          })),
          { name: "Age replacement", color: MUTED, dash: "2 4" },
        ].map((l) => (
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
          aria-label={`Cost per scheduled hour against alarm threshold. ${lines.map((l) => `${l.name}: ${l.costs[near].toFixed(2)} at ${THRESHOLDS[near].toFixed(2)} amps, lowest ${Math.min(...l.costs).toFixed(2)} at ${THRESHOLDS[l.costs.indexOf(Math.min(...l.costs))].toFixed(2)} amps`).join(". ")}.`}
        >
          {[0, max / 2, max].map((v) => (
            <g key={v}>
              <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
              <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
                {v.toFixed(1)}
              </text>
            </g>
          ))}
          {[2, 2.25, 2.5, 2.75, 3].map((a) => (
            <text
              key={a}
              x={x(a)}
              y={base + 16}
              textAnchor={a === 3 ? "end" : "middle"}
              fill={MUTED}
              style={mono}
            >
              {a.toFixed(2)}
            </text>
          ))}
          <text x={(left + right) / 2} y={base + 38} textAnchor="middle" fill={MUTED} style={ui}>
            alarm threshold, A (cost points per hour)
          </text>
          <line
            x1={left}
            x2={right}
            y1={y(bench)}
            y2={y(bench)}
            stroke={MUTED}
            strokeWidth={2.5}
            strokeDasharray="2 4"
          />
          <line
            x1={x(threshold)}
            x2={x(threshold)}
            y1={top}
            y2={base}
            stroke={FG}
            strokeDasharray="3 3"
          />
          {lines.map((l) => (
            <path
              key={l.name}
              fill="none"
              stroke={l.main ? TEAL : FG}
              strokeWidth={2.5}
              strokeDasharray={l.main ? undefined : "6 4"}
              d={l.costs
                .map((v, i) =>
                  v > max
                    ? ""
                    : `${i && l.costs[i - 1] <= max ? "L" : "M"}${x(THRESHOLDS[i]).toFixed(1)},${y(v).toFixed(1)}`,
                )
                .join("")}
            />
          ))}
          <circle
            cx={x(THRESHOLDS[near])}
            cy={y(Math.min(max, main.costs[near]))}
            r={5}
            fill={TEAL}
            stroke="var(--background)"
            strokeWidth={2}
          />
        </svg>
      </div>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const warning = Math.round(num(value.warning, 12, 1, 96));
  const threshold = num(value.threshold, 2.7, THRESHOLDS[0], THRESHOLDS[THRESHOLDS.length - 1]);
  const spacing = Math.round(num(value.spacing, 24, 4, 96));
  const lead = Math.round(num(value.lead, 24, 0, 96));
  const fit = Math.round(num(value.fit, 2, 1, 8));
  const interval = Math.round(num(value.interval, 200, 80, 500));
  const stocked = value.stocked === true;
  const matched = value.matched !== false;
  const heavy = value.heavy === true;
  const held = value.held === true;
  const arm = Math.round(num(value.arm, 0, 0, FLEET - 1));
  const bet = POLICIES.find((p) => p.key === value.bet)?.key ?? null;

  const rules = useMemo<Rules>(
    () => ({ threshold, spacing, lead, fit, interval, stocked, matched, heavy }),
    [threshold, spacing, lead, fit, interval, stocked, matched, heavy],
  );
  const first = held ? FLEET : 0;
  const board = useMemo(
    () => POLICIES.map((p) => ({ ...p, s: score(first, p.key, rules) })),
    [first, rules],
  );
  const sweeps = useMemo(
    () =>
      [0, FLEET].map((from) =>
        THRESHOLDS.map((t) => score(from, "condition", { ...rules, threshold: t }).perHour),
      ),
    [rules],
  );

  const wait = stocked ? 0 : lead;
  const need = wait + fit;
  const outage = Math.max(fit, need - warning);
  const best = board.reduce((a, b) => (b.s.perHour < a.s.perHour ? b : a));
  const cond = board[3].s;
  const picked = board.find((p) => p.key === bet)?.s.perHour.toFixed(2);
  const h = (v: number) => `${v} h`;

  return (
    <div className="lab-stack">
      <h3>First, one alarm</h3>
      <p>
        Motor current crosses the line, and the motor fails {h(warning)} later. Can anyone finish a
        replacement in that time?
      </p>
      <div className="lab-grid">
        <Slider
          label="Warning before failure"
          shown={h(warning)}
          value={warning}
          min={1}
          max={96}
          step={1}
          onChange={(v) => onChange({ warning: v })}
        />
        <Slider
          label="Parts lead time"
          shown={h(lead)}
          value={lead}
          min={0}
          max={96}
          step={1}
          onChange={(v) => onChange({ lead: v })}
        />
        <Slider
          label="Time to fit and validate"
          shown={h(fit)}
          value={fit}
          min={1}
          max={8}
          step={1}
          onChange={(v) => onChange({ fit: v })}
        />
      </div>
      <Choice
        label="After an alarm"
        value={stocked ? "spare" : "order"}
        options={[
          ["order", "Order the part"],
          ["spare", "Use a stocked spare"],
        ]}
        onChange={(v) => onChange({ stocked: v === "spare" })}
      />
      <Race warning={warning} lead={lead} fit={fit} stocked={stocked} />
      <div className="lab-grid">
        <Stat label="Warning available" value={h(warning)} />
        <Stat
          label="Response needed"
          value={h(need)}
          hint={`${h(wait)} for the part, ${h(fit)} to fit`}
        />
        <Stat
          label="Rig down for"
          value={h(outage)}
          hint={
            need <= warning
              ? "a planned swap"
              : wait <= warning
                ? "the swap itself runs past the predicted failure time"
                : "after the failure"
          }
        />
      </div>
      <p role="status">
        <strong>
          {need <= warning
            ? `The swap can finish ${h(warning - need)} before the failure. This alarm supports an action.`
            : wait <= warning
              ? "The part is there in time, but the job must stop the rig before the motor does."
              : `The part arrives ${h(wait - warning)} after the failure. The alarm was right and still too late to prevent it.`}
        </strong>
      </p>

      <h3>Now, twelve arms for 1,000 hours</h3>
      <p>
        A sound shoulder motor draws {BASE_A.toFixed(1)} A on the reference motion, and a worn one
        stops at {LIMIT_A.toFixed(1)} A. Your line at {`${threshold.toFixed(2)}\u00a0A`} is an
        excess of {Math.round(100 * (threshold / BASE_A - 1))}%. A few motors stop without any
        warning. All four policies face the same hidden motor lives.
      </p>
      <div className="lab-grid">
        <Slider
          label="Alarm threshold"
          shown={`${threshold.toFixed(2)} A`}
          value={threshold}
          min={THRESHOLDS[0]}
          max={THRESHOLDS[THRESHOLDS.length - 1]}
          step={0.05}
          onChange={(v) => onChange({ threshold: Math.round(v * 100) / 100 })}
        />
        <Slider
          label="Inspect every"
          shown={h(spacing)}
          value={spacing}
          min={4}
          max={96}
          step={4}
          onChange={(v) => onChange({ spacing: v })}
        />
        <Slider
          label="Age and calendar interval"
          shown={h(interval)}
          value={interval}
          min={80}
          max={500}
          step={20}
          onChange={(v) => onChange({ interval: v })}
        />
      </div>
      <div className="lab-grid">
        <label style={CHECK}>
          <input
            type="checkbox"
            checked={matched}
            onChange={(e) => onChange({ matched: e.target.checked })}
          />
          <span>Measure on a matched motion, with the same payload, pose, speed and warm-up</span>
        </label>
        <label style={CHECK}>
          <input
            type="checkbox"
            checked={heavy}
            onChange={(e) => onChange({ heavy: e.target.checked })}
          />
          <span>A heavier task starts at hour {NEW_TASK} and wears motors 1.5 times as fast</span>
        </label>
      </div>
      <label>
        Show arm{" "}
        <select value={arm} onChange={(e) => onChange({ arm: Number(e.target.value) })}>
          {Array.from({ length: FLEET }, (_, i) => (
            <option key={i} value={i}>
              {first + i + 1}
            </option>
          ))}
        </select>
      </label>
      <ArmTrace arm={first + arm} rules={rules} />
      <p className="lab-hint">
        The upper trace follows the alarm policy. Gray is the motor’s true current on the reference
        motion. Dots are what an inspection reads, and a ring is an alarm. In the strips, short teal
        blocks are planned swaps and tall red blocks are failures, as wide as the outage.
      </p>

      <Choice
        label="Which policy will cost least across all twelve arms?"
        value={bet}
        options={POLICIES.map((p) => [p.key, p.name] as const)}
        onChange={(v) => onChange({ bet: v })}
      />
      {bet && (
        <>
          <p role="status">
            <strong>
              {best.name} is cheapest at {best.s.perHour.toFixed(2)} points per scheduled hour.{" "}
              {bet === best.key
                ? "You called it."
                : picked === best.s.perHour.toFixed(2)
                  ? "Your pick ties it to two decimals."
                  : `Your pick costs ${picked}.`}
            </strong>
          </p>
          <div className="lab-scroll">
            <table style={{ minWidth: 580 }}>
              <thead>
                <tr>
                  <th scope="col">Policy</th>
                  <th scope="col">Failures</th>
                  <th scope="col">Planned swaps</th>
                  <th scope="col">Unnecessary</th>
                  <th scope="col">Minutes lost</th>
                  <th scope="col">Cost per h</th>
                </tr>
              </thead>
              <tbody>
                {board.map((p) => (
                  <tr key={p.key}>
                    <th scope="row">{p.name}</th>
                    <td>{p.s.failures}</td>
                    <td>{p.s.planned}</td>
                    <td>{p.s.early}</td>
                    <td>{whole(p.s.lostMin)}</td>
                    <td>
                      {p.key === best.key ? (
                        <strong>{p.s.perHour.toFixed(2)}</strong>
                      ) : (
                        p.s.perHour.toFixed(2)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="lab-grid">
            <Stat
              label="Failures with no alarm"
              value={`${cond.silent}`}
              hint={`alarm policy, ${cond.sudden} of ${cond.failures} failures were sudden`}
            />
            <Stat
              label="Alarm came too late"
              value={`${cond.late}`}
              hint="failed while the part was in transit"
            />
            <Stat
              label="Useful alarms"
              value={cond.alarms ? `${cond.useful}/${cond.alarms}` : "none"}
              hint={`motor had under ${USEFUL_H} h left`}
            />
          </div>

          <h3>Where should the line sit?</h3>
          <p>
            A lower line catches more trouble and raises more false alarms. Find the cheapest
            threshold, then check it on arms you did not tune on.
          </p>
          <Choice
            label="Score these arms"
            value={held ? "held" : "tune"}
            options={[
              ["tune", "Tuning, arms 1–12"],
              ["held", "Held out, arms 13–24"],
            ]}
            onChange={(v) => onChange({ held: v === "held" })}
          />
          <Sweep
            threshold={threshold}
            bench={board[1].s.perHour}
            lines={[
              { name: "Tuning arms", costs: sweeps[0], main: !held },
              { name: "Held-out arms", costs: sweeps[1], main: held },
            ]}
          />
          <p>
            {!matched && heavy
              ? "The heavier payload lifts every reading after hour 500. The alarm now reports the task as well as the motor."
              : !matched
                ? "Unmatched motions move the current by themselves. Some alarms are only load."
                : heavy
                  ? "The reference motion still reads the motor alone. Faster wear leaves fewer hours between the alarm and the failure, so recheck the threshold."
                  : "Stock the spare above and look again. The best line depends on how long you need to act."}
          </p>
        </>
      )}
      <p className="lab-hint">
        Assumptions: lead time counts in scheduled hours and planned swaps are ordered ahead. In
        invented points, each lost minute costs {COST.minute}, a swap {COST.swap}, a failure{" "}
        {COST.emergency} more, an inspection {COST.inspectMin} min plus {COST.inspect}, and a
        stocked spare {COST.shelf} per arm-hour. A swap is unnecessary if the motor had {USEFUL_H} h
        or more left.
      </p>
    </div>
  );
}
