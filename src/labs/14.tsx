"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

type End = "fail" | "healthy" | "pulled";
type Arm = { id: string; age: number; end: End; start?: number; perDay?: number };
type Row = { id: string; age: number; end: End; at: number; failed: boolean; extra?: boolean };
type LogKey = "three" | "lot" | "pulled";

const LOGS: Record<
  LogKey,
  { name: string; max: number; ticks: number[]; firstStep: number; arms: Arm[] }
> = {
  three: {
    name: "Three arms",
    max: 7,
    ticks: [0, 2, 4, 6],
    firstStep: 1,
    arms: [
      { id: "A", age: 2, end: "fail" },
      { id: "B", age: 4, end: "healthy" },
      { id: "C", age: 6, end: "fail" },
    ],
  },
  lot: {
    name: "The new lot, 8 arms",
    max: 250,
    ticks: [0, 50, 100, 150, 200, 250],
    firstStep: 0,
    // start = install day, perDay = operating hours per day; every healthy arm runs to day 30.
    arms: [
      { id: "N1", age: 20, end: "fail", start: 27, perDay: 10 },
      { id: "N2", age: 35, end: "fail", start: 10, perDay: 7 },
      { id: "N3", age: 240, end: "healthy", start: 1, perDay: 8 },
      { id: "N4", age: 68, end: "fail", start: 12, perDay: 8.5 },
      { id: "N5", age: 120, end: "healthy", start: 16, perDay: 8 },
      { id: "N6", age: 50, end: "healthy", start: 21, perDay: 5 },
      { id: "N7", age: 150, end: "healthy", start: 11, perDay: 7.5 },
      { id: "N8", age: 210, end: "healthy", start: 10, perDay: 10 },
    ],
  },
  pulled: {
    name: "Noisy arms pulled, 10 arms",
    max: 105,
    ticks: [0, 20, 40, 60, 80, 100],
    firstStep: 99,
    arms: [
      ...[1, 2, 3, 4].map((n): Arm => ({ id: `P${n}`, age: 40, end: "pulled" })),
      { id: "P5", age: 60, end: "fail" },
      ...[6, 7, 8, 9, 10].map((n): Arm => ({ id: `P${n}`, age: 100, end: "healthy" })),
    ],
  },
};
const PULL_RULES = [
  {
    key: "censor",
    name: "Ordinary censoring",
    note: "Assumes the noisy four would have fared like the quiet six.",
  },
  {
    key: "worst",
    name: "All would fail before 60 h",
    note: "The noise was a true warning on every arm. This is also the curve for “failure or removal”, which measures time in service.",
  },
  {
    key: "best",
    name: "All would pass 60 h",
    note: "The noise meant nothing. The four arms are credited with reaching 100 h.",
  },
] as const;

type Step = {
  age: number;
  n: number;
  d: number;
  c: number;
  local: number;
  s: number;
  lo: number;
  hi: number;
  num: number;
  den: number;
};
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** Kaplan–Meier product. At a tie, failures are handled before arms that leave. */
function estimate(rows: Row[]): Step[] {
  const ages = [...new Set(rows.map((r) => r.at))].sort((a, b) => a - b);
  let s = 1;
  let green = 0;
  let top = 1;
  let bottom = 1;
  return ages.map((age) => {
    const n = rows.filter((r) => r.at >= age).length;
    const d = rows.filter((r) => r.at === age && r.failed).length;
    const c = rows.filter((r) => r.at === age && !r.failed).length;
    s *= (n - d) / n;
    if (d > 0 && n > d) green += d / (n * (n - d));
    const g = gcd(top * (n - d), bottom * n) || 1;
    top = (top * (n - d)) / g;
    bottom = (bottom * n) / g;
    // Pointwise 95% interval on the log-log scale, undefined at 0 and 1.
    const open = s <= 0 || s >= 1;
    const k = open ? 0 : (1.96 * Math.sqrt(green)) / Math.log(s);
    return {
      age,
      n,
      d,
      c,
      local: (n - d) / n,
      s,
      num: top,
      den: bottom,
      lo: open ? NaN : Math.pow(s, Math.exp(-k)),
      hi: open ? NaN : Math.pow(s, Math.exp(k)),
    };
  });
}
const survivalAt = (steps: Step[], age: number) => steps.filter((p) => p.age <= age).at(-1)?.s ?? 1;
const shown = (p: { s: number; num: number; den: number }) =>
  p.s <= 0 ? "0" : p.den > 1 && p.den < 100 ? `${p.num}/${p.den}` : p.s.toFixed(3);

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

