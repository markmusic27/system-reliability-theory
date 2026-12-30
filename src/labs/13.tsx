"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const HORIZON = 120; // days drawn
const YEAR_H = 8640; // 360-day teaching year, as in the lesson
const INTERVALS = [5, 10, 15, 20, 30, 40, 45, 60];
const RATES = [0.5, 1, 2, 5, 10, 20, 50, 100, 200]; // dangerous undetected faults per 100,000 h
const DEMANDS_PER_YEAR = 0.4;
const HISTORIES = 1000;
const SPEED_LIMIT = 1.0;

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const whole = (v: number) => Math.round(v).toLocaleString("en-US");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const pfdText = (v: number) => (v >= 0.1 ? v.toFixed(3) : v >= 0.001 ? v.toFixed(4) : v.toFixed(6));

/** Exact mean of 1 - exp(-λt) over one interval of h hours. */
const exactPfd = (perHour: number, h: number) => {
  const x = perHour * h;
  return 1 + Math.expm1(-x) / x;
};
/** Midpoint average of an unavailability that repeats within one year. */
function yearAverage(fn: (h: number) => number) {
  const n = 4320;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += fn(((i + 0.5) * YEAR_H) / n);
  return sum / n;
}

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
/** Demand days for one simulated history, drawn without looking at the fault. */
function demandDays(seed: number) {
  const rand = mulberry32(seed * 7919 + 13);
  const days: number[] = [];
  let t = 0;
  while (true) {
    t += (-Math.log(1 - rand()) * 360) / DEMANDS_PER_YEAR;
    if (t >= HORIZON) return days;
    days.push(t);
  }
}
const ALL_DEMANDS = Array.from({ length: HISTORIES }, (_, i) => demandDays(i + 1));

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
const halo = {
  paintOrder: "stroke",
  stroke: "var(--background)",
  strokeWidth: 4,
  strokeLinejoin: "round",
} as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";

