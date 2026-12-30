"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const SHIFT = 480;
const SCHEDULED = 2 * SHIFT; // Rig 02 and Rig 05, one shift each

type Verdict = "own" | "shared" | "none";
type Claim = {
  id: string;
  source: string;
  rig: 2 | 5;
  text: string;
  from: number;
  to: number;
  ids: string;
  right: Verdict;
  why: string;
};
// Minutes after 10:00 AM for the zoomed clock. The rejection sits at 2:00 PM.
const CLAIMS: Claim[] = [
  {
    id: "T-1",
    source: "Ticket",
    rig: 2,
    text: "MOTOR DEAD",
    from: 14,
    to: 26,
    ids: "Rig 02 · arm A-14 · lot K · route A",
    right: "shared",
    why: "Rig 02 stopped when its power strip sagged.",
  },
  {
    id: "T-2",
    source: "Ticket",
    rig: 5,
    text: "MOTOR DEAD",
    from: 14,
    to: 26,
    ids: "Rig 05 · arm A-22 · lot M · route A",
    right: "shared",
    why: "Rig 05 stopped on the same sag. Its lost minutes are real and separate from Rig 02’s.",
  },
  {
    id: "H-1",
    source: "Host alert",
    rig: 2,
    text: "Arm feedback stopped",
    from: 14,
    to: 26,
    ids: "Rig 02 · arm A-14 · auto-filed",
    right: "shared",
    why: "A second record of T-1. It adds no event and no minutes.",
  },
  {
    id: "P-1",
    source: "Purchase request",
    rig: 5,
    text: "Two replacement motors",
    from: 26,
    to: 26,
    ids: "cites T-1 and T-2 · no motor serials",
    right: "none",
    why: "A request repeats a belief. It is not a failure record.",
  },
  {
    id: "Q-1",
    source: "Episode QC",
    rig: 5,
    text: "30 min rejected, duplicate labels",
    from: 240,
    to: 270,
    ids: "Rig 05 · 2:00–2:30 PM · labels",
    right: "none",
    why: "The rig was ready and recording. Reject the data, and keep the station’s uptime.",
  },
];
const EVIDENCE = [
  {
    key: "power",
    name: "Power log",
    text: "10:14:07 AM, the bus voltage sags on both rigs. They share one power strip.",
  },
  {
    key: "calibration",
    name: "Calibration log",
    text: "10:26 AM, the same two arms pass the reference motion with the motors they already had.",
  },
  {
    key: "swap",
    name: "Install and swap log",
    text: "A-14 has sat on Rig 02 since day 3 and A-22 on Rig 05 since day 11. Nothing was exchanged today.",
  },
] as const;

// Last-shift fixture
const STATIONS = 6;
const DAYS = 21;
const CABLE_EVENTS = 8;
const CABLE_MIN = 30;
const ENCODER_MIN = 2 * SHIFT;
const SPARE_MIN = 12;
const SAVED_BY_SPARE = ENCODER_MIN - SPARE_MIN;
const STATION_HOURS = (STATIONS * DAYS * SHIFT) / 60;
// Invented placement of the incidents. No two overlap. Rigs 04 and 06 work the rack.
const CABLE_CELLS: [number, number][] = [
  [4, 2],
  [4, 6],
  [6, 4],
  [1, 8],
  [6, 11],
  [4, 13],
  [3, 16],
  [6, 19],
];
const REROUTE_STOPS = 6; // one draw that matches the 75% average
const ENCODER_RIG = 3;
const ENCODER_DAYS = [9, 10];

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const pct = (v: number, d = 1) => `${(100 * v).toFixed(d)}%`;
const mins = (v: number) =>
  Math.abs(v - Math.round(v)) < 1e-9 ? String(Math.round(v)) : v.toFixed(1);
