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

const DAYS = 120;
const CHANGE = 60;
const ACTION = 90;
const HOURS = 10;
const TURNS = 200;
const STEP = 0.1;
const SPARE_HOURS = 240;
const HARNESS_RATE = 0.003;
const OTHER_RATE = 0.002;

type Cause = "hours" | "turns" | "wear";
type Action = "none" | "harness" | "move" | "exchange";
type Clock = "day" | "hours" | "turns";
type World = { long: boolean; rack: boolean; cause: Cause; action: Action; record: number };
type Incident = {
  day: number;
  hours: number;
  turns: number;
  part: string;
  serial: string;
  station: string;
};
type Sample = {
  day: number;
  hours: number;
  turns: number;
  expected: number;
  harness: number;
  other: number;
};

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

/** Marks on the expected-count axis. An incident happens when accumulated intensity reaches one. */
const RECORD: Record<string, number[]> = {
  "A-17": [0.55, 1.65, 2.7, 3.525, 4.525, 5.65, 6.45, 7.7, 8.775],
  "B-04": [0.7, 1.5, 2.6, 3.9],
  "B-11": [0.7, 1.5, 2.6, 3.9],
};
function marks(serial: string, record: number) {
  const rand = mulberry32(record * 997 + (serial === "A-17" ? 11 : 503));
  const at = record === 0 ? [...RECORD[serial]] : [];
  let last = at.length ? at[at.length - 1] : 0;
  while (at.length < 90) {
    last -= Math.log(1 - rand());
    at.push(last);
  }
  return at.map((level) => ({ level, pick: rand() }));
}

const wearCount = (age: number) => HARNESS_RATE * 600 * Math.pow(age / 600, 1.8);

/** Follow either one serial number or whatever arm is mounted at Rig 4. */
function follow(world: World, who: "serial" | "station") {
  const incidents: Incident[] = [];
  const path: Sample[] = [{ day: 0, hours: 0, turns: 0, expected: 0, harness: 0, other: 0 }];
  let hours = 0;
  let turns = 0;
  let expected = 0;
  let harness = 0;
  let other = 0;
  let serial = "A-17";
  let station = "Rig 4";
  let level = 0;
  let next = 0;
  let list = marks(serial, world.record);
  let idle = false;
  const steps = Math.round(DAYS / STEP);
  for (let i = 0; i < steps; i++) {
    if (i === Math.round(ACTION / STEP)) {
      if (world.action === "harness") harness = 0;
      if (world.action === "move" && who === "serial") station = "Rig 9";
      if (world.action === "exchange" && who === "serial") {
        station = "Bench";
        idle = true;
      }
      if ((world.action === "move" || world.action === "exchange") && who === "station") {
        serial = world.action === "move" ? "B-04" : "B-11";
        harness = SPARE_HOURS;
        other = SPARE_HOURS;
        level = 0;
        next = 0;
        list = marks(serial, world.record);
      }
      path.push({ day: ACTION, hours, turns, expected, harness, other });
    }
    const late = i >= Math.round(CHANGE / STEP);
    const dh = idle ? 0 : (late && world.long ? 2 * HOURS : HOURS) * STEP;
    const dt = dh * (late && world.rack ? 2 * TURNS : TURNS);
    const use = world.cause === "turns" ? dt / TURNS : dh;
    const fromHarness =
      world.cause === "wear" ? wearCount(harness + dh) - wearCount(harness) : HARNESS_RATE * use;
    const gain = fromHarness + OTHER_RATE * use;
    while (gain > 0 && list[next].level <= level + gain) {
      const u = (list[next].level - level) / gain;
      const share = fromHarness / gain;
      const pick = list[next].pick;
      incidents.push({
        day: (i + u) * STEP,
        hours: hours + u * dh,
        turns: turns + u * dt,
        serial,
        station,
        part: pick < share ? "Harness" : pick < share + (1 - share) / 2 ? "Encoder" : "Gearbox",
      });
      next++;
    }
    level += gain;
    expected += gain;
    hours += dh;
    turns += dt;
    harness += dh;
    other += dh;
    path.push({ day: (i + 1) * STEP, hours, turns, expected, harness, other });
  }
  return { incidents, path };
}

