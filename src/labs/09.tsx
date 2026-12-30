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

/** Extra access, removal and rework for a soldered harness. Matches the lesson's 150 against 40 minutes. */
const SOLDER_EXTRA = 110;
const SOLDERED_LOSS = 2 * 150;
const SERVICEABLE_MIN = 40;

type Kind = "look" | "wait" | "work" | "check" | "open";
type Step = { name: string; from: number; to: number | null; kind: Kind };
type Lane = { steps: Step[]; end: number | null };
type Setup = {
  detect: number;
  wait: number;
  work: number;
  check: number;
  exchange: number;
  serviceable: boolean;
  stocked: boolean;
  spare: boolean;
};

function lane(parts: [string, number | null, Kind][]): Lane {
  const steps: Step[] = [];
  let at = 0;
  for (const [name, minutes, kind] of parts) {
    if (minutes === null) {
      steps.push({ name, from: at, to: null, kind });
      return { steps, end: null };
    }
    if (minutes > 0) steps.push({ name, from: at, to: at + minutes, kind });
    at += minutes;
  }
  return { steps, end: at };
}

/** One technician, one failure, every step in sequence. `tool` scales harness hands-on time only. */
function replay(p: Setup, tool = 1): { station: Lane; arm: Lane } {
  const hands = (p.work + (p.serviceable ? 0 : SOLDER_EXTRA)) * tool;
  const start: [string, number | null, Kind][] = [
    ["Detect and diagnose", p.detect, "look"],
    ["Wait", p.wait, "wait"],
  ];
  const repair: [string, number | null, Kind][] = p.stocked
    ? [
        ["Harness work", hands, "work"],
        ["Validate", p.check, "check"],
      ]
    : [["No compatible part", null, "open"]];
  if (!p.spare) {
    const both = lane([...start, ...repair]);
    return { station: both, arm: both };
  }
  return {
    station: lane([...start, ["Exchange arm", p.exchange, "work"], ["Validate", p.check, "check"]]),
    arm: lane([
      ...start,
      ["Come off the rig", p.exchange, "work"],
      ...(p.stocked ? [["Bench queue", p.check, "wait"] as [string, number, Kind]] : []),
      ...repair,
    ]),
  };
}