const two = (n: number) => String(n).padStart(2, "0");
/** Minutes after 10:00 AM, as a 12-hour clock time such as "10:14 AM". */
const clock = (m: number) => {
  const mins = Math.round(m);
  const hour = 10 + Math.floor(mins / 60);
  return `${hour % 12 || 12}:${two(mins % 60)} ${hour < 12 ? "AM" : "PM"}`;
};
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function union(spans: [number, number][]) {
  let total = 0;
  let end = -Infinity;
  for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) {
    total += Math.max(0, b - Math.max(a, end));
    end = Math.max(end, b);
  }
  return total;
}
function poissonCdf(k: number, mu: number) {
  let term = Math.exp(-mu);
  let sum = term;
  for (let i = 1; i <= k; i++) {
    term *= mu / i;
    sum += term;
  }
  return sum;
}
/** Exact 90% limits for a Poisson mean after n events. */
function poissonLimits(n: number): [number, number] {
  const solve = (k: number, target: number) => {
    let lo = 0;
    let hi = 60;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (poissonCdf(k, mid) > target) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  };
  return [n === 0 ? 0 : solve(n - 1, 0.95), solve(n, 0.05)];
}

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
const AMBER = "var(--warning)";

function audit(verdicts: Record<string, Verdict>) {
  const own = CLAIMS.filter((c) => verdicts[c.id] === "own");
  const shared = CLAIMS.filter((c) => verdicts[c.id] === "shared");
  const events = own.length + (shared.length ? 1 : 0);
  const counted = [...own, ...shared];
  const rigs = new Set(counted.filter((c) => c.to > c.from).map((c) => c.rig)).size;
  // Separate incidents add. Records of one incident cost each station their union once.
  const lost =
    own.reduce((a, c) => a + c.to - c.from, 0) +
    ([2, 5] as const).reduce(
      (a, rig) => a + union(shared.filter((c) => c.rig === rig).map((c) => [c.from, c.to])),
      0,
    );
  const motors = own.filter((c) => c.text === "MOTOR DEAD").length;
  return { events, rigs, lost, motors, available: (SCHEDULED - lost) / SCHEDULED };
}