/** Exact 95% interval for a Poisson mean, by bisection on the cumulative probability. */
function poissonInterval(n: number) {
  const cdf = (k: number, mean: number) => {
    let term = Math.exp(-mean);
    let sum = term;
    for (let i = 1; i <= k; i++) {
      term *= mean / i;
      sum += term;
    }
    return sum;
  };
  const solve = (f: (m: number) => number, target: number) => {
    let lo = 0;
    let hi = n * 3 + 20;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (f(mid) > target) lo = mid;
      else hi = mid;
    }
    return lo;
  };
  return [
    n === 0 ? 0 : solve((m) => cdf(n - 1, m), 0.975),
    solve((m) => cdf(n, m), 0.025),
  ] as const;
}

const CLOCKS: Record<Clock, { name: string; unit: string; of: (s: Sample | Incident) => number }> =
  {
    day: { name: "Calendar day", unit: "calendar day", of: (s) => s.day },
    hours: { name: "Operating hour", unit: "operating hours", of: (s) => s.hours },
    turns: {
      name: "Wrist reversals",
      unit: "wrist reversals, thousands",
      of: (s) => s.turns / 1000,
    },
  };
const whole = (v: number) => Math.round(v).toLocaleString("en-US");
/** A whole hour of the day, 0 to 23, as a 12-hour clock time such as "2:00 PM". */
const hour = (h: number) => `${h % 12 || 12}:00 ${h < 12 ? "AM" : "PM"}`;
const niceStep = (max: number) => {
  const raw = max / 4;
  const unit = Math.pow(10, Math.floor(Math.log10(raw)));
  return [1, 2, 5, 10].map((k) => k * unit).find((v) => v >= raw) ?? raw;
};
const ticksTo = (max: number) => {
  const step = niceStep(max);
  return Array.from({ length: Math.floor(max / step + 1e-9) + 1 }, (_, i) => i * step);
};