const mins = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)} min`;
const FILL: Record<Kind, { fill: string; opacity: number }> = {
  look: { fill: MUTED, opacity: 0.45 },
  wait: { fill: MUTED, opacity: 0.18 },
  work: { fill: TEAL, opacity: 0.85 },
  check: { fill: TEAL, opacity: 0.35 },
  open: { fill: RED, opacity: 0.14 },
};
const SHORT: Record<string, string> = {
  "Detect and diagnose": "Find",
  Wait: "Wait",
  "Harness work": "Work",
  Validate: "Check",
  "Exchange arm": "Swap",
  "Come off the rig": "Off",
  "Bench queue": "Queue",
  "No compatible part": "No part",
};

function axis(max: number) {
  const step = max <= 90 ? 15 : max <= 180 ? 30 : max <= 360 ? 60 : 120;
  const top = Math.ceil(max / step) * step;
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, i) => i * step) };
}

function laneText(l: Lane, clock: number) {
  const steps = l.steps
    .map((s) => `${s.name} ${s.to === null ? "open" : mins(s.to - s.from)}`)
    .join(", ");
  return `${steps}. ${l.end === null ? `Still open after ${clock} min` : `Finished at ${mins(l.end)}`}.`;
}

function Timelines({
  station,
  arm,
  clock,
  spare,
}: {
  station: Lane;
  arm: Lane;
  clock: number;
  spare: boolean;
}) {
  const [ref, w] = useWidth();
  const h = 194;
  const left = 4;
  const right = w - 14;
  const { top, ticks } = axis(Math.max(60, clock, station.end ?? 0, arm.end ?? 0));
  const x = (t: number) => left + (t / top) * (right - left);
  const row = (name: string, l: Lane, y: number, done: string) => (
    <g>
      <text x={left} y={y - 7} fill={FG} style={{ ...ui, fontWeight: 600 }}>
        {name}
      </text>
      <text
        x={right}
        y={y - 7}
        textAnchor="end"
        fill={l.end === null ? RED : TEAL}
        stroke="var(--background)"
        strokeWidth={4}
        paintOrder="stroke"
        style={{ ...ui, fontWeight: 600 }}
      >
        {l.end === null ? `open, ≥ ${clock} min` : `${done} ${mins(l.end)}`}
      </text>
      {l.steps.map((s) => {
        const open = s.to === null;
        const a = x(s.from);
        const b = open ? Math.max(a + 10, x(Math.max(clock, s.from))) : x(s.to ?? 0);
        const f = FILL[s.kind];
        const label = SHORT[s.name];
        const wide = b - a > label.length * 7 + 8;
        const strong = s.kind === "work";
        return (
          <g key={s.name}>
            <rect
              x={a}
              y={y}
              width={Math.max(1.5, b - a)}
              height={32}
              fill={f.fill}
              fillOpacity={f.opacity}
              stroke={open ? RED : "var(--background)"}
              strokeDasharray={open ? "4 3" : undefined}
            />
            {open && (
              <path d={`M${b - 1},${y + 9} l8,7 l-8,7`} fill="none" stroke={RED} strokeWidth={2} />
            )}
            {wide && (
              <text
                x={(a + b) / 2}
                y={y + 20}
                textAnchor="middle"
                fill={strong ? "var(--on-link)" : FG}
                style={ui}
              >
                {label}
              </text>
            )}
          </g>
        );
      })}
      {l.end !== null && l.end < top && (
        <line x1={x(l.end)} x2={right} y1={y + 16} y2={y + 16} stroke={TEAL} strokeWidth={3} />
      )}
    </g>
  );
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Rig 12: ${laneText(station, clock)} Original arm: ${laneText(arm, clock)}`}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={22} y2={158} stroke={LINE} />
            <text
              x={x(t)}
              y={173}
              textAnchor={t === 0 ? "start" : t === top ? "end" : "middle"}
              fill={MUTED}
              style={mono}
            >
              {t}
            </text>
          </g>
        ))}
        <line
          x1={x(clock)}
          x2={x(clock)}
          y1={24}
          y2={158}
          stroke={FG}
          strokeWidth={1.5}
          strokeDasharray="3 3"
        />
        {row("Rig 12", station, 24, "collecting at")}
        {row(
          spare ? "Original arm, on the bench" : "Original arm, on the rig",
          arm,
          100,
          "repaired at",
        )}
        <text x={(left + right) / 2} y={189} textAnchor="middle" fill={MUTED} style={ui}>
          minutes since the camera went dark
        </text>
      </svg>
    </div>
  );
}

function ArmShape({
  x,
  y,
  broken,
  serviceable,
  ghost,
}: {
  x: number;
  y: number;
  broken: boolean;
  serviceable: boolean;
  ghost?: boolean;
}) {
  return (
    <g transform={`translate(${x} ${y})`} opacity={ghost ? 0.25 : 1}>
      <rect x={-13} y={-6} width={26} height={6} fill={MUTED} />
      <path
        d="M0,-6 L-10,-34 L20,-52 L38,-34"
        fill="none"
        stroke={FG}
        strokeWidth={5}
        strokeLinejoin="round"
      />
      <rect x={32} y={-34} width={12} height={9} fill={FG} />
      {broken ? (
        <path
          d="M-4,-8 L-17,-36 L3,-52 M11,-58 L22,-60 L45,-38"
          fill="none"
          stroke={RED}
          strokeWidth={2}
        />
      ) : (
        <path d="M-4,-8 L-17,-36 L20,-60 L45,-38" fill="none" stroke={TEAL} strokeWidth={2} />
      )}
      {serviceable ? (
        <rect
          x={-21}
          y={-40}
          width={9}
          height={9}
          fill="var(--background)"
          stroke={broken ? RED : TEAL}
          strokeWidth={2}
        />
      ) : (
        <circle cx={-17} cy={-36} r={4} fill={broken ? RED : TEAL} />
      )}
    </g>
  );
}