function AuditTimeline({ verdicts, power }: { verdicts: Record<string, Verdict>; power: boolean }) {
  const [ref, w] = useWidth();
  const left = 6;
  const cut = w * 0.72;
  const x = (m: number) =>
    m < 100
      ? left + ((m - 10) / 20) * (cut - left - 8)
      : cut + 8 + ((m - 230) / 50) * (w - cut - 14);
  const rows = [2, 5].flatMap((rig) => CLAIMS.filter((c) => c.rig === rig && c.to > c.from));
  let y = 74;
  const placed: { c?: Claim; rig?: number; y: number }[] = [];
  let last = 0;
  for (const c of rows) {
    if (c.rig !== last) {
      placed.push({ rig: c.rig, y: y + 4 });
      y += 14;
      last = c.rig;
    }
    placed.push({ c, y });
    y += 25;
    if (c.id === "H-1") y += 14;
  }
  const h = y + 34;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Records on one clock. ${rows.map((c) => `${c.id}, rig ${two(c.rig)}, ${clock(c.from)} to ${clock(c.to)}, treated as ${verdicts[c.id] === "own" ? "its own failure" : verdicts[c.id] === "shared" ? "the shared power fault" : "not an outage"}`).join(". ")}.${power ? " The shared power strip sags at 10:14:07 AM." : ""}`}
      >
        <text x={left} y={13} fill={FG} style={ui}>
          Power strip feeding both rigs
        </text>
        <rect
          x={x(10)}
          y={22}
          width={x(30) - x(10)}
          height={12}
          fill={TEAL}
          fillOpacity={power ? 0.4 : 0.08}
          stroke={power ? undefined : MUTED}
          strokeDasharray="3 3"
        />
        {power ? (
          <>
            <path d={`M${x(14)},22l7,12h-14z`} fill={RED} />
            <text x={x(14) + 12} y={51} fill={RED} style={{ ...mono, fontWeight: 700 }}>
              10:14:07 AM sag
            </text>
            <line
              x1={x(14.1)}
              x2={x(14.1)}
              y1={34}
              y2={h - 30}
              stroke={RED}
              strokeDasharray="4 3"
            />
          </>
        ) : (
          <text x={x(10) + 6} y={32} fill={MUTED} style={mono}>
            log not opened
          </text>
        )}
        {placed.map((p) => {
          if (!p.c)
            return (
              <text key={`rig${p.rig}`} x={left} y={p.y} fill={FG} style={ui}>
                Rig {two(p.rig ?? 0)}
              </text>
            );
          const v = verdicts[p.c.id];
          const color = v === "own" ? RED : v === "shared" ? TEAL : MUTED;
          return (
            <g key={p.c.id}>
              <rect
                x={x(p.c.from)}
                y={p.y}
                width={x(p.c.to) - x(p.c.from)}
                height={19}
                fill={color}
                fillOpacity={v === "none" ? 0 : 0.35}
                stroke={color}
                strokeDasharray={v === "none" ? "3 3" : undefined}
              />
              <text x={x(p.c.from) + 5} y={p.y + 14} fill={FG} style={mono}>
                {p.c.id}
                {p.c.from < 100 ? ` · ${p.c.to - p.c.from} min` : ""}
              </text>
            </g>
          );
        })}
        <path d={`M${cut - 1},${h - 34}l-4,12m8,-12l-4,12`} stroke={MUTED} />
        {[10, 20, 30].map((m) => (
          <text
            key={m}
            x={x(m)}
            y={h - 10}
            textAnchor={m === 10 ? "start" : m === 30 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {clock(m)}
          </text>
        ))}
        <text x={x(240)} y={h - 10} fill={MUTED} style={mono}>
          {clock(240)}
        </text>
      </svg>
    </div>
  );
}

type Join = "files" | "boot" | "session";
const JOINS: {
  key: Join;
  name: string;
  sessions: string;
  recorded: string;
  gap: string;
  note: string;
}[] = [
  {
    key: "files",
    name: "Count files",
    sessions: "2",
    recorded: "56 min",
    gap: "not seen",
    note: "Two files look like two good sessions. The restart made a worse hour look busier.",
  },
  {
    key: "boot",
    name: "Align by boot clock",
    sessions: "1",
    recorded: "36 min",
    gap: "not seen",
    note: "The host clock restarted at zero, so the files land on top of each other. Twenty recorded minutes vanish under the second file.",
  },
  {
    key: "session",
    name: "Station, arm, session, wall time",
    sessions: "1",
    recorded: "56 min",
    gap: "4 min",
    note: "One planned session, two files and a four-minute hole from 1:20 to 1:24 PM.",
  },
];
function SessionFigure({ join }: { join: Join }) {
  const [ref, w] = useWidth();
  const x = (m: number) => 4 + (m / 60) * (w - 8);
  const second = join === "boot" ? 0 : 24;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={118}
        viewBox={`0 0 ${w} 118`}
        role="img"
        aria-label={
          join === "boot"
            ? "Both files start at zero on the boot clock and overlap."
            : "File A covers 1:00 to 1:20 PM and file B covers 1:24 to 2:00 PM."
        }
      >
        <text x={4} y={13} fill={FG} style={ui}>
          Rig 04, planned session S-31
        </text>
        <rect
          x={x(0)}
          y={22}
          width={x(20) - x(0)}
          height={24}
          fill={TEAL}
          fillOpacity={0.45}
          stroke={TEAL}
        />
        <text x={x(0) + 6} y={38} fill={FG} style={mono}>
          A · 20 min
        </text>
        <rect
          x={x(second)}
          y={join === "boot" ? 52 : 22}
          width={x(36) - x(0)}
          height={24}
          fill={TEAL}
          fillOpacity={0.2}
          stroke={TEAL}
        />
        <text x={x(second) + 6} y={join === "boot" ? 68 : 38} fill={FG} style={mono}>
          B · 36 min
        </text>
        {join === "session" && (
          <>
            <rect x={x(20)} y={22} width={x(24) - x(20)} height={24} fill={RED} fillOpacity={0.6} />
            <text
              x={x(22)}
              y={62}
              textAnchor="middle"
              fill={RED}
              style={{ ...mono, fontWeight: 700 }}
            >
              4 min restart
            </text>
          </>
        )}
        <line x1={x(0)} x2={x(60)} y1={88} y2={88} stroke={LINE} />
        {[0, 20, 40, 60].map((m) => (
          <text
            key={m}
            x={x(m)}
            y={106}
            textAnchor={m === 0 ? "start" : m === 60 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {join === "boot" ? `${m} min` : m === 60 ? "2:00 PM" : `1:${two(m)} PM`}
          </text>
        ))}
      </svg>
    </div>
  );
}

function ShiftGrid({ choice, chance }: { choice: "A" | "B"; chance: number }) {
  const [ref, w] = useWidth();
  const left = 30;
  const cell = (w - left - 2) / DAYS;
  const row = 24;
  const top = 24;
  const h = top + STATIONS * row + 24;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={
          choice === "A"
            ? `Six stations by 21 days. In this replay the reroute prevents ${REROUTE_STOPS} of ${CABLE_EVENTS} cable incidents. The two-shift encoder outage on rig 03 remains.`
            : "Six stations by 21 days. All eight cable incidents remain. The two-shift encoder outage on rig 03 shrinks to 12 minutes."
        }
      >
        <text x={2} y={13} fill={FG} style={ui}>
          {chance === 1
            ? "The last 21 days, replayed"
            : `One possible window, encoder outage ${Math.round(chance * 100)}% likely`}
        </text>
        {Array.from({ length: STATIONS }, (_, r) => (
          <g key={r}>
            <text x={left - 6} y={top + r * row + 15} textAnchor="end" fill={FG} style={mono}>
              {two(r + 1)}
            </text>
            {Array.from({ length: DAYS }, (_, d) => (
              <rect
                key={d}
                x={left + d * cell}
                y={top + r * row}
                width={cell - 1.5}
                height={row - 3}
                fill={TEAL}
                fillOpacity={0.12}
              />
            ))}
          </g>
        ))}
        {ENCODER_DAYS.map((d, i) => {
          const x = left + (d - 1) * cell;
          const y = top + (ENCODER_RIG - 1) * row;
          const saved = choice === "B";
          return (
            <g key={d} opacity={0.3 + 0.7 * chance}>
              {saved ? (
                <>
                  <rect
                    x={x}
                    y={y}
                    width={cell - 1.5}
                    height={row - 3}
                    fill={TEAL}
                    fillOpacity={0.55}
                  />
                  {i === 0 && <rect x={x} y={y} width={2} height={row - 3} fill={RED} />}
                </>
              ) : (
                <rect x={x} y={y} width={cell - 1.5} height={row - 3} fill={RED} />
              )}
            </g>
          );
        })}
        {CABLE_CELLS.map(([rig, day], i) => {
          const cx = left + (day - 0.5) * cell - 0.75;
          const cy = top + (rig - 0.5) * row - 1.5;
          const r = Math.min(4.5, cell / 2 - 1);
          const stopped = choice === "A" && i < REROUTE_STOPS;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={r}
              fill={stopped ? "var(--background)" : AMBER}
              stroke={stopped ? TEAL : AMBER}
              strokeWidth={2}
            />
          );
        })}
        {[1, 7, 14, 21].map((d) => (
          <text
            key={d}
            x={left + (d - 0.5) * cell}
            y={h - 7}
            textAnchor={d === 21 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {d === 1 ? "day 1" : d}
          </text>
        ))}
      </svg>
    </div>
  );
}

function FlipChart({ chance, prevented }: { chance: number; prevented: number }) {
  const [ref, w] = useWidth();
  const h = 246;
  const top = 26;
  const base = 196;
  const left = 38;
  const right = w - 12;
  const saveA = CABLE_EVENTS * CABLE_MIN * prevented;
  const flip = saveA / SAVED_BY_SPARE;
  const x = (p: number) => left + p * (right - left);
  const y = (v: number) => base - (v / 1000) * (base - top);
  const saveB = chance * SAVED_BY_SPARE;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Expected minutes saved against the chance of an encoder outage. The reroute stays at ${mins(saveA)}. The spare rises to 948. They cross at ${pct(flip)}. At ${pct(chance, 0)} the spare saves ${mins(saveB)}.`}
      >
        <text x={2} y={13} fill={FG} style={ui}>
          Expected station-minutes saved
        </text>
        <rect
          x={x(0)}
          y={top}
          width={x(flip) - x(0)}
          height={base - top}
          fill={AMBER}
          fillOpacity={0.12}
        />
        {[0, 500, 1000].map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
            <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {v}
            </text>
          </g>
        ))}
        <line
          x1={x(0)}
          x2={x(1)}
          y1={y(saveA)}
          y2={y(saveA)}
          stroke={AMBER}
          strokeWidth={2.5}
          strokeDasharray="7 4"
        />
        <text
          x={right}
          y={y(saveA) + (saveA < 100 ? -7 : 15)}
          textAnchor="end"
          fill={FG}
          style={mono}
        >
          A · reroute, {mins(saveA)}
        </text>
        <line
          x1={x(0)}
          x2={x(1)}
          y1={y(0)}
          y2={y(SAVED_BY_SPARE)}
          stroke={TEAL}
          strokeWidth={2.5}
        />
        <text x={x(0.7)} y={y(0.76 * SAVED_BY_SPARE)} textAnchor="end" fill={FG} style={mono}>
          B · spare arm
        </text>
        <line x1={x(flip)} x2={x(flip)} y1={top + 14} y2={base} stroke={FG} strokeDasharray="3 3" />
        <text x={x(flip) + 5} y={top + 24} fill={FG} style={{ ...mono, fontWeight: 700 }}>
          flips at {pct(flip)}
        </text>
        <circle
          cx={x(chance)}
          cy={y(saveB)}
          r={5.5}
          fill={TEAL}
          stroke="var(--background)"
          strokeWidth={2}
        />
        <circle
          cx={x(chance)}
          cy={y(saveA)}
          r={5.5}
          fill={AMBER}
          stroke="var(--background)"
          strokeWidth={2}
        />
        {[0, 0.5, 1].map((p) => (
          <text
            key={p}
            x={x(p)}
            y={base + 16}
            textAnchor={p === 1 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {p * 100}%
          </text>
        ))}
        <text x={(left + right) / 2} y={base + 37} textAnchor="middle" fill={MUTED} style={ui}>
          chance of one encoder outage next window
        </text>
      </svg>
    </div>
  );
}