const box: CSSProperties = { minWidth: 0, overflow: "hidden" };
const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";
const AMBER = "var(--warning)";

function EndMark({ x, y, end }: { x: number; y: number; end: End }) {
  if (end === "fail")
    return <path d={`M${x - 4.5},${y - 4.5}l9,9m0,-9l-9,9`} stroke={RED} strokeWidth={2.5} />;
  if (end === "pulled")
    return (
      <path
        d={`M${x},${y - 6}l6,6l-6,6l-6,-6z`}
        fill="var(--background)"
        stroke={AMBER}
        strokeWidth={2}
      />
    );
  return <circle cx={x} cy={y} r={4.5} fill="var(--background)" stroke={TEAL} strokeWidth={2} />;
}

function stairs(steps: Step[], until: number, x: (v: number) => number, y: (v: number) => number) {
  let d = `M${x(0)},${y(1)}`;
  let end = 0;
  for (const p of steps) {
    if (p.age > until) break;
    d += `H${x(p.age).toFixed(1)}V${y(p.s).toFixed(1)}`;
    end = p.age;
  }
  return end < until ? `${d}H${x(until).toFixed(1)}` : d;
}

function RiskFigure({
  rows,
  omitted,
  steps,
  truth,
  cursor,
  max,
  ticks,
  edited,
  band,
}: {
  rows: Row[];
  omitted: Arm[];
  steps: Step[];
  truth: Step[];
  cursor: number;
  max: number;
  ticks: number[];
  edited: boolean;
  band?: { age: number; lo: number; hi: number };
}) {
  const [ref, w] = useWidth();
  const lane = 20;
  const lanes = rows.length + omitted.length;
  const left = 36;
  const right = w - 14;
  const lanesTop = 26;
  const lanesEnd = lanesTop + lanes * lane;
  const top = lanesEnd + 42;
  const base = top + 150;
  const h = base + 40;
  const x = (t: number) => left + (t / max) * (right - left);
  const y = (v: number) => base - v * (base - top);
  const now = steps.filter((p) => p.age <= cursor).at(-1);
  const flip = x(cursor) > w * 0.62;
  const last = steps.at(-1)?.age ?? 0;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${rows.length} rows aligned at operating age zero, above the survivor curve. ${now ? `Just before ${now.age} hours, ${now.n} are at risk. Estimated survival after it is ${now.s.toFixed(3)}.` : "No exit has been counted yet."}`}
      >
        <text x={2} y={14} fill={FG} style={ui}>
          {now ? `At risk just before ${now.age} h: ${now.n}` : `${rows.length} start at age 0`}
        </text>
        {rows.map((r, i) => {
          const yy = lanesTop + i * lane + lane / 2;
          const atRisk = cursor > 0 && r.at >= cursor;
          return (
            <g key={r.id}>
              <text x={left - 6} y={yy + 4} textAnchor="end" fill={r.extra ? RED : FG} style={mono}>
                {r.id}
              </text>
              <rect
                x={x(0)}
                y={yy - 4}
                width={x(r.at) - x(0)}
                height={8}
                fill={r.extra ? RED : TEAL}
                fillOpacity={atRisk || cursor === 0 ? 0.75 : 0.2}
              />
              {r.at > r.age && (
                <line
                  x1={x(r.age)}
                  x2={x(r.at)}
                  y1={yy}
                  y2={yy}
                  stroke="var(--background)"
                  strokeWidth={3}
                  strokeDasharray="4 4"
                />
              )}
              <EndMark
                x={x(r.at)}
                y={yy}
                end={
                  r.failed ? "fail" : r.end === "pulled" && r.at === r.age ? "pulled" : "healthy"
                }
              />
            </g>
          );
        })}
        {omitted.map((a, i) => {
          const yy = lanesTop + (rows.length + i) * lane + lane / 2;
          return (
            <g key={a.id}>
              <text x={left - 6} y={yy + 4} textAnchor="end" fill={MUTED} style={mono}>
                {a.id}
              </text>
              <line x1={x(0)} x2={x(a.age)} y1={yy} y2={yy} stroke={MUTED} strokeDasharray="3 4" />
              <text x={x(0) + 6} y={yy - 3} fill={MUTED} style={mono}>
                erased
              </text>
            </g>
          );
        })}

        <text x={2} y={top - 14} fill={FG} style={ui}>
          Estimated share still running
        </text>
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
            <text x={left - 6} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {v * 100}%
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <text
            key={t}
            x={x(t)}
            y={base + 15}
            textAnchor={x(t) > w - 20 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {t}
          </text>
        ))}
        <text x={(left + right) / 2} y={base + 34} textAnchor="middle" fill={MUTED} style={ui}>
          operating age, h
        </text>
        {band && (
          <g>
            <line
              x1={x(band.age)}
              x2={x(band.age)}
              y1={y(band.hi)}
              y2={y(band.lo)}
              stroke={AMBER}
              strokeWidth={7}
              strokeOpacity={0.45}
            />
            <text x={x(band.age) + 9} y={y(band.hi) - 4} fill={FG} style={mono}>
              {Math.round(band.hi * 100)}%
            </text>
            <text x={x(band.age) + 9} y={y(band.lo) + 13} fill={FG} style={mono}>
              {Math.round(band.lo * 100)}%
            </text>
          </g>
        )}
        {edited && cursor > 0 && (
          <path
            d={stairs(truth, Math.min(cursor, truth.at(-1)?.age ?? 0), x, y)}
            fill="none"
            stroke={MUTED}
            strokeWidth={2}
            strokeDasharray="5 4"
          />
        )}
        {cursor > 0 && (
          <path
            d={stairs(steps, Math.min(cursor, last), x, y)}
            fill="none"
            stroke={TEAL}
            strokeWidth={3}
          />
        )}
        {steps
          .filter((p) => p.age <= cursor && p.c > 0)
          .map((p) => (
            <path key={p.age} d={`M${x(p.age)},${y(p.s) - 6}v12`} stroke={TEAL} strokeWidth={2} />
          ))}
        {cursor > 0 && (
          <line
            x1={x(cursor)}
            x2={x(cursor)}
            y1={lanesTop - 4}
            y2={base}
            stroke={FG}
            strokeDasharray="3 3"
          />
        )}
        {now && !band && (
          <>
            <circle cx={x(now.age)} cy={y(now.s)} r={4.5} fill={FG} />
            <text
              x={x(now.age) + (flip ? -9 : 9)}
              y={y(now.s) + (now.s > 0.85 ? 18 : -9)}
              textAnchor={flip ? "end" : "start"}
              fill={FG}
              style={{ ...mono, fontWeight: 700 }}
            >
              {shown(now)}
            </text>
          </>
        )}
      </svg>
    </div>
  );
}

function Calendar({ arms }: { arms: Arm[] }) {
  const [ref, w] = useWidth();
  const lane = 22;
  const top = 24;
  const base = top + arms.length * lane;
  const left = 36;
  const right = w - 12;
  const x = (day: number) => left + ((day - 1) / 30) * (right - left); // day edges, 1 to 31
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={base + 40}
        viewBox={`0 0 ${w} ${base + 40}`}
        role="img"
        aria-label={`Wall calendar of the same arms. ${arms.map((a) => `${a.id} installed day ${a.start}, ${a.perDay} hours a day, ends at ${a.age} operating hours ${a.end === "fail" ? "in failure" : "still working"}`).join(". ")}.`}
      >
        <text x={2} y={13} fill={FG} style={ui}>
          Installed on different days, run at different paces
        </text>
        {arms.map((a, i) => {
          const yy = top + i * lane + lane / 2;
          const from = a.start ?? 1;
          const to = from + a.age / (a.perDay ?? 8);
          return (
            <g key={a.id}>
              <text x={left - 6} y={yy + 4} textAnchor="end" fill={FG} style={mono}>
                {a.id}
              </text>
              <rect
                x={x(from)}
                y={yy - 4}
                width={x(to) - x(from)}
                height={8}
                fill={TEAL}
                fillOpacity={0.6}
              />
              <EndMark x={x(to)} y={yy} end={a.end} />
              <text
                x={x(from) - 5 < left + 48 ? x(from) + 6 : x(from) - 5}
                y={x(from) - 5 < left + 48 ? yy - 5 : yy + 4}
                textAnchor={x(from) - 5 < left + 48 ? "start" : "end"}
                fill={MUTED}
                style={{ ...mono, fontSize: 10 }}
              >
                {a.perDay} h/d
              </text>
            </g>
          );
        })}
        <line x1={x(31)} x2={x(31)} y1={top - 4} y2={base} stroke={FG} strokeDasharray="3 3" />
        {[1, 10, 20, 30].map((d) => (
          <text
            key={d}
            x={x(d + (d === 30 ? 1 : 0))}
            y={base + 15}
            textAnchor={d === 30 ? "end" : d === 1 ? "start" : "middle"}
            fill={MUTED}
            style={mono}
          >
            day {d}
          </text>
        ))}
        <text x={right} y={base + 33} textAnchor="end" fill={MUTED} style={ui}>
          the study closes at the end of day 30
        </text>
      </svg>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const key: LogKey = value.log === "lot" || value.log === "pulled" ? value.log : "three";
  const log = LOGS[key];
  const rule = PULL_RULES.find((r) => r.key === value.pullRule) ?? PULL_RULES[0];
  const repeat = value[`${key}.repeat`] === true && key !== "pulled";
  const calendar = key === "lot" && value.calendar === true;
  const mark = (a: Arm) => {
    const v = value[`${key}.${a.id}`];
    return v === "out" || v === "fail" || v === "healthy" ? v : a.end;
  };

  const kept = key === "pulled" ? log.arms : log.arms.filter((a) => mark(a) !== "out");
  const omitted = log.arms.filter((a) => !kept.includes(a));
  const rows: Row[] = kept.map((a) => {
    if (a.end === "pulled") {
      return { ...a, at: rule.key === "best" ? 100 : a.age, failed: rule.key === "worst" };
    }
    return { ...a, at: a.age, failed: mark(a) === "fail" };
  });
  const firstFailure = log.arms.find((a) => a.end === "fail")!;
  if (repeat)
    rows.splice(1, 0, {
      id: `${firstFailure.id}′`,
      age: firstFailure.age,
      at: firstFailure.age,
      end: "fail",
      failed: true,
      extra: true,
    });

  const truthRows: Row[] = log.arms.map((a) => ({ ...a, at: a.age, failed: a.end === "fail" }));
  const truth = estimate(truthRows);
  const steps = estimate(rows);
  const edited = key !== "pulled" && (repeat || log.arms.some((a) => mark(a) !== a.end));
  const rawStep = value[`${key}.step`];
  const step = Math.min(
    steps.length,
    Math.max(
      0,
      Math.round(typeof rawStep === "number" && Number.isFinite(rawStep) ? rawStep : log.firstStep),
    ),
  );
  const cursor = step === 0 ? 0 : steps[step - 1].age;
  const now = step === 0 ? undefined : steps[step - 1];
  const visible = steps.slice(0, step);
  const next = steps[step];
  const trueNow = survivalAt(truth, cursor);

  const failedAges = rows.filter((r) => r.failed).map((r) => r.at);
  const meanFailed = failedAges.length
    ? failedAges.reduce((a, b) => a + b, 0) / failedAges.length
    : 0;
  const dropHealthy = () =>
    onChange(
      Object.fromEntries([
        ...log.arms.map((a) => [`${key}.${a.id}`, a.end === "fail" ? "fail" : "out"]),
        [`${key}.repeat`, false],
        [`${key}.step`, 99],
      ]),
    );
  const restore = () =>
    onChange(
      Object.fromEntries([
        ...log.arms.map((a) => [`${key}.${a.id}`, a.end]),
        [`${key}.repeat`, false],
      ]),
    );

  const at60 = (k: (typeof PULL_RULES)[number]["key"]) =>
    survivalAt(
      estimate(
        LOGS.pulled.arms.map((a) => ({
          ...a,
          at: a.end === "pulled" && k === "best" ? 100 : a.age,
          failed: a.end === "fail" || (a.end === "pulled" && k === "worst"),
        })),
      ),
      60,
    );

  const explain = !now
    ? "Everyone starts at risk. Step to the first exit and count who is still running."
    : now.d === 0 && now.n === now.c
      ? `The last arms leave at ${now.age} h with the curve at ${shown(now)}. It says nothing about any later age.`
      : now.d === 0
        ? `Nobody failed at ${now.age} h, so the curve holds at ${shown(now)}. The next failure will be judged against ${now.n - now.c}.`
        : now.s === 0
          ? `Only ${now.n === 1 ? "one arm was" : `${now.n} arms were`} left at risk, and ${now.n === 1 ? "it" : "all"} failed. The plunge to zero rests on that alone.`
          : `${now.d} of ${now.n} at risk failed, so ${now.n - now.d}/${now.n} of the remaining probability survives.`;

  return (
    <div className="lab-stack">
      <p>
        Each arm brings a lifetime or a promise that its lifetime is longer than you saw. Edit the
        log and watch who gets a vote.
      </p>
      <div className="lab-row" role="group" aria-label="Field log">
        {(Object.keys(LOGS) as LogKey[]).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === key}
            onClick={() => onChange({ log: k })}
          >
            {LOGS[k].name}
          </button>
        ))}
      </div>

      {key === "lot" && (
        <div className="lab-row" role="group" aria-label="Clock">
          <button
            type="button"
            aria-pressed={calendar}
            onClick={() => onChange({ calendar: true })}
          >
            Wall calendar
          </button>
          <button
            type="button"
            aria-pressed={!calendar}
            onClick={() => onChange({ calendar: false })}
          >
            Operating age
          </button>
        </div>
      )}

      {key === "pulled" && (
        <>
          <p>
            At 40 h operators pulled four arms that sounded rough. All four still worked. What would
            have happened to them by 60 h?
          </p>
          <div className="lab-row" role="group" aria-label="Assumption about the four pulled arms">
            {PULL_RULES.map((r) => (
              <button
                key={r.key}
                type="button"
                aria-pressed={r.key === rule.key}
                onClick={() => onChange({ pullRule: r.key })}
              >
                {r.name}
              </button>
            ))}
          </div>
        </>
      )}

      {calendar ? (
        <>
          <Calendar arms={log.arms} />
          <p>
            A vertical cut through this picture mixes old arms with new ones. Switch to operating
            age to slide every start to zero.
          </p>
        </>
      ) : (
        <>
          <RiskFigure
            rows={rows}
            omitted={omitted}
            steps={steps}
            truth={truth}
            cursor={cursor}
            max={log.max}
            ticks={log.ticks}
            edited={edited}
            band={
              key === "pulled" && cursor >= 60
                ? { age: 60, lo: at60("worst"), hi: at60("best") }
                : undefined
            }
          />
          <p className="lab-hint">
            <span style={{ color: RED }}>×</span> failed. <span style={{ color: TEAL }}>○</span>{" "}
            left still working.{" "}
            {key === "pulled" && (
              <>
                <span style={{ color: AMBER }}>◇</span> pulled on a warning.{" "}
              </>
            )}
            Solid bars are at risk at the dashed age.
            {edited && " The dashed gray curve uses the full, honest log."}
          </p>
          <div className="lab-row">
            <button
              type="button"
              disabled={step === 0}
              onClick={() => onChange({ [`${key}.step`]: step - 1 })}
            >
              ← Back
            </button>
            <button
              type="button"
              disabled={!next}
              onClick={() => onChange({ [`${key}.step`]: step + 1 })}
            >
              {next ? `Next exit, ${next.age} h →` : "Last exit reached"}
            </button>
            {next && (
              <button type="button" onClick={() => onChange({ [`${key}.step`]: 99 })}>
                Show all
              </button>
            )}
          </div>
          <p role="status">
            <strong>{explain}</strong>
          </p>

          <div className="lab-grid">
            <div className="lab-stat">
              <div>At risk just before</div>
              <div className="lab-value">{now ? now.n : rows.length}</div>
              <div className="lab-hint">{now ? `${now.age} h` : "age 0"}</div>
            </div>
            <div className="lab-stat">
              <div>Survival after</div>
              <div className="lab-value">{now ? shown(now) : "1"}</div>
              <div className="lab-hint">
                {edited && now && Math.abs(trueNow - now.s) > 1e-9
                  ? `honest log says ${trueNow.toFixed(3)}`
                  : now
                    ? `${(now.s * 100).toFixed(1)}%`
                    : "nobody has left yet"}
              </div>
            </div>
            <div className="lab-stat">
              <div>95% interval</div>
              <div className="lab-value">
                {now && Number.isFinite(now.lo)
                  ? `${now.lo.toFixed(2)}–${now.hi.toFixed(2)}`
                  : "none"}
              </div>
              <div className="lab-hint">
                {now && Number.isFinite(now.lo)
                  ? key === "pulled"
                    ? "sampling error only. Doubt about the pulled arms comes on top"
                    : "approximate, at this one age"
                  : "not defined at 0 or 100%"}
              </div>
            </div>
          </div>

          <div className="lab-scroll">
            <table style={{ overflowWrap: "normal" }}>
              <caption className="lab-hint">Risk table, revealed one exit at a time</caption>
              <thead>
                <tr>
                  <th scope="col">Age</th>
                  <th scope="col">At risk</th>
                  <th scope="col">Failed</th>
                  <th scope="col">Left</th>
                  <th scope="col">Local</th>
                  <th scope="col">Survival</th>
                </tr>
              </thead>
              <tbody>
                {visible.length === 0 && (
                  <tr>
                    <td colSpan={6}>No exits counted yet.</td>
                  </tr>
                )}
                {visible.map((p) => (
                  <tr key={p.age}>
                    <th scope="row">{p.age} h</th>
                    <td>{p.n}</td>
                    <td>{p.d}</td>
                    <td>{p.c}</td>
                    <td>
                      {p.n - p.d}/{p.n}
                    </td>
                    <td>
                      {shown(p)}
                      {p.s > 0 && p.s < 1 && p.den < 100 ? ` = ${p.s.toFixed(3)}` : ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {key === "pulled" ? (
            <>
              <p>{rule.note}</p>
              <div className="lab-scroll">
                <table style={{ overflowWrap: "normal" }}>
                  <caption className="lab-hint">Survival past 60 h under each story</caption>
                  <tbody>
                    {PULL_RULES.map((r) => (
                      <tr key={r.key}>
                        <th scope="row">{r.name}</th>
                        <td>{(at60(r.key) * 100).toFixed(0)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>
                The log supports anything from 50% to 90%. More arms pulled under the same rule
                would not narrow that. Running the pulled arms on a matched bench cycle would.
              </p>
            </>
          ) : (
            <>
              <h3>Tamper with the log</h3>
              <div className="lab-row">
                <button type="button" onClick={dropHealthy}>
                  Keep only the failures
                </button>
                <button type="button" disabled={!edited} onClick={restore}>
                  Restore the honest log
                </button>
              </div>
              <div className="lab-scroll">
                <table style={{ overflowWrap: "normal" }}>
                  <thead>
                    <tr>
                      <th scope="col">Arm</th>
                      <th scope="col">Watched to</th>
                      <th scope="col">In the log</th>
                      <th scope="col">Recorded as</th>
                    </tr>
                  </thead>
                  <tbody>
                    {log.arms.map((a) => {
                      const m = mark(a);
                      return (
                        <tr key={a.id}>
                          <th scope="row">{a.id}</th>
                          <td>{a.age} h</td>
                          <td>
                            <input
                              type="checkbox"
                              aria-label={`Keep ${a.id} in the log`}
                              checked={m !== "out"}
                              onChange={(e) =>
                                onChange({ [`${key}.${a.id}`]: e.target.checked ? a.end : "out" })
                              }
                            />
                          </td>
                          <td>
                            <select
                              aria-label={`How ${a.id} left`}
                              value={m === "out" ? a.end : m}
                              disabled={m === "out"}
                              onChange={(e) => onChange({ [`${key}.${a.id}`]: e.target.value })}
                            >
                              <option value="fail">Failed</option>
                              <option value="healthy">Left working</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <label>
                <input
                  type="checkbox"
                  checked={repeat}
                  onChange={(e) => onChange({ [`${key}.repeat`]: e.target.checked })}
                />
                Count {firstFailure.id}’s second ticket, filed from the repair bench, as another arm
              </label>
              <div className="lab-grid">
                <div className="lab-stat">
                  <div>Average of the failures</div>
                  <div className="lab-value">
                    {failedAges.length ? `${meanFailed.toFixed(key === "lot" ? 0 : 1)} h` : "none"}
                  </div>
                  <div className="lab-hint">
                    {key === "lot" && !edited
                      ? "the number on the slide"
                      : "ignores every arm still running"}
                  </div>
                </div>
                <div className="lab-stat">
                  <div>Watched arm-hours</div>
                  <div className="lab-value">{rows.reduce((a, r) => a + r.age, 0)} h</div>
                  <div className="lab-hint">
                    {edited
                      ? `the honest log holds ${log.arms.reduce((a, r) => a + r.age, 0)} h`
                      : "from all arms"}
                  </div>
                </div>
              </div>
              <p role="status">
                {repeat
                  ? `${firstFailure.id}′ never existed. The extra ticket adds a failure and an arm that was never installed.`
                  : omitted.some((a) => a.end !== "fail")
                    ? "An erased arm was running at the earlier failures. Without it, each of those failures looks like a bigger share of the lot."
                    : edited
                      ? "One changed label turned an inequality into an exact lifetime, or the reverse."
                      : "Uncheck a working arm, or mark it failed, and compare the two curves."}
              </p>
            </>
          )}
        </>
      )}
      <p className="lab-hint">
        Assumes the arms are comparable and that leaving says nothing about health, which the third
        log breaks. If a failure and an exit share an age, the failure is counted first. Bench time
        adds no operating age. All arms and hours are invented.
      </p>
    </div>
  );
}