function Floor({
  station,
  arm,
  clock,
  setup,
}: {
  station: Lane;
  arm: Lane;
  clock: number;
  setup: Setup;
}) {
  const [ref, w] = useWidth();
  const h = 128;
  const up = station.end !== null && clock >= station.end;
  const fixed = arm.end !== null && clock >= arm.end;
  const off = setup.spare && clock >= setup.detect + setup.wait + setup.exchange;
  const now = (l: Lane) =>
    l.steps.find((s) => clock >= s.from && (s.to === null || clock < s.to))?.name;
  const mid = w / 2;
  const rigText = up ? "Collecting" : (now(station) ?? "Dark");
  const benchText = !off ? "Empty" : fixed ? "Ready as the next spare" : (now(arm) ?? "Waiting");
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`At ${clock} minutes. Rig 12: ${rigText}. Bench: ${off ? `original arm, ${benchText}` : "empty"}.`}
      >
        <rect
          x={1}
          y={1}
          width={mid - 6}
          height={h - 2}
          fill="none"
          stroke={up ? TEAL : RED}
          strokeWidth={up ? 2 : 1.5}
        />
        <rect
          x={mid + 5}
          y={1}
          width={mid - 6}
          height={h - 2}
          fill="none"
          stroke={LINE}
          strokeWidth={1.5}
        />
        <text x={10} y={19} fill={FG} style={{ ...ui, fontWeight: 600 }}>
          Rig 12
        </text>
        <text x={mid + 14} y={19} fill={FG} style={{ ...ui, fontWeight: 600 }}>
          Bench
        </text>
        <ArmShape x={mid / 2 - 14} y={100} broken={!off && !up} serviceable={setup.serviceable} />
        {off && (
          <ArmShape x={mid * 1.5 - 10} y={100} broken={!fixed} serviceable={setup.serviceable} />
        )}
        <text x={10} y={118} fill={up ? TEAL : RED} style={ui}>
          {rigText}
        </text>
        <text x={mid + 14} y={118} fill={MUTED} style={ui}>
          {benchText}
        </text>
      </svg>
    </div>
  );
}