function CountPlot({
  data,
  clock,
  acted,
}: {
  data: ReturnType<typeof follow>;
  clock: Clock;
  acted: boolean;
}) {
  const [ref, w] = useWidth();
  const { of, unit, name } = CLOCKS[clock];
  const h = 272;
  const left = 30;
  const right = w - 14;
  const top = 30;
  const base = 222;
  const { incidents, path } = data;
  const end = path[path.length - 1];
  const xMax = of(end);
  const yMax = Math.max(4, Math.ceil(Math.max(incidents.length, end.expected) + 1));
  const x = (v: number) => left + (v / xMax) * (right - left);
  const y = (v: number) => base - (v / yMax) * (base - top);
  const at = (day: number) => x(of(path.find((s) => s.day >= day - 1e-6) ?? end));
  const stairs = `M${x(0)},${base}${incidents.map((e, i) => `H${x(of(e)).toFixed(1)}V${y(i + 1).toFixed(1)}`).join("")}H${right}`;
  const model = path
    .filter((_, i) => i % 10 === 0 || i === path.length - 1)
    .map((s, i) => `${i ? "L" : "M"}${x(of(s)).toFixed(1)},${y(s.expected).toFixed(1)}`)
    .join("");
  return (
    <div style={{ minWidth: 0 }}>
      <div className="lab-row" style={{ gap: 14 }}>
        <span className="lab-hint" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <svg width={24} height={10} aria-hidden="true">
            <path d="M0,9 H10 V2 H24" fill="none" stroke={TEAL} strokeWidth={2.5} />
          </svg>
          recorded
        </span>
        <span className="lab-hint" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <svg width={24} height={8} aria-hidden="true">
            <line
              x1={0}
              x2={24}
              y1={4}
              y2={4}
              stroke={MUTED}
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          </svg>
          expected by the model
        </span>
        {[
          ["harness", TEAL],
          ["encoder or gearbox", "var(--background)"],
        ].map(([part, fill]) => (
          <span
            key={part}
            className="lab-hint"
            style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <svg width={11} height={11} aria-hidden="true">
              <circle cx={5.5} cy={5.5} r={4} fill={fill} stroke={TEAL} strokeWidth={2} />
            </svg>
            {part}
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
          aria-label={`Cumulative incidents by ${name.toLowerCase()}. ${incidents.length} incidents. ${incidents.filter((e) => e.day < CHANGE).length} came before day ${CHANGE}.`}
        >
          <rect
            x={at(CHANGE)}
            y={top}
            width={Math.max(0, right - at(CHANGE))}
            height={base - top}
            fill="var(--secondary)"
          />
          {ticksTo(yMax)
            .filter(Number.isInteger)
            .map((v) => (
              <g key={v}>
                <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
                <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
                  {v}
                </text>
              </g>
            ))}
          {ticksTo(xMax).map((v) => (
            <text
              key={v}
              x={x(v)}
              y={base + 16}
              textAnchor={x(v) > right - 14 ? "end" : "middle"}
              fill={MUTED}
              style={mono}
            >
              {whole(v)}
            </text>
          ))}
          <text x={(left + right) / 2} y={base + 38} textAnchor="middle" fill={MUTED} style={ui}>
            {unit}
          </text>
          <line
            x1={at(CHANGE)}
            x2={at(CHANGE)}
            y1={top}
            y2={base}
            stroke={FG}
            strokeDasharray="3 3"
          />
          <text x={at(CHANGE)} y={14} textAnchor="middle" fill={FG} style={ui}>
            day {CHANGE}
          </text>
          {acted && (
            <g>
              <line
                x1={at(ACTION)}
                x2={at(ACTION)}
                y1={top}
                y2={base}
                stroke={TEAL}
                strokeDasharray="3 3"
              />
              <text
                x={Math.max(at(CHANGE) + 46, Math.min(right, at(ACTION) + 18))}
                y={14}
                textAnchor="end"
                fill={TEAL}
                style={ui}
              >
                day {ACTION}
              </text>
            </g>
          )}
          <path d={model} fill="none" stroke={MUTED} strokeWidth={2} strokeDasharray="5 4" />
          <path d={stairs} fill="none" stroke={TEAL} strokeWidth={2.5} />
          {incidents.map((e, i) => (
            <circle
              key={i}
              cx={x(of(e))}
              cy={y(i + 1)}
              r={4}
              fill={e.part === "Harness" ? TEAL : "var(--background)"}
              stroke={TEAL}
              strokeWidth={2}
            />
          ))}
        </svg>
      </div>
    </div>
  );
}

function AgePlot({ path, action, who }: { path: Sample[]; action: Action; who: string }) {
  const [ref, w] = useWidth();
  const h = 196;
  const left = 44;
  const right = w - 84;
  const top = 12;
  const base = 150;
  const end = path[path.length - 1];
  const max = Math.max(...path.map((s) => s.other));
  const x = (d: number) => left + (d / DAYS) * (right - left);
  const y = (v: number) => base - (v / max) * (base - top);
  const line = (key: "harness" | "other") =>
    path.map((s, i) => `${i ? "L" : "M"}${x(s.day).toFixed(1)},${y(s[key]).toFixed(1)}`).join("");
  const same = Math.abs(end.harness - end.other) < 1e-6;
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Part age by day for ${who}. On day ${DAYS} the harness has ${whole(end.harness)} operating hours and the encoder and gearbox have ${whole(end.other)}.`}
      >
        {ticksTo(max).map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
            <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {whole(v)}
            </text>
          </g>
        ))}
        {[0, 30, 60, 90, 120].map((d) => (
          <text key={d} x={x(d)} y={base + 16} textAnchor="middle" fill={MUTED} style={mono}>
            {d}
          </text>
        ))}
        <text x={(left + right) / 2} y={base + 37} textAnchor="middle" fill={MUTED} style={ui}>
          calendar day (age in operating hours)
        </text>
        {action !== "none" && (
          <line
            x1={x(ACTION)}
            x2={x(ACTION)}
            y1={top}
            y2={base}
            stroke={FG}
            strokeDasharray="3 3"
          />
        )}
        <path d={line("other")} fill="none" stroke={MUTED} strokeWidth={6} strokeOpacity={0.45} />
        <path d={line("harness")} fill="none" stroke={TEAL} strokeWidth={2.5} />
        <text x={right + 7} y={y(end.other) + 4} fill={FG} style={ui}>
          {same ? "All parts" : "Other joints"}
        </text>
        <text x={right + 7} y={y(end.other) + 18} fill={FG} style={mono}>
          {whole(end.other)} h
        </text>
        {!same && (
          <>
            <text x={right + 7} y={y(end.harness) + 4} fill={TEAL} style={ui}>
              Harness
            </text>
            <text x={right + 7} y={y(end.harness) + 18} fill={TEAL} style={mono}>
              {whole(end.harness)} h
            </text>
          </>
        )}
      </svg>
    </div>
  );
}

/** Simulated CAN error messages, in minutes after 8:00 AM. Two faults, with a verified repair between them. */
const FIRST = [
  0, 0.1, 0.2, 0.4, 0.5, 0.7, 1.1, 1.2, 1.3, 1.9, 2, 2.1, 2.6, 2.7, 2.8, 3.4, 3.5, 3.6, 4.3, 4.4,
  4.5, 5.2, 5.3,
];
const SECOND = [0, 0.1, 0.3, 0.4, 0.9, 1, 1.6, 1.7, 2.2];
const MESSAGES = [...FIRST.map((m) => 132 + m), ...SECOND.map((m) => 400 + m)];
const REPAIRED = 172;
function group(gap: number) {
  const out: { from: number; to: number; n: number }[] = [];
  for (const m of MESSAGES) {
    const last = out[out.length - 1];
    if (last && gap > 0 && m - last.to <= gap + 1e-9) {
      last.to = m;
      last.n++;
    } else out.push({ from: m, to: m, n: 1 });
  }
  return out;
}

function BurstPlot({ gap }: { gap: number }) {
  const [ref, w] = useWidth();
  const groups = group(gap);
  const h = 124;
  const left = 8;
  const right = w - 8;
  const x = (m: number) => left + (m / 600) * (right - left);
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`23 CAN error messages from 10:12 AM and 9 from 2:40 PM, with a verified repair at 10:52 AM. This merge rule counts ${groups.length} incidents.`}
      >
        <text x={x(132)} y={14} textAnchor="middle" fill={FG} style={ui}>
          23 messages
        </text>
        <text x={x(400)} y={14} textAnchor="middle" fill={FG} style={ui}>
          9 messages
        </text>
        {MESSAGES.map((m, i) => (
          <line key={i} x1={x(m)} x2={x(m)} y1={22} y2={48} stroke={RED} strokeWidth={1} />
        ))}
        <line x1={left} x2={right} y1={48} y2={48} stroke={LINE} strokeWidth={2} />
        <path
          d={`M${x(REPAIRED) + 6},36 l4,5 l8,-11`}
          fill="none"
          stroke={TEAL}
          strokeWidth={2.5}
        />
        <text x={x(REPAIRED) + 23} y={41} fill={TEAL} style={ui}>
          repair verified
        </text>
        {groups.map((g, i) => (
          <rect
            key={i}
            x={x(g.from) - 4}
            y={58}
            width={x(g.to) - x(g.from) + 8}
            height={16}
            fill={TEAL}
            fillOpacity={groups.length > 2 ? 0.12 : 0.3}
            stroke={TEAL}
          />
        ))}
        <text x={left} y={92} fill={MUTED} style={ui}>
          counted as
        </text>
        <text x={left + 66} y={92} fill={TEAL} style={{ ...mono, fontWeight: 700 }}>
          {groups.length} {groups.length === 1 ? "incident" : "incidents"}
        </text>
        {(w > 440 ? [0, 120, 240, 360, 480, 600] : [0, 300, 600]).map((m) => (
          <text
            key={m}
            x={x(m)}
            y={116}
            textAnchor={m === 0 ? "start" : m === 600 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {hour(8 + m / 60)}
          </text>
        ))}
      </svg>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const clock: Clock = value.clock === "hours" || value.clock === "turns" ? value.clock : "day";
  const long = value.long !== false;
  const rack = value.rack === true;
  const cause: Cause = value.cause === "turns" || value.cause === "wear" ? value.cause : "hours";
  const action: Action =
    value.action === "harness" || value.action === "move" || value.action === "exchange"
      ? value.action
      : "none";
  const record = Math.round(num(value.record, 0, 0, 999));
  const who = value.who === "station" ? "station" : "serial";
  const call = value.call === "yes" || value.call === "no" ? value.call : null;
  const gap = num(value.gap, 0, 0, 300);
  const bet =
    value.bet === "always" || value.bet === "wear" || value.bet === "never" ? value.bet : null;

  const data = useMemo(
    () => follow({ long, rack, cause, action, record }, who),
    [long, rack, cause, action, record, who],
  );
  const lastMonth = useMemo(
    () =>
      (["none", "harness"] as const).map(
        (a) =>
          follow({ long, rack, cause, action: a, record }, "serial").incidents.filter(
            (e) => e.day >= ACTION,
          ).length,
      ),
    [long, rack, cause, record],
  );
  const { path, incidents } = data;
  const end = path[path.length - 1];
  const mid = path.find((s) => s.day >= CHANGE - 1e-6) ?? end;
  const zero = path[0];
  const phases = [
    { name: `Days 1–${CHANGE}`, a: zero, b: mid },
    { name: `Days ${CHANGE + 1}–${DAYS}`, a: mid, b: end },
  ].map((p, i) => {
    const n = incidents.filter((e) => e.day < CHANGE === (i === 0)).length;
    const hours = p.b.hours - p.a.hours;
    const [lo, hi] = poissonInterval(n);
    const expected = p.b.expected - p.a.expected;
    return {
      name: p.name,
      n,
      hours,
      turns: p.b.turns - p.a.turns,
      expected,
      perDay: expected / CHANGE,
      rate: (1000 * n) / hours,
      lo: (1000 * lo) / hours,
      hi: (1000 * hi) / hours,
    };
  });
  const ratio = {
    day: phases[1].expected / phases[0].expected,
    hours: phases[1].expected / phases[1].hours / (phases[0].expected / phases[0].hours),
    turns: phases[1].expected / phases[1].turns / (phases[0].expected / phases[0].turns),
  };
  const bend = ratio[clock];
  const steady = Math.abs(bend - 1) < 0.005;
  const clusters = group(gap).length;
  const subject = who === "serial" ? "arm A-17" : "Rig 4";

  const actionText: Record<Action, string> = {
    none: "Nothing is replaced, so every part has the same age.",
    harness: `The new harness starts at 0 h on day ${ACTION}. The encoder and gearbox keep their hours.`,
    move:
      who === "serial"
        ? "A-17 takes its hours and its incident history to Rig 9. Changing the address resets nothing."
        : `Rig 4 now holds B-04, which arrived with ${SPARE_HOURS} h on every part. This is one station’s record of two arms.`,
    exchange:
      who === "serial"
        ? "A-17 sits on the bench. Its age stops rising and its history stays open under the same serial."
        : `Rig 4 now holds the spare, B-11, which arrived with ${SPARE_HOURS} h on every part. The curve joins two arms, so do not read it as one arm healing.`,
  };

  return (
    <div className="lab-stack">
      <p>
        Arm A-17 starts at Rig 4 with new parts and works {HOURS} h a day.{" "}
        {long
          ? `On day ${CHANGE} the floor goes to ${2 * HOURS} h a day. `
          : `The shift stays at ${HOURS} h a day throughout. `}
        Each step in the curve is one confirmed service event.
      </p>

      <Choice
        label="Count incidents against"
        value={clock}
        options={(Object.keys(CLOCKS) as Clock[]).map((k) => [k, CLOCKS[k].name] as const)}
        onChange={(v) => onChange({ clock: v })}
      />
      <CountPlot data={data} clock={clock} acted={action !== "none"} />
      <p role="status">
        <strong>
          On this clock the expected rate after day {CHANGE} is {bend.toFixed(2)}× the earlier rate.
        </strong>{" "}
        {action === "exchange" && who === "serial" && clock === "day"
          ? "That averages working days and bench days. The line goes flat at day 90 because A-17 stops working."
          : steady
            ? "The expected line stays straight."
            : bend > 1
              ? "The line bends upward."
              : "The line bends downward."}
        {cause === "wear" &&
          rack &&
          clock === "turns" &&
          " Wear here follows operating hours, and the rack task spreads those hours over twice the reversals. A wearing harness can look steadier on this axis than it is."}
      </p>

      <Choice
        label="Your call: is this arm getting worse?"
        value={call}
        options={[
          ["yes", "Yes, it fails more often"],
          ["no", "No, it works more"],
        ]}
        onChange={(v) => onChange({ call: v })}
      />
      {call && (
        <p>
          {Math.abs(ratio.hours - 1) < 0.005
            ? `Per operating hour the simulated rate never changes. ${long ? `${call === "no" ? "Good call. " : ""}The calendar curve steepens because each day now holds twice the exposure.` : "The calendar and hour curves have the same shape because the shift never changed."}`
            : cause === "wear"
              ? `Here the harness really does wear, so ${ratio.hours > 1 ? "the rate rises per operating hour as well" : "the rate changes with harness age"}. ${call === "yes" ? "Good call. " : ""}Changing the clock does not remove that bend.`
              : "The rate per operating hour changed because the task did. Each hour now holds twice the wrist reversals. The arm has not aged into this."}
        </p>
      )}

      <div className="lab-scroll">
        <table style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th scope="col">{who === "serial" ? "A-17" : "Rig 4"}</th>
              <th scope="col">Arm-hours</th>
              <th scope="col">Incidents</th>
              <th scope="col">Per 1,000 h</th>
              <th scope="col">95% interval</th>
              <th scope="col">Expected per day</th>
            </tr>
          </thead>
          <tbody>
            {phases.map((p) => (
              <tr key={p.name}>
                <th scope="row">{p.name}</th>
                <td>{whole(p.hours)}</td>
                <td>{p.n}</td>
                <td>{p.rate.toFixed(1)}</td>
                <td>
                  {p.lo.toFixed(1)}–{p.hi.toFixed(1)}
                </td>
                <td>{p.perDay.toFixed(3)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="lab-hint">
        The interval treats the rate as constant within each period. With counts this small it is
        wide.
      </p>

      <h3>Change what is true</h3>
      <div className="lab-grid">
        <label style={CHECK}>
          <input
            type="checkbox"
            checked={long}
            onChange={(e) => onChange({ long: e.target.checked })}
          />
          <span>Double the shift from day {CHANGE}</span>
        </label>
        <label style={CHECK}>
          <input
            type="checkbox"
            checked={rack}
            onChange={(e) => onChange({ rack: e.target.checked })}
          />
          <span>Rack task from day {CHANGE}, twice the wrist reversals per hour</span>
        </label>
      </div>
      <Choice
        label="What drives incidents in this simulation?"
        value={cause}
        options={[
          ["hours", "Operating hours, steady"],
          ["turns", "Wrist reversals, steady"],
          ["wear", "Harness wears with age"],
        ]}
        onChange={(v) => onChange({ cause: v })}
      />
      {cause !== "wear" && !rack && (
        <p className="lab-hint">
          Hours and reversals rise in lockstep now, so this record cannot tell them apart. Add the
          rack task to separate them.
        </p>
      )}
      <div className="lab-row">
        <button
          type="button"
          onClick={() => onChange({ record: record + 1 > 999 ? 1 : record + 1 })}
        >
          Draw another record from the same rates
        </button>
        {record > 0 && (
          <button type="button" onClick={() => onChange({ record: 0 })}>
            Back to the first record
          </button>
        )}
        <span className="lab-hint">{record === 0 ? "First record" : `Record ${record + 1}`}</span>
      </div>

      <h3>What did the repair reset?</h3>
      <Choice
        label={`Predict first. Would a new harness on day ${ACTION} make incidents rarer?`}
        value={bet}
        options={[
          ["always", "Yes, always"],
          ["wear", "Only if the harness wears"],
          ["never", "No, never"],
        ]}
        onChange={(v) => onChange({ bet: v })}
      />
      {bet && (
        <p>
          <strong>
            Days {ACTION + 1}–{DAYS} hold {lastMonth[0]} incidents without the new harness and{" "}
            {lastMonth[1]} with it.
          </strong>{" "}
          {cause === "wear"
            ? `The harness wears in this simulation, so a fresh one has less to go wrong.${bet === "wear" ? " Good call." : ""}`
            : `At a steady rate a young harness fails as often as an old one. ${bet === "always" ? "So “always” is out." : "Now set the cause to “Harness wears with age” and read this line again."}`}
        </p>
      )}
      <Choice
        label={`On day ${ACTION}`}
        value={action}
        options={[
          ["none", "No change"],
          ["harness", "New harness"],
          ["move", "Swap with B-04 at Rig 9"],
          ["exchange", "Exchange for the spare"],
        ]}
        onChange={(v) => onChange({ action: v })}
      />
      <Choice
        label="Follow"
        value={who}
        options={[
          ["serial", "Serial A-17"],
          ["station", "Station Rig 4"],
        ]}
        onChange={(v) => onChange({ who: v })}
      />
      <AgePlot path={path} action={action} who={subject} />
      <div className="lab-grid">
        <Stat label="Harness age" value={`${whole(end.harness)} h`} hint={`on day ${DAYS}`} />
        <Stat
          label="Encoder and gearbox age"
          value={`${whole(end.other)} h`}
          hint={`on day ${DAYS}`}
        />
        <Stat
          label="Incidents on file"
          value={`${incidents.length}`}
          hint={who === "serial" ? "A-17, wherever it worked" : "Rig 4, whichever arm was there"}
        />
      </div>
      <p>
        {actionText[action]}
        {action === "harness" &&
          (cause === "wear"
            ? " Harness incidents slow down at once, while the others carry on."
            : " With a steady rate, a younger harness fails just as often. Try the wearing harness.")}
      </p>
      <details>
        <summary>Incident log for {subject}</summary>
        <div className="lab-scroll">
          <table style={{ minWidth: 560 }}>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Hour</th>
                <th scope="col">Reversals</th>
                <th scope="col">Serial</th>
                <th scope="col">Station</th>
                <th scope="col">Part</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((e, i) => (
                <tr key={i}>
                  <td>{Math.floor(e.day) + 1}</td>
                  <td>{whole(e.hours)}</td>
                  <td>{whole(e.turns)}</td>
                  <td>{e.serial}</td>
                  <td>{e.station}</td>
                  <td>{e.part}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <h3>Complication: one fault, many messages</h3>
      <p>
        One day’s bus log holds {MESSAGES.length} error messages. Choose how long a quiet gap must
        be before the next message counts as a new incident.
      </p>
      <Choice
        label="Merge messages closer than"
        value={gap}
        options={[
          [0, "No merging"],
          [0.3, "18 s"],
          [10, "10 min"],
          [300, "5 h"],
        ]}
        onChange={(v) => onChange({ gap: v })}
      />
      <BurstPlot gap={gap} />
      <p>
        {clusters === 2
          ? "Two service events, which matches the repair record. The rig returned to service between them."
          : clusters === 1
            ? "The rule swallowed a verified repair. A second failure after return to service is a new event."
            : `${clusters} “incidents” from two faults. A chatty bus is not an arm that failed ${clusters} times.`}
      </p>
      <p className="lab-hint">
        Assumptions: incidents follow a Poisson process with the chosen intensity. Harness wear
        follows operating hours. Repairs take no time and leave part ages alone unless you replace
        something. All rates and records are invented.
      </p>
    </div>
  );
}