const FIELD_CHECKS = [
  {
    key: "price",
    name: "A second quote for the reroute",
    reply: "Costs are assumed equal here, so a sharper quote cannot move this ranking.",
  },
  {
    key: "bench",
    name: "How long the bench takes to repair a harness",
    reply: "Useful for the spare pool. It does not tell you how likely the next encoder outage is.",
  },
  {
    key: "serials",
    name: "Serials and powered hours of arms still using the bad batch",
    reply:
      "This one. It speaks directly to which side of the flip the outage chance sits on. The log’s single event is compatible with anything from 5% to 99%.",
  },
] as const;

export default function Lab({ value, onChange }: LabProps) {
  const verdicts = Object.fromEntries(
    CLAIMS.map((c) => {
      const v = value[`claim.${c.id}`];
      return [c.id, v === "shared" || v === "none" ? v : "own"];
    }),
  ) as Record<string, Verdict>;
  const filed = audit(Object.fromEntries(CLAIMS.map((c) => [c.id, "own"])));
  const mine = audit(verdicts);
  const checked = value.checked === true;
  const wrong = CLAIMS.filter((c) => verdicts[c.id] !== c.right);

  const exposure =
    value.exposure === "scheduled" || value.exposure === "reversals" ? value.exposure : "powered";
  const meter = value.meter === true;
  const poweredShare = num(value.powered, 70, 30, 100) / 100;
  const hours =
    exposure === "scheduled"
      ? STATION_HOURS
      : exposure === "powered" && meter
        ? STATION_HOURS * poweredShare
        : null;
  const limits = poissonLimits(CABLE_EVENTS);
  const join = JOINS.find((j) => j.key === value.join) ?? JOINS[0];

  const choice = value.choice === "A" || value.choice === "B" ? value.choice : null;
  const view: "A" | "B" = value.view === "A" || value.view === "B" ? value.view : (choice ?? "A");
  const chance = num(value.chance, 100, 0, 100) / 100;
  const prevented = num(value.prevented, 75, 0, 100) / 100;
  const saveA = CABLE_EVENTS * CABLE_MIN * prevented;
  const saveB = chance * SAVED_BY_SPARE;
  const flip = saveA / SAVED_BY_SPARE;
  const tie = Math.abs(saveA - saveB) < 1;
  const best = tie ? null : saveA > saveB ? "A" : "B";
  const holdsUntil = saveB / (CABLE_EVENTS * CABLE_MIN);
  const field = FIELD_CHECKS.find((q) => q.key === value.field);

  return (
    <div className="lab-stack">
      <h3>1. Audit the morning</h3>
      <p>
        Software filed five records as five separate failures. The noon report covers Rig 02 and Rig
        05, 960 scheduled minutes in all. Open the logs, then decide what each record really is.
      </p>

      <div className="lab-row" role="group" aria-label="Evidence">
        {EVIDENCE.map((e) => (
          <button
            key={e.key}
            type="button"
            aria-expanded={value[`open.${e.key}`] === true}
            onClick={() => onChange({ [`open.${e.key}`]: value[`open.${e.key}`] !== true })}
          >
            {e.name}
          </button>
        ))}
      </div>
      {EVIDENCE.filter((e) => value[`open.${e.key}`] === true).map((e) => (
        <p key={e.key}>
          <strong>{e.name}.</strong> {e.text}
        </p>
      ))}

      <AuditTimeline verdicts={verdicts} power={value["open.power"] === true} />
      <p className="lab-hint">
        Red is counted alone. Teal is joined to the shared power fault. A dashed outline costs the
        station nothing.
      </p>

      <div style={{ borderTop: "1px solid var(--border)" }}>
        {CLAIMS.map((c) => (
          <div
            key={c.id}
            className="lab-row"
            style={{
              justifyContent: "space-between",
              padding: "10px 0",
              borderBottom: "1px solid var(--border)",
            }}
          >
            <div style={{ flex: "1 1 230px", minWidth: 0 }}>
              <strong style={{ fontFamily: "var(--font-mono)" }}>{c.id}</strong> {c.source}, “
              {c.text}”<div className="lab-hint">{c.ids}</div>
              {checked && (
                <div style={{ color: verdicts[c.id] === c.right ? TEAL : RED }}>
                  {verdicts[c.id] === c.right ? "✓" : "×"} {c.why}
                </div>
              )}
            </div>
            <select
              aria-label={`Count ${c.id} as`}
              value={verdicts[c.id]}
              onChange={(e) => onChange({ [`claim.${c.id}`]: e.target.value })}
            >
              <option value="own">Its own failure</option>
              <option value="shared">Shared power fault</option>
              <option value="none">Not an outage</option>
            </select>
          </div>
        ))}
      </div>

      <div className="lab-scroll">
        <table style={{ overflowWrap: "normal" }}>
          <caption className="lab-hint">The report before and after your audit</caption>
          <thead>
            <tr>
              <th scope="col">Line</th>
              <th scope="col">As filed</th>
              <th scope="col">Your audit</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Initiating events</th>
              <td>{filed.events}</td>
              <td>
                <strong>{mine.events}</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">Stations affected</th>
              <td>{filed.rigs}</td>
              <td>
                <strong>{mine.rigs}</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">Lost station-minutes</th>
              <td>{filed.lost}</td>
              <td>
                <strong>{mine.lost}</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">Availability</th>
              <td>{pct(filed.available)}</td>
              <td>
                <strong>{pct(mine.available)}</strong>
              </td>
            </tr>
            <tr>
              <th scope="row">Motor failures claimed</th>
              <td>{filed.motors}</td>
              <td>
                <strong>{mine.motors}</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="lab-row">
        <button type="button" onClick={() => onChange({ checked: true })}>
          Check my audit
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({
              ...Object.fromEntries(CLAIMS.map((c) => [`claim.${c.id}`, c.right])),
              checked: true,
            })
          }
        >
          Show the reconciled audit
        </button>
      </div>
      {checked && (
        <p role="status">
          <strong>
            {wrong.length === 0
              ? "Reconciled. One event darkened two stations for 12 minutes each. The minutes add across rigs, and the tickets do not. Nothing here supports buying a motor."
              : `${plural(wrong.length, "record")} still ${wrong.length === 1 ? "needs" : "need"} another look.`}
          </strong>
        </p>
      )}

      <h3>2. Rebuild a split session</h3>
      <p>
        Rig 04’s host restarted during one planned hour and left two files. Pick the rule that joins
        them.
      </p>
      <div className="lab-row" role="group" aria-label="Rule for joining files">
        {JOINS.map((j) => (
          <button
            key={j.key}
            type="button"
            aria-pressed={j.key === join.key}
            onClick={() => onChange({ join: j.key })}
          >
            {j.name}
          </button>
        ))}
      </div>
      <SessionFigure join={join.key} />
      <div className="lab-grid">
        <div className="lab-stat">
          <div>Sessions reported</div>
          <div className="lab-value">{join.sessions}</div>
        </div>
        <div className="lab-stat">
          <div>Recorded</div>
          <div className="lab-value">{join.recorded}</div>
        </div>
        <div className="lab-stat">
          <div>Gap</div>
          <div className="lab-value">{join.gap}</div>
        </div>
      </div>
      <p>{join.note}</p>

      <h3>3. Eight cable incidents out of what?</h3>
      <p>Six stations ran 21 eight-hour shifts. Choose the exposure under the rate.</p>
      <div className="lab-row" role="group" aria-label="Exposure">
        {(
          [
            ["powered", "Powered hours"],
            ["reversals", "Wrist reversals"],
            ["scheduled", "Scheduled station-hours"],
          ] as const
        ).map(([k, name]) => (
          <button
            key={k}
            type="button"
            aria-pressed={exposure === k}
            onClick={() => onChange({ exposure: k })}
          >
            {name}
          </button>
        ))}
      </div>
      {exposure === "powered" && (
        <label>
          <input
            type="checkbox"
            checked={meter}
            onChange={(e) => onChange({ meter: e.target.checked })}
          />
          Suppose someone finds the power meter log
        </label>
      )}
      {exposure === "powered" && meter && (
        <Slider
          label="Share of scheduled time with power on"
          shown={pct(poweredShare, 0)}
          value={Math.round(poweredShare * 100)}
          min={30}
          max={100}
          step={5}
          onChange={(v) => onChange({ powered: v })}
        />
      )}
      <div
        className="lab-stat"
        role="status"
        style={hours === null ? { borderColor: RED, background: "var(--danger-bg)" } : undefined}
      >
        {hours === null ? (
          <>
            <div className="lab-value">8 / ? = blocked</div>
            <div>
              {exposure === "powered"
                ? "Nobody logged how long each arm was powered."
                : "Nobody counted wrist reversals."}{" "}
              You can still list the incidents and charge their 240 lost minutes.
            </div>
          </>
        ) : (
          <>
            <div className="lab-value">
              {((CABLE_EVENTS / hours) * 1000).toFixed(1)} per 1,000 h
            </div>
            <div>
              8 incidents over {Math.round(hours).toLocaleString("en-US")}{" "}
              {exposure === "scheduled" ? "scheduled station-hours" : "powered station-hours"}. The
              90% interval is {((limits[0] / hours) * 1000).toFixed(1)} to{" "}
              {((limits[1] / hours) * 1000).toFixed(1)}, if the rate is steady and events are
              independent.
            </div>
          </>
        )}
      </div>

      <h3>4. The last shift</h3>
      <p>
        Fund one change before the next 21-day delivery window. Costs are equal. The last window had
        eight cable incidents at 30 minutes and one encoder incident that took Rig 03 out for two
        full shifts. This is the chapter’s closing decision, so you can also come back to it from
        the last section.
      </p>
      <div className="lab-grid" role="group" aria-label="Your choice">
        <button
          type="button"
          aria-pressed={choice === "A"}
          onClick={() => onChange({ choice: "A", view: "A" })}
        >
          <strong>A · Reroute the cable</strong>
          <br />
          Expected to prevent 75% of cable incidents
        </button>
        <button
          type="button"
          aria-pressed={choice === "B"}
          onClick={() => onChange({ choice: "B", view: "B" })}
        >
          <strong>B · Reserve a ready arm</strong>
          <br />
          Replaces the encoder-failed arm in 12 minutes
        </button>
      </div>
      {!choice ? (
        <p className="lab-hint">
          Choose before the replay opens. You can change your mind afterward.
        </p>
      ) : (
        <>
          <div className="lab-row" role="group" aria-label="Replay with">
            <button
              type="button"
              aria-pressed={view === "A"}
              onClick={() => onChange({ view: "A" })}
            >
              Replay with A
            </button>
            <button
              type="button"
              aria-pressed={view === "B"}
              onClick={() => onChange({ view: "B" })}
            >
              Replay with B
            </button>
          </div>
          <ShiftGrid choice={view} chance={chance} />
          <p className="lab-hint">
            <span style={{ color: AMBER }}>●</span> cable incident, 30 min.{" "}
            {view === "A" ? (
              <>
                <span style={{ color: TEAL }}>○</span> prevented in this draw, 6 of 8 at the 75%
                estimate. <span style={{ color: RED }}>■</span> station out all shift.
              </>
            ) : (
              <>The red sliver on Rig 03 is the 12-minute exchange.</>
            )}{" "}
            Dates are invented.
          </p>
          <div className="lab-grid">
            <div className="lab-stat">
              <div>A saves</div>
              <div className="lab-value">{mins(saveA)} min</div>
              <div className="lab-hint">{Math.round(prevented * 100)}% × 8 × 30</div>
            </div>
            <div className="lab-stat">
              <div>B saves</div>
              <div className="lab-value">{mins(saveB)} min</div>
              <div className="lab-hint">{Math.round(chance * 100)}% × (960 − 12)</div>
            </div>
            <div className="lab-stat">
              <div>Better on minutes</div>
              <div className="lab-value">{best ?? "Tie"}</div>
              <div className="lab-hint">
                {best === null
                  ? "within a minute"
                  : best === choice
                    ? "matches your choice"
                    : `you chose ${choice}`}
              </div>
            </div>
          </div>

          <p>
            <strong>New evidence.</strong> The encoder came from a discontinued batch. What is the
            chance of one more outage like it?
          </p>
          <div className="lab-row" role="group" aria-label="Forecasts">
            <button
              type="button"
              aria-pressed={chance === 1}
              onClick={() => onChange({ chance: 100 })}
            >
              Same again, 100%
            </button>
            <button
              type="button"
              aria-pressed={chance === 0.1}
              onClick={() => onChange({ chance: 10 })}
            >
              Supplier’s news, 10%
            </button>
          </div>
          <Slider
            label="Chance of one encoder outage"
            shown={`${Math.round(chance * 100)}%`}
            value={Math.round(chance * 100)}
            min={0}
            max={100}
            step={1}
            onChange={(v) => onChange({ chance: v })}
          />
          <Slider
            label="Cable incidents the reroute prevents"
            shown={`${Math.round(prevented * 100)}%`}
            value={Math.round(prevented * 100)}
            min={0}
            max={100}
            step={5}
            onChange={(v) => onChange({ prevented: v })}
          />
          <FlipChart chance={chance} prevented={prevented} />
          <p role="status">
            <strong>
              {best === null
                ? "The two options tie to within a minute."
                : `${best} wins by ${mins(Math.abs(saveA - saveB))} expected minutes.`}
            </strong>{" "}
            The choice flips when the outage chance crosses {pct(flip)}.{" "}
            {holdsUntil <= 1
              ? `At today’s forecast, A leads only while it prevents more than ${pct(holdsUntil)} of cable incidents.`
              : "At today’s forecast, even a perfect reroute would trail the spare."}
          </p>

          <p>Which missing observation would you pay for first?</p>
          <div
            className="lab-stack"
            style={{ gap: 8 }}
            role="group"
            aria-label="Observation to buy"
          >
            {FIELD_CHECKS.map((q) => (
              <button
                key={q.key}
                type="button"
                style={{ textAlign: "left" }}
                aria-pressed={field?.key === q.key}
                onClick={() => onChange({ field: q.key })}
              >
                {q.name}
              </button>
            ))}
          </div>
          {field && <p role="status">{field.reply}</p>}
          <p>
            B is used up by its first outage, and the failed arm still needs repair, quarantine or
            retirement. If an encoder fault could cause unsafe motion, those arms stop until a
            qualified review clears them. No minute count changes that.
          </p>
        </>
      )}
      <p className="lab-hint">
        Assumes zero or one encoder outage, a fixed expected cable burden, outages that never
        overlap, a validated spare and no installation downtime. All records are invented.
      </p>
    </div>
  );
}