function Savings({ rows, clock }: { rows: { name: string; end: number | null }[]; clock: number }) {
  const [ref, w] = useWidth();
  const h = rows.length * 46 + 4;
  const max = Math.max(1, ...rows.map((r) => r.end ?? Math.max(clock, 1)));
  const x = (t: number) => (t / max) * (w - 74);
  return (
    <div ref={ref} style={{ minWidth: 0 }}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={rows
          .map(
            (r) =>
              `${r.name}: ${r.end === null ? `at least ${clock} minutes, no finish` : mins(r.end)}`,
          )
          .join(". ")}
      >
        {rows.map((r, i) => {
          const len = Math.max(2, x(r.end ?? Math.max(clock, 1)));
          return (
            <g key={r.name} transform={`translate(0 ${i * 46})`}>
              <text x={0} y={13} fill={FG} style={ui}>
                {r.name}
              </text>
              <rect
                x={0}
                y={19}
                width={len}
                height={18}
                fill={r.end === null ? RED : i === 0 ? MUTED : TEAL}
                fillOpacity={r.end === null ? 0.25 : i === 0 ? 0.45 : 0.85}
              />
              <text x={len + 7} y={32} fill={FG} style={{ ...mono, fontWeight: 700 }}>
                {r.end === null ? `≥ ${clock}` : mins(r.end)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const setup: Setup = {
    detect: num(value.detect, 5, 0, 60),
    wait: num(value.wait, 40, 0, 240),
    work: num(value.work, 10, 2, 120),
    check: num(value.check, 5, 0, 60),
    exchange: num(value.exchange, 9, 3, 60),
    serviceable: value.serviceable !== false,
    stocked: value.stocked !== false,
    spare: value.spare === true,
  };
  const clock = num(value.clock, 60, 0, 480);
  const guess = value.guess === "tool" || value.guess === "wait" ? value.guess : null;
  const connector = num(value.connector, 3, 1, 12);

  const base = replay(setup);
  const tool = replay(setup, 0.5);
  const noWait = replay({ ...setup, wait: 0 });
  const { station, arm } = base;
  const hands = setup.work + (setup.serviceable ? 0 : SOLDER_EXTRA);
  const saved = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
  const toolSaves = saved(station.end, tool.station.end);
  const waitSaves = saved(station.end, noWait.station.end);
  const armToolSaves = saved(arm.end, tool.arm.end);
  const show = (v: number | null) => (v === null ? "nothing you can count" : mins(v));

  const events = [
    ...new Set([
      station.end,
      arm.end,
      ...station.steps.map((s) => s.from),
      ...arm.steps.map((s) => s.from),
    ]),
  ]
    .filter((t): t is number => t !== null && t > clock && t <= 480)
    .sort((a, b) => a - b);

  const verdict =
    station.end === null
      ? `No compatible part and no spare arm. After ${clock} min the ticket is at least ${clock} min old and has no finish time.`
      : arm.end === null
        ? `The rig is back after ${mins(station.end)}. The original arm still has an open ticket, so the next failure has no spare behind it.`
        : setup.spare
          ? `The rig is back after ${mins(station.end)}. The original arm becomes the next spare at ${mins(arm.end)}.`
          : `The rig loses ${mins(station.end)}. Hands-on work is ${mins(hands)} of it.`;

  const loss = connector * SERVICEABLE_MIN;

  return (
    <div className="lab-stack">
      <p>
        Rig 12 loses its wrist camera to a torn harness. One technician handles the job. Set each
        step, then follow the rig and the failed arm as separate tickets.
      </p>

      <div
        className="lab-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))" }}
      >
        <Slider
          label="Detect and diagnose"
          shown={mins(setup.detect)}
          value={setup.detect}
          min={0}
          max={60}
          step={1}
          onChange={(v) => onChange({ detect: v })}
        />
        <Slider
          label="Wait for the technician"
          shown={mins(setup.wait)}
          value={setup.wait}
          min={0}
          max={240}
          step={5}
          onChange={(v) => onChange({ wait: v })}
        />
        <Slider
          label="Hands-on harness work"
          shown={mins(setup.work)}
          value={setup.work}
          min={2}
          max={120}
          step={1}
          onChange={(v) => onChange({ work: v })}
        />
        <Slider
          label="Validate"
          shown={mins(setup.check)}
          value={setup.check}
          min={0}
          max={60}
          step={1}
          onChange={(v) => onChange({ check: v })}
        />
      </div>
      <div className="lab-grid">
        <Choice
          label="Harness design"
          value={setup.serviceable ? "plug" : "solder"}
          options={[
            ["plug", "Serviceable"],
            ["solder", "Soldered"],
          ]}
          onChange={(v) => onChange({ serviceable: v === "plug" })}
        />
        <Choice
          label="Compatible harness"
          value={setup.stocked ? "yes" : "no"}
          options={[
            ["yes", "On the shelf"],
            ["no", "Unavailable"],
          ]}
          onChange={(v) => onChange({ stocked: v === "yes" })}
        />
        <Choice
          label="Validated whole arm"
          value={setup.spare ? "yes" : "no"}
          options={[
            ["no", "None"],
            ["yes", "Exchange it"],
          ]}
          onChange={(v) => onChange({ spare: v === "yes" })}
        />
      </div>
      {!setup.serviceable && (
        <p className="lab-hint">
          Soldered adds {SOLDER_EXTRA} min of access, removal and rework to the hands-on step.
        </p>
      )}
      {setup.spare && (
        <Slider
          label="Exchange the whole arm"
          shown={mins(setup.exchange)}
          value={setup.exchange}
          min={3}
          max={60}
          step={1}
          onChange={(v) => onChange({ exchange: v })}
        />
      )}

      <Timelines station={station} arm={arm} clock={clock} spare={setup.spare} />
      <Slider
        label="Replay clock"
        shown={`${clock} min`}
        value={clock}
        min={0}
        max={480}
        step={1}
        onChange={(v) => onChange({ clock: v })}
      />
      <div className="lab-row">
        <button type="button" onClick={() => onChange({ clock: 0 })}>
          Back to the failure
        </button>
        <button
          type="button"
          disabled={!events.length}
          onClick={() => onChange({ clock: events[0] })}
        >
          Next event
        </button>
        <button type="button" onClick={() => onChange({ clock: Math.min(480, clock + 60) })}>
          An hour later
        </button>
      </div>
      <Floor station={station} arm={arm} clock={clock} setup={setup} />
      {setup.spare && (
        <p className="lab-hint">
          The replay charges the full diagnosis before the exchange. A quick check that the fault is
          in the arm would be shorter.
          {setup.stocked &&
            " The failed arm queues until the technician finishes validating the rig, so its bench queue equals the validation time."}
        </p>
      )}

      <div className="lab-grid">
        <Stat
          label="Rig 12 outage"
          value={station.end === null ? `≥ ${clock} min` : mins(station.end)}
          hint={station.end === null ? "still open" : "failure to valid capture"}
        />
        <Stat
          label="Original arm ticket"
          value={arm.end === null ? `≥ ${clock} min` : mins(arm.end)}
          hint={arm.end === null ? "still open" : "failure to repaired arm"}
        />
        <Stat
          label="Hands-on harness work"
          value={setup.stocked ? mins(hands) : "not started"}
          hint={
            !setup.stocked
              ? "no harness to fit"
              : setup.serviceable
                ? "one part of the ticket"
                : `${SOLDER_EXTRA} min of it is access and rework`
          }
        />
      </div>
      <p role="status">
        <strong>{verdict}</strong>
      </p>

      <h3>Two improvements are on offer</h3>
      <Choice
        label="Which one gives Rig 12 more time back with these settings?"
        value={guess}
        options={[
          ["tool", "Halve the hands-on work"],
          ["wait", "Remove the wait"],
        ]}
        onChange={(v) => onChange({ guess: v })}
      />
      {guess && (
        <>
          <Savings
            clock={clock}
            rows={[
              { name: "Outage as set", end: station.end },
              { name: "Hands-on work halved", end: tool.station.end },
              { name: "Wait removed", end: noWait.station.end },
            ]}
          />
          <p>
            The faster tool saves the rig <strong>{show(toolSaves)}</strong>. Removing the wait
            saves <strong>{show(waitSaves)}</strong>.{" "}
            {toolSaves === null
              ? "Neither change produces the missing harness. Try the whole arm."
              : setup.spare
                ? `The harness is repaired after the rig is already running.${armToolSaves === null ? " Its ticket cannot close without a part." : ` The tool releases the original arm ${mins(armToolSaves)} sooner, which helps the next outage.`}`
                : toolSaves === waitSaves
                  ? "They tie at these settings."
                  : toolSaves > (waitSaves ?? 0) === (guess === "tool")
                    ? "You picked the larger saving."
                    : "The other choice saves more here."}
          </p>
          <p className="lab-hint">
            {setup.stocked && !setup.spare && setup.serviceable
              ? "Now try the soldered harness, make the part unavailable, or exchange the whole arm, and watch these bars again."
              : "Change one thing back at a time and see which choice moves the bars."}
          </p>
        </>
      )}

      <h3>Complication: the connector can fail too</h3>
      <p>
        The lesson’s trial fleet loses 150 min per soldered harness fault and {SERVICEABLE_MIN} min
        per serviceable one. The soldered design fails twice per 1,000 h. Raise the connector’s
        fault rate until it gives the advantage back.
      </p>
      <p className="lab-hint">
        Those figures assume a 20 min wait. The replay above starts at 40 min, so its soldered
        outage reads 170 min until you shorten the wait.
      </p>
      <Slider
        label="Serviceable harness interruptions"
        shown={`${connector} per 1,000 h`}
        value={connector}
        min={1}
        max={12}
        step={0.5}
        onChange={(v) => onChange({ connector: v })}
      />
      <div className="lab-grid">
        <Stat
          label="Soldered"
          value={mins(SOLDERED_LOSS)}
          hint="lost per 1,000 h, 2 interruptions"
        />
        <Stat
          label="Serviceable"
          value={mins(loss)}
          hint={`lost per 1,000 h, ${connector} interruptions`}
        />
      </div>
      <p>
        {loss < SOLDERED_LOSS
          ? `Serviceable still loses ${mins(SOLDERED_LOSS - loss)} less${connector > 2 ? ", although it stops the rig more often. A long continuous take may care about that." : "."}`
          : loss === SOLDERED_LOSS
            ? "Break-even. At 7.5 interruptions per 1,000 h the two designs lose the same time."
            : `The connector now costs ${mins(loss - SOLDERED_LOSS)} more. Quick repairs no longer make up for the extra faults.`}
      </p>
      <p className="lab-hint">
        Assumptions: durations are fixed, steps never overlap and one technician has one job. The
        spare fits and passes validation. All values are invented.
      </p>
    </div>
  );
}