function Timeline({
  fault,
  found,
  interval,
  demands,
  revealed,
}: {
  fault: number;
  found: number;
  interval: number;
  demands: number[];
  revealed: boolean;
}) {
  const [ref, w] = useWidth();
  const left = 8;
  const right = w - 12;
  const x = (d: number) => left + (d / HORIZON) * (right - left);
  const tests: number[] = [];
  for (let d = interval; d <= HORIZON; d += interval) tests.push(d);
  const lastGood = found - interval;
  const mid = (x(fault) + x(found)) / 2;
  const h = 250;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`120 day timeline with a proof test every ${interval} days. Production uptime stays at 100 percent. The test on day ${found} fails after a good start on day ${lastGood}. ${revealed ? `The fault struck on day ${fault}, ${found - fault} days before that test. ${demands.length ? `Demands arrived on days ${demands.map((d) => Math.floor(d)).join(", ")}.` : "No demand arrived."}` : "The fault day is not known."}`}
      >
        <text x={left} y={14} fill={FG} style={ui}>
          Production, as the dashboard sees it
        </text>
        <rect x={x(0)} y={21} width={x(HORIZON) - x(0)} height={14} fill={TEAL} fillOpacity={0.3} />
        <text x={left + 5} y={32} fill={FG} style={mono}>
          100% uptime
        </text>

        <text x={left} y={62} fill={FG} style={ui}>
          Proof tests
        </text>
        <line x1={x(0)} x2={x(HORIZON)} y1={80} y2={80} stroke={LINE} />
        {tests.map((d) =>
          d === found ? (
            <g key={d} stroke={RED} strokeWidth={2.5}>
              <path d={`M${x(d) - 5},75l10,10m0,-10l-10,10`} />
            </g>
          ) : (
            <circle key={d} cx={x(d)} cy={80} r={3.5} fill={TEAL} />
          ),
        )}
        <text
          x={found > 60 ? x(found) - 9 : Math.max(x(found) + 9, 82)}
          y={70}
          textAnchor={found > 60 ? "end" : "start"}
          fill={RED}
          style={{ ...mono, fontWeight: 700 }}
        >
          fails, day {found}
        </text>

        <text x={left} y={112} fill={FG} style={ui}>
          {revealed ? "Stop channel, the truth" : "Stop channel, what the crew can say"}
        </text>
        <rect
          x={x(0)}
          y={119}
          width={x(HORIZON) - x(0)}
          height={30}
          fill={TEAL}
          fillOpacity={0.3}
        />
        {revealed ? (
          <>
            <rect
              x={x(fault)}
              y={119}
              width={Math.max(1, x(found) - x(fault))}
              height={30}
              fill={RED}
            />
            <line x1={x(fault)} x2={x(fault)} y1={113} y2={155} stroke={FG} strokeWidth={2} />
            <text
              x={Math.min(Math.max(mid, 62), w - 62)}
              y={167}
              textAnchor="middle"
              fill={RED}
              style={{ ...mono, fontWeight: 700 }}
            >
              dead {plural(found - fault, "day")}
            </text>
          </>
        ) : (
          <>
            <rect
              x={x(lastGood)}
              y={119}
              width={x(found) - x(lastGood)}
              height={30}
              fill="var(--danger-bg)"
              stroke={RED}
              strokeDasharray="4 3"
            />
            <text
              x={(x(lastGood) + x(found)) / 2}
              y={139}
              textAnchor="middle"
              fill={RED}
              style={{ ...mono, fontWeight: 700 }}
            >
              ?
            </text>
            <text
              x={Math.min(Math.max((x(lastGood) + x(found)) / 2, 90), w - 90)}
              y={167}
              textAnchor="middle"
              fill={RED}
              style={mono}
            >
              died somewhere in here
            </text>
          </>
        )}

        <text x={left} y={192} fill={FG} style={ui}>
          Overspeed demands
          {revealed && demands.length === 0 ? ", none in this history" : revealed ? "" : ", hidden"}
        </text>
        <line x1={x(0)} x2={x(HORIZON)} y1={212} y2={212} stroke={LINE} />
        {revealed &&
          demands.map((d) => {
            const dead = d >= fault && d < found;
            return (
              <path
                key={d}
                d={`M${x(d)},203l6,9l-6,9l-6,-9z`}
                fill={dead ? RED : "var(--background)"}
                stroke={dead ? RED : FG}
                strokeWidth={1.5}
              />
            );
          })}
        {[0, 30, 60, 90, 120].map((d) => (
          <text
            key={d}
            x={x(d)}
            y={242}
            textAnchor={d === 0 ? "start" : d === HORIZON ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {d === 0 ? "day 0" : d}
          </text>
        ))}
      </svg>
    </div>
  );
}

function Sawtooth({ perHour, days, compare }: { perHour: number; days: number; compare: boolean }) {
  const [ref, w] = useWidth();
  const h = 238;
  const top = 26;
  const base = 190;
  const left = 46;
  const right = w - 8;
  const at = (day: number, t: number) =>
    1 - Math.exp(-perHour * 24 * (day - Math.floor(day / t) * t));
  const peak = 1 - Math.exp(-perHour * 24 * days * 2);
  const max = peak * 1.08;
  const x = (d: number) => left + (d / HORIZON) * (right - left);
  const y = (v: number) => base - (v / max) * (base - top);
  const tooth = (t: number) => {
    let d = "";
    for (let s = 0; s < HORIZON; s += t) {
      const end = Math.min(s + t, HORIZON);
      for (let i = 0; i <= 16; i++) {
        const day = s + ((end - s) * i) / 16;
        const v = i === 16 ? 1 - Math.exp(-perHour * 24 * (end - s)) : at(day, t);
        d += `${s === 0 && i === 0 ? "M" : "L"}${x(day).toFixed(1)},${y(v).toFixed(1)}`;
      }
      if (end < HORIZON) d += `L${x(end).toFixed(1)},${y(0)}`;
    }
    return d;
  };
  const a1 = exactPfd(perHour, days * 24);
  const a2 = exactPfd(perHour, days * 48);
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Chance the stop is dead rises after each test and returns to zero. With tests every ${days} days it averages ${pfdText(a1)}.${compare ? ` With tests every ${days * 2} days it averages ${pfdText(a2)}.` : ""}`}
      >
        <text x={2} y={14} fill={FG} style={ui}>
          Chance the stop is dead right now
        </text>
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={left} x2={right} y1={y(peak * f)} y2={y(peak * f)} stroke={LINE} />
            <text x={left - 5} y={y(peak * f) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {(peak * f * 100).toFixed(peak < 0.1 ? 1 : 0)}%
            </text>
          </g>
        ))}
        {compare && (
          <>
            <path
              d={tooth(days * 2)}
              fill="none"
              stroke={RED}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
            <line x1={left} x2={right} y1={y(a2)} y2={y(a2)} stroke={RED} strokeWidth={1.2} />
            <text
              x={left + 5}
              y={y(a2) - 5}
              fill={RED}
              style={{ ...mono, ...halo, fontWeight: 700 }}
            >
              average, {days * 2} d
            </text>
          </>
        )}
        <path
          d={`${tooth(days)}L${x(HORIZON)},${base}L${left},${base}Z`}
          fill={TEAL}
          fillOpacity={0.16}
        />
        <path d={tooth(days)} fill="none" stroke={TEAL} strokeWidth={2.5} />
        <line x1={left} x2={right} y1={y(a1)} y2={y(a1)} stroke={TEAL} strokeWidth={1.2} />
        <text
          x={right - 3}
          y={y(a1) - 5}
          textAnchor="end"
          fill={FG}
          style={{ ...mono, ...halo, fontWeight: 700 }}
        >
          average, {days} d
        </text>
        {[0, 60, 120].map((d) => (
          <text
            key={d}
            x={x(d)}
            y={base + 16}
            textAnchor={d === 0 ? "start" : d === 120 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {d}
          </text>
        ))}
        <text x={(left + right) / 2} y={base + 36} textAnchor="middle" fill={MUTED} style={ui}>
          calendar day, with resets at each test
        </text>
      </svg>
    </div>
  );
}

function ShortcutChart({ load }: { load: number }) {
  const [ref, w] = useWidth();
  const h = 200;
  const top = 24;
  const base = 158;
  const left = 38;
  const right = w - 12;
  const X = 3;
  const x = (v: number) => left + (v / X) * (right - left);
  const y = (v: number) => base - (v / 1.5) * (base - top);
  const exact = Array.from({ length: 61 }, (_, i) => {
    const v = 0.0001 + (i / 60) * (X - 0.0001);
    return `${i ? "L" : "M"}${x(v).toFixed(1)},${y(exactPfd(1, v)).toFixed(1)}`;
  }).join("");
  const inside = load <= X;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`The λτ over 2 shortcut against the exact average. At λτ of ${load.toFixed(3)} the shortcut gives ${pfdText(load / 2)} and the exact value is ${pfdText(exactPfd(1, load))}.`}
      >
        <text x={2} y={13} fill={FG} style={ui}>
          Average unavailability
        </text>
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
            <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {v}
            </text>
          </g>
        ))}
        <line
          x1={x(0)}
          y1={y(0)}
          x2={x(X)}
          y2={y(1.5)}
          stroke={RED}
          strokeWidth={2}
          strokeDasharray="6 4"
        />
        <path d={exact} fill="none" stroke={TEAL} strokeWidth={2.5} />
        <text x={x(1.95)} y={y(1.08)} textAnchor="end" fill={RED} style={mono}>
          shortcut λτ/2
        </text>
        <text x={right} y={y(0.5) + 1} textAnchor="end" fill={FG} style={mono}>
          exact
        </text>
        {inside && (
          <circle
            cx={x(load)}
            cy={y(exactPfd(1, load))}
            r={5}
            fill={TEAL}
            stroke="var(--background)"
            strokeWidth={2}
          />
        )}
        {[0, 1, 2, 3].map((v) => (
          <text key={v} x={x(v)} y={base + 15} textAnchor="middle" fill={MUTED} style={mono}>
            {v}
          </text>
        ))}
        <text x={(left + right) / 2} y={base + 34} textAnchor="middle" fill={MUTED} style={ui}>
          λτ, expected faults per interval
        </text>
      </svg>
    </div>
  );
}

function Wiring({ own, frozen }: { own: boolean; frozen: boolean }) {
  const [ref, w] = useWidth();
  const h = 246;
  const trueSpeed = frozen ? 1.6 : 0.4;
  const message = 0.4;
  const monitor = own ? trueSpeed : message;
  const trips = monitor > SPEED_LIMIT;
  const bw = Math.min(150, (w - 20) / 2);
  const lx = 1;
  const rx = w - bw - 1;
  const node = (
    x: number,
    y: number,
    title: string,
    reading: string,
    bad: boolean,
    strong = false,
  ) => (
    <g>
      <rect
        x={x}
        y={y}
        width={bw}
        height={50}
        fill="var(--card)"
        stroke={bad ? RED : strong ? TEAL : "var(--border-hover)"}
        strokeWidth={bad || strong ? 2 : 1}
      />
      <text x={x + bw / 2} y={y + 20} textAnchor="middle" fill={FG} style={ui}>
        {title}
      </text>
      <text
        x={x + bw / 2}
        y={y + 38}
        textAnchor="middle"
        fill={bad ? RED : FG}
        style={{ ...mono, fontWeight: 700 }}
      >
        {reading}
      </text>
    </g>
  );
  const cx = w / 2;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`True joint speed is ${trueSpeed} times the limit. The encoder message says ${message}. The display shows ${message}. The monitor reads ${monitor} from ${own ? "its own sensor" : "the same encoder message"} and ${trips ? "requests a stop" : "stays quiet"}.`}
      >
        {node(
          cx - bw / 2,
          1,
          "True joint speed",
          `${trueSpeed.toFixed(1)} × limit`,
          trueSpeed > SPEED_LIMIT,
        )}
        <path
          d={`M${cx - 20},51V66H${lx + bw / 2}V84`}
          fill="none"
          stroke={frozen ? RED : FG}
          strokeDasharray={frozen ? "4 4" : undefined}
          strokeWidth={1.5}
        />
        {node(
          lx,
          84,
          "Encoder message",
          `${message.toFixed(1)} ${frozen ? "frozen" : "fresh"}`,
          frozen,
        )}
        {own && (
          <>
            <path
              d={`M${cx + 20},51V66H${rx + bw / 2}V84`}
              fill="none"
              stroke={TEAL}
              strokeWidth={2}
            />
            {node(rx, 84, "Own speed sensor", `${trueSpeed.toFixed(1)} fresh`, false, true)}
          </>
        )}
        <path d={`M${lx + bw / 2},134V174`} stroke={FG} strokeWidth={1.5} />
        {own ? (
          <path d={`M${rx + bw / 2},134V174`} stroke={TEAL} strokeWidth={2} />
        ) : (
          <path
            d={`M${lx + bw / 2},154H${rx + bw / 2}V174`}
            fill="none"
            stroke={frozen ? RED : FG}
            strokeWidth={1.5}
          />
        )}
        {node(lx, 174, "Operator display", `${message.toFixed(1)}, looks calm`, false)}
        {node(
          rx,
          174,
          "“Independent” monitor",
          trips ? `${monitor.toFixed(1)}, asks to stop` : `${monitor.toFixed(1)}, quiet`,
          frozen && !trips,
          trips,
        )}
        <text x={cx} y={242} textAnchor="middle" fill={frozen && !trips ? RED : MUTED} style={ui}>
          {frozen
            ? trips
              ? "The second eye sees the overspeed"
              : "Overspeed, and nothing noticed"
            : "Everything agrees while the message is fresh"}
        </text>
      </svg>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const pick = Math.round(num(value.interval, INTERVALS.indexOf(30), 0, INTERVALS.length - 1));
  const days = INTERVALS[pick];
  const fault = Math.round(num(value.fault, 25, 1, 59));
  const revealed = value.revealed === true;
  const seed = Math.round(num(value.seed, 1, 1, HISTORIES));
  const guess = typeof value.guess === "string" ? value.guess : "";
  const ratePick = Math.round(num(value.rate, RATES.indexOf(2), 0, RATES.length - 1));
  const perHour = RATES[ratePick] * 1e-5;
  const coverage = num(value.coverage, 100, 50, 100) / 100;
  const own = value.own === true;
  const frozen = value.frozen === true;
  const shared = num(value.shared, 10, 0, 50) / 100;

  const found = (Math.floor(fault / days) + 1) * days;
  const hidden = found - fault;
  const demands = ALL_DEMANDS[seed - 1];
  const isUnprotected = (d: number) => d >= fault && d < found;
  const missed = demands.filter(isUnprotected).length;
  const exposed = demands.find(isUnprotected);
  const hiddenDays = exposed === undefined ? hidden : Math.floor(exposed) - fault;
  const met = demands.length - missed;
  const badHistories = ALL_DEMANDS.filter((list) => list.some(isUnprotected)).length;
  const nextBad = () => {
    for (let k = 1; k <= HISTORIES; k++) {
      const s = ((seed - 1 + k) % HISTORIES) + 1;
      if (ALL_DEMANDS[s - 1].some(isUnprotected)) return s;
    }
    return seed;
  };

  const tau = days * 24;
  const approx = (perHour * tau) / 2;
  const exact = exactPfd(perHour, tau);
  const doubled = exactPfd(perHour, tau * 2);
  const ratio = doubled / exact;
  const high = (approx / exact - 1) * 100;
  const answered = guess !== "";

  // Untested dangerous faults wait for the full annual test.
  const partial = yearAverage(
    (h) => 1 - Math.exp(-perHour * (coverage * (h % tau) + (1 - coverage) * h)),
  );
  const sharedPart = own ? 0 : shared;
  const pair = yearAverage((h) => {
    const t = h % tau;
    const common = Math.exp(-sharedPart * perHour * t);
    return 1 - common + common * Math.pow(1 - Math.exp(-(1 - sharedPart) * perHour * t), 2);
  });

  return (
    <div className="lab-stack">
      <p>
        Rig 12 has one fictional overspeed stop. Its contactor can weld shut without anyone
        noticing. A full proof test is the only thing that looks. Assume each test finds the fault
        and restores the stop at once.
      </p>

      <h3>One fault, one calendar</h3>
      <Slider
        label="Full proof test every"
        shown={`${days} days`}
        value={pick}
        min={0}
        max={INTERVALS.length - 1}
        step={1}
        onChange={(v) => onChange({ interval: v })}
      />
      {revealed && (
        <Slider
          label="Day the contactor welds"
          shown={`day ${fault}`}
          value={fault}
          min={1}
          max={59}
          step={1}
          onChange={(v) => onChange({ fault: v })}
        />
      )}
      <Timeline fault={fault} found={found} interval={days} demands={demands} revealed={revealed} />

      {!revealed ? (
        <>
          <p>
            The day {found} test fails. All the crew can say is that the stop died after day{" "}
            {found - days}. Pick the day you think it died, then look.
          </p>
          <div>
            <button type="button" onClick={() => onChange({ revealed: true })}>
              Reveal the fault and the demands
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="lab-grid">
            <div className="lab-stat">
              <div>Hidden for</div>
              <div className="lab-value">
                {hiddenDays === 0 ? "under 1 day" : plural(hiddenDays, "day")}
              </div>
              <div className="lab-hint">
                {exposed === undefined
                  ? `day ${fault} to the test on day ${found}`
                  : `day ${fault} to the demand on day ${Math.floor(exposed)}`}
              </div>
            </div>
            <div className="lab-stat">
              <div>Observed stop success</div>
              <div className="lab-value">
                {met} / {demands.length}
              </div>
              <div className="lab-hint">
                {demands.length === 0
                  ? "no demands, so no estimate"
                  : missed
                    ? "a demand met a dead stop"
                    : "demands that met a live stop"}
              </div>
            </div>
            <div className="lab-stat">
              <div>Histories with an unprotected demand</div>
              <div className="lab-value">{badHistories} in 1,000</div>
              <div className="lab-hint">same fault, demands redrawn</div>
            </div>
          </div>
          <div className="lab-row">
            <button type="button" onClick={() => onChange({ seed: (seed % HISTORIES) + 1 })}>
              Draw another demand history
            </button>
            <button
              type="button"
              disabled={badHistories === 0}
              onClick={() => onChange({ seed: nextBad() })}
            >
              Find one that met a dead stop
            </button>
            <span className="lab-hint">history {seed}</span>
          </div>
          <p role="status">
            <strong>
              {exposed !== undefined
                ? `On day ${Math.floor(exposed)} the joint oversped and nothing cut power. That demand would have exposed the fault before the test did.`
                : demands.length
                  ? "Every demand here met a live stop. The dead stretch passed without anyone asking."
                  : "Nobody ever asked the stop to act. The dashboard stayed green through the whole dead stretch."}
            </strong>
          </p>
          <div className="lab-row" role="group" aria-label="Test schedules for the same fault">
            {[30, 20, 15].map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d && fault === 25}
                onClick={() => onChange({ interval: INTERVALS.indexOf(d), fault: 25 })}
              >
                Day 25 fault, {d} d tests
              </button>
            ))}
          </div>
          <p className="lab-hint">
            Try the first two. Testing more often can still find this one fault later, because the
            dates land differently. A single history is a poor judge of a schedule. Demands come at{" "}
            {DEMANDS_PER_YEAR} per 360-day year, independent of the fault, and a fault on a test day
            strikes just after the test. The red band shows how long the stop would stay dead if
            only the tests could reveal the fault.
          </p>
        </>
      )}

      <h3>Average over every calendar</h3>
      <p>
        Now let the fault strike at a constant rate instead of a chosen day. Tests run every {days}{" "}
        days. If you double that to {days * 2}, what happens to the average chance that the stop is
        dead?
      </p>
      <div
        className="lab-row"
        role="group"
        aria-label="Predict the effect of doubling the test interval"
      >
        {(
          [
            ["same", "Stays the same"],
            ["double", "Roughly doubles"],
            ["four", "Roughly quadruples"],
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
      <Slider
        label="Dangerous undetected faults, λ"
        shown={`${RATES[ratePick]} per 100,000 h`}
        value={ratePick}
        min={0}
        max={RATES.length - 1}
        step={1}
        onChange={(v) => onChange({ rate: v })}
      />
      <Sawtooth perHour={perHour} days={days} compare={answered} />
      <div className="lab-grid">
        <div className="lab-stat">
          <div>Shortcut λτ/2</div>
          <div className="lab-value">{pfdText(approx)}</div>
          <div className="lab-hint">τ = {whole(tau)} h</div>
        </div>
        <div className="lab-stat">
          <div>Exact average</div>
          <div className="lab-value">{pfdText(exact)}</div>
          <div className="lab-hint">about {whole(exact * YEAR_H)} dead hours per 8,640 h year</div>
        </div>
        {answered && (
          <div className="lab-stat">
            <div>Tests every {days * 2} days</div>
            <div className="lab-value">{pfdText(doubled)}</div>
            <div className="lab-hint">{ratio.toFixed(2)} times as high</div>
          </div>
        )}
      </div>
      {answered && (
        <p role="status">
          <strong>
            {ratio > 1.85
              ? `${guess === "double" ? "Yes." : "It roughly doubles."} The hardware is just as fragile. Each fault has twice as long to hide.`
              : `Here it grows only ${ratio.toFixed(2)} times. With this many faults the stop is dead for much of every interval, so the curve bends and the doubling rule no longer holds.`}
          </strong>
        </p>
      )}

      <details>
        <summary>Where the shortcut stops working</summary>
        <div className="lab-stack" style={{ marginTop: 12 }}>
          <ShortcutChart load={perHour * tau} />
          <p>
            At λτ = {(perHour * tau).toFixed(3)} the shortcut reads{" "}
            {high < 0.1 ? "less than 0.1" : high.toFixed(high < 10 ? 1 : 0)}% too high
            {perHour * tau > 3 ? ", beyond the right edge of this chart" : ""}. Raise λ and it
            eventually claims more than 100% unavailability.
          </p>
        </div>
      </details>

      <h3>Complication: a test that skips the contactor</h3>
      <p>
        The routine test may watch the logic change and never confirm that power left the drives.
        Whatever it skips waits for a full test every 360 days.
      </p>
      <Slider
        label="Dangerous faults the routine test finds"
        shown={`${Math.round(coverage * 100)}%`}
        value={Math.round(coverage * 100)}
        min={50}
        max={100}
        step={5}
        onChange={(v) => onChange({ coverage: v })}
      />
      <p role="status">
        Average unavailability is{" "}
        <strong style={{ fontFamily: "var(--font-mono)" }}>{pfdText(partial)}</strong>, or{" "}
        {(partial / exact).toFixed(1)} times the figure for a perfect routine test.
        {coverage === 1 ? " Try 80%." : ""}
      </p>

      <h3>Complication: a second channel with the same eyes</h3>
      <div className="lab-row">
        <button type="button" aria-pressed={frozen} onClick={() => onChange({ frozen: !frozen })}>
          Freeze the encoder message
        </button>
        <button type="button" aria-pressed={own} onClick={() => onChange({ own: !own })}>
          Give the monitor its own sensor
        </button>
      </div>
      <Wiring own={own} frozen={frozen} />
      {!own && (
        <Slider
          label="Share of each channel’s faults that hit both"
          shown={`${Math.round(shared * 100)}%`}
          value={Math.round(shared * 100)}
          min={0}
          max={50}
          step={5}
          onChange={(v) => onChange({ shared: v })}
        />
      )}
      <div className="lab-scroll">
        <table style={{ overflowWrap: "normal" }}>
          <caption className="lab-hint">
            Either channel can cut power. Both get a perfect test every {days} days.
          </caption>
          <thead>
            <tr>
              <th scope="col">Design</th>
              <th scope="col">Average unavailability</th>
              <th scope="col">Gain</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">One channel</th>
              <td>{pfdText(exact)}</td>
              <td>1×</td>
            </tr>
            <tr>
              <th scope="row">
                {own ? "Two, separate sensors" : `Two, ${Math.round(shared * 100)}% shared`}
              </th>
              <td>{pfdText(pair)}</td>
              <td>{(exact / pair).toFixed(exact / pair < 10 ? 1 : 0)}×</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="lab-hint">
        Assumes a constant fault rate, perfect full tests, instant restoration and independent
        demands. Separate sensors are treated as fully independent, which real designs must prove.
        All values are invented. They support no safety claim about real equipment.
      </p>
    </div>
  );
}
