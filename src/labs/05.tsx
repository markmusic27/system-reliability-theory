"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const SCALE_H = 100;
const RUN_H = 10;
const COHORT = 100;
const X_MAX = 220;
const WEAK_LIFE_H = 20;
const STRONG_LIFE_H = 400;
const CHECK_H = 0.5;
const CRATED = 11;
const BENCH_SLOTS = 4;

const survival = (t: number, k: number) => Math.exp(-Math.pow(t / SCALE_H, k));
/** 1 - S(a+m)/S(a), written with cumulative hazards so it stays finite when S(a) is tiny. */
const nextRunRisk = (a: number, k: number, m = RUN_H) =>
  1 - Math.exp(Math.pow(a / SCALE_H, k) - Math.pow((a + m) / SCALE_H, k));
/** Mean bench time per arm when failed arms leave at once: integral of S from 0 to a. */
function meanBenchHours(a: number, k: number) {
  const n = 1200;
  let sum = 0;
  // t = a u² removes the steep start for shapes below 1.
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    sum += survival(a * u * u, k) * 2 * u;
  }
  return (a * sum) / n;
}

const GUESSES = [
  { id: "up", name: "It rises" },
  { id: "same", name: "It stays the same" },
  { id: "down", name: "It falls" },
] as const;

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const pct = (v: number, d = 1) => `${(100 * v).toFixed(d)}%`;
const whole = (v: number) => Math.round(v).toLocaleString("en-US");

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

function curve(
  fn: (t: number) => number,
  x: (t: number) => number,
  y: (v: number) => number,
  from: number,
  to: number,
) {
  const n = 160;
  let d = "";
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const t = from + (to - from) * u * u;
    d += `${i ? "L" : "M"}${x(t).toFixed(1)},${y(fn(t)).toFixed(1)}`;
  }
  return d;
}

function SurvivalZoom({ age, shape }: { age: number; shape: number }) {
  const [ref, w] = useWidth();
  const h = 262;
  const top = 34;
  const base = 218;
  const left = 36;
  const barW = w < 420 ? 44 : 64;
  const barX = w - barW - 2;
  const right = barX - (w < 420 ? 34 : 74);
  const x = (t: number) => left + (t / X_MAX) * (right - left);
  const y = (v: number) => base - v * (base - top);
  const s0 = survival(age, shape);
  const s1 = survival(age + RUN_H, shape);
  const risk = nextRunRisk(age, shape);
  const xa = x(age);
  const xb = x(age + RUN_H);
  const cut = y(1 - risk);
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        style={{ display: "block" }}
        aria-label={`Survival curve for Weibull shape ${shape.toFixed(1)}. ${pct(s0)} of arms reach ${age} hours and ${pct(s1)} reach ${age + RUN_H} hours. Rescaled to survivors only, ${pct(risk, 2)} fail during the next 10 hours.`}
      >
        <text x={left} y={14} fill={FG} style={ui}>
          All arms received
        </text>
        <text x={w - 2} y={14} textAnchor="end" fill={FG} style={ui}>
          Survivors = 100%
        </text>
        {[0, 0.5, 1].map((v) => (
          <g key={v}>
            <line x1={left} x2={right} y1={y(v)} y2={y(v)} stroke={LINE} />
            <text x={left - 5} y={y(v) + 4} textAnchor="end" fill={MUTED} style={mono}>
              {v * 100}
            </text>
          </g>
        ))}
        {[0, 100, 200].map((t) => (
          <text key={t} x={x(t)} y={base + 15} textAnchor="middle" fill={MUTED} style={mono}>
            {t}
          </text>
        ))}
        <text x={(left + right) / 2} y={base + 33} textAnchor="middle" fill={MUTED} style={ui}>
          operating age, h
        </text>
        {/* time already spent on the bench */}
        <rect
          x={x(0)}
          y={top}
          width={Math.max(0, xa - x(0))}
          height={base - top}
          fill="var(--muted-foreground)"
          fillOpacity={0.12}
        />
        {/* zoom from the survivors to a full bar */}
        <polygon
          points={`${xb},${y(s0)} ${barX},${y(1)} ${barX},${base} ${xb},${base}`}
          fill={TEAL}
          fillOpacity={0.09}
        />
        <polygon
          points={`${xb},${y(s0)} ${barX},${y(1)} ${barX},${cut} ${xb},${y(s1)}`}
          fill={RED}
          fillOpacity={0.24}
        />
        <rect
          x={xa}
          y={y(s0)}
          width={xb - xa}
          height={Math.max(1, y(s1) - y(s0))}
          fill={RED}
          fillOpacity={0.55}
        />
        <path
          d={curve((t) => survival(t, shape), x, y, 0, X_MAX)}
          fill="none"
          stroke={TEAL}
          strokeWidth={2.5}
        />
        <line x1={xa} x2={xa} y1={top} y2={base} stroke={FG} strokeDasharray="3 3" />
        <circle cx={xa} cy={y(s0)} r={4.5} fill={FG} />
        <text
          x={xa + (age > 120 ? -5 : 5)}
          y={top + 11}
          textAnchor={age > 120 ? "end" : "start"}
          fill={FG}
          style={mono}
        >
          {age} h
        </text>
        <rect
          x={barX}
          y={top}
          width={barW}
          height={base - top}
          fill={TEAL}
          fillOpacity={0.22}
          stroke={FG}
        />
        <rect
          x={barX}
          y={top}
          width={barW}
          height={cut - top}
          fill={RED}
          fillOpacity={0.65}
          stroke={FG}
        />
        <text
          x={barX + barW / 2}
          y={cut > base - 24 ? cut - 6 : cut + 15}
          textAnchor="middle"
          fill={FG}
          style={{ ...mono, fontWeight: 700 }}
        >
          {pct(risk)}
        </text>
        <text x={barX + barW / 2} y={base + 15} textAnchor="middle" fill={MUTED} style={ui}>
          next 10 h
        </text>
      </svg>
    </div>
  );
}

function RiskByAge({
  age,
  lines,
  label,
  max,
}: {
  age: number;
  max: number;
  label: string;
  lines: {
    name: string;
    fn: (t: number) => number;
    color: string;
    dash?: string;
    mark?: boolean;
  }[];
}) {
  const [ref, w] = useWidth();
  const h = 214;
  const top = 12;
  const base = 170;
  const left = 40;
  const right = w - 10;
  const x = (t: number) => left + (t / 200) * (right - left);
  const y = (v: number) => base - (Math.min(v, max) / max) * (base - top);
  return (
    <div style={box}>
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
          aria-label={label}
          style={{ display: "block" }}
        >
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={left} x2={right} y1={y(f * max)} y2={y(f * max)} stroke={LINE} />
              <text x={left - 5} y={y(f * max) + 4} textAnchor="end" fill={MUTED} style={mono}>
                {Math.round(f * max * 100)}%
              </text>
            </g>
          ))}
          {[0, 50, 100, 150, 200].map((t) => (
            <text
              key={t}
              x={x(t)}
              y={base + 15}
              textAnchor={t === 200 ? "end" : "middle"}
              fill={MUTED}
              style={mono}
            >
              {t}
            </text>
          ))}
          <text x={(left + right) / 2} y={base + 34} textAnchor="middle" fill={MUTED} style={ui}>
            age when the 10 h run starts, h
          </text>
          <line x1={x(age)} x2={x(age)} y1={top} y2={base} stroke={FG} strokeDasharray="3 3" />
          {lines.map((l) => (
            <path
              key={l.name}
              d={curve(l.fn, x, y, 0, 200)}
              fill="none"
              stroke={l.color}
              strokeWidth={2.5}
              strokeDasharray={l.dash}
            />
          ))}
          {lines
            .filter((l) => l.mark)
            .map((l) => {
              const v = l.fn(age);
              // Sit below a rising curve, unless that would run into the axis.
              const low = y(v) < top + 20 || (l.fn(age + 1) > v + 1e-6 && y(v) < base - 26);
              return (
                <g key={l.name}>
                  <circle
                    cx={x(age)}
                    cy={y(v)}
                    r={5}
                    fill={l.color}
                    stroke="var(--background)"
                    strokeWidth={2}
                  />
                  <text
                    x={x(age) + (age > 140 ? -9 : 9)}
                    y={y(v) + (low ? 18 : -9)}
                    textAnchor={age > 140 ? "end" : "start"}
                    fill={FG}
                    stroke="var(--background)"
                    strokeWidth={4}
                    paintOrder="stroke"
                    style={{ ...mono, fontWeight: 700 }}
                  >
                    {pct(v)}
                  </text>
                </g>
              );
            })}
        </svg>
      </div>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const age = num(value.age, 48, 0, 200);
  const shape = num(value.shape, 1, 0.5, 3);
  const revealed = value.revealed === true;
  const weakPct = num(value.weakPct, 20, 0, 60);
  const sensitivity = num(value.sensitivity, 80, 0, 100);
  const guess = GUESSES.find((g) => g.id === value.crateGuess);
  const falseReject = num(value.falseReject, 5, 0, 50);

  const fresh = nextRunRisk(0, shape);
  const risk = nextRunRisk(age, shape);
  const lost = COHORT * (1 - survival(age, shape));
  const bench = COHORT * meanBenchHours(age, shape);
  const change = 100 * (risk - fresh);
  const riskPeak = Math.max(nextRunRisk(0, shape), nextRunRisk(200, shape));
  const riskMax = Math.max(0.2, Math.min(1, Math.ceil(riskPeak * 10) / 10));

  const verdict =
    age === 0
      ? "No bench time yet. This is the risk straight out of the box."
      : shape === 1
        ? `Bench time bought nothing for the next run. It is still ${pct(risk, 2)}, and the screen used up arms to get there.`
        : shape < 1
          ? `Survivors of ${age} h are safer in their next run by ${Math.abs(change).toFixed(1)} points. Weigh that against the arms and hours spent.`
          : `The screen made things worse. Survivors carry ${change.toFixed(1)} points more risk into the next run because they have worn.`;

  // Mixed batch: each class has a constant hazard, so no individual arm improves with age.
  const weak = weakPct / 100;
  const weakRisk = 1 - Math.exp(-RUN_H / WEAK_LIFE_H);
  const strongRisk = 1 - Math.exp(-RUN_H / STRONG_LIFE_H);
  const mixture = (t: number) => {
    const a = weak * Math.exp(-t / WEAK_LIFE_H);
    const b = (1 - weak) * Math.exp(-t / STRONG_LIFE_H);
    return (a * weakRisk + b * strongRisk) / (a + b);
  };
  const plans = [
    { name: "Deploy untested", weakOut: COHORT * weak, strongOut: COHORT * (1 - weak), hours: 0 },
    {
      name: `Screen ${age} h`,
      weakOut: COHORT * weak * Math.exp(-age / WEAK_LIFE_H),
      strongOut: COHORT * (1 - weak) * Math.exp(-age / STRONG_LIFE_H),
      hours:
        COHORT *
        (weak * WEAK_LIFE_H * (1 - Math.exp(-age / WEAK_LIFE_H)) +
          (1 - weak) * STRONG_LIFE_H * (1 - Math.exp(-age / STRONG_LIFE_H))),
    },
    {
      name: "30 min signal check",
      weakOut: COHORT * weak * (1 - sensitivity / 100),
      strongOut: COHORT * (1 - weak) * (1 - falseReject / 100),
      hours: COHORT * CHECK_H,
    },
  ].map((p) => ({
    ...p,
    shipped: p.weakOut + p.strongOut,
    goodLost: COHORT * (1 - weak) - p.strongOut,
    risk: (p.weakOut * weakRisk + p.strongOut * strongRisk) / (p.weakOut + p.strongOut),
  }));

  return (
    <div className="lab-stack">
      <p>
        A fictional batch of 100 arms arrives. Life follows a Weibull curve with its scale held at
        100 h. Every arm that passes inspection gets the same 10 h run next. Only the bench time
        before that run changes.
      </p>

      <div className="lab-grid">
        <Slider
          label="Age when the run starts"
          shown={`${age} h`}
          value={age}
          min={0}
          max={200}
          step={4}
          onChange={(v) => onChange({ age: v })}
        />
        <Slider
          label="Weibull shape"
          shown={shape.toFixed(1)}
          value={shape}
          min={0.5}
          max={3}
          step={0.1}
          onChange={(v) => onChange({ shape: Math.round(v * 10) / 10 })}
        />
      </div>
      <div className="lab-row" role="group" aria-label="Shape presets">
        {(
          [
            [0.5, "Early failures · 0.5"],
            [1, "Ageless · 1.0"],
            [2, "Wear · 2.0"],
          ] as const
        ).map(([k, name]) => (
          <button
            key={k}
            type="button"
            aria-pressed={shape === k}
            onClick={() => onChange({ shape: k })}
          >
            {name}
          </button>
        ))}
      </div>

      <SurvivalZoom age={age} shape={shape} />
      <p className="lab-hint">
        Gray is bench time. The small red step is the share of the original batch that fails in the
        next 10 h. The bar rescales it to the arms still running, which is the number a shift faces.
      </p>

      <div className="lab-grid">
        <div className="lab-stat">
          <div>Next run, new arm</div>
          <div className="lab-value">{pct(fresh, 2)}</div>
        </div>
        <div className="lab-stat">
          <div>Next run, after {age} h</div>
          <div className="lab-value">{pct(risk, 2)}</div>
        </div>
        <div className="lab-stat">
          <div>Change</div>
          <div className="lab-value">
            {change > 0 ? "+" : ""}
            {(Math.abs(change) < 0.005 ? 0 : change).toFixed(2)} pts
          </div>
        </div>
      </div>
      <p role="status">
        <strong>{verdict}</strong>
      </p>

      <h3>Risk of the same 10 h run at every age</h3>
      <RiskByAge
        age={age}
        max={riskMax}
        label={`Conditional risk of a 10 hour run against starting age for shape ${shape.toFixed(1)}: ${pct(fresh)} at age 0, ${pct(risk)} at ${age} hours, ${pct(nextRunRisk(200, shape))} at 200 hours. Shape 1 stays at 9.52 percent.`}
        lines={[
          { name: "Shape 1, always 9.52%", fn: () => nextRunRisk(0, 1), color: MUTED, dash: "5 4" },
          {
            name: `Your shape, ${shape.toFixed(1)}`,
            fn: (t) => nextRunRisk(t, shape),
            color: TEAL,
            mark: true,
          },
        ]}
      />

      <div>
        <button
          type="button"
          aria-expanded={revealed}
          onClick={() => onChange({ revealed: !revealed })}
        >
          {revealed ? "Hide the cost of the screen" : "Reveal the cost of the screen"}
        </button>
      </div>
      {revealed && (
        <>
          <div className="lab-grid">
            <div className="lab-stat">
              <div>Arms failed on the bench</div>
              <div className="lab-value">{lost.toFixed(1)}</div>
              <div className="lab-hint">expected, of 100</div>
            </div>
            <div className="lab-stat">
              <div>Bench time used</div>
              <div className="lab-value">{whole(bench)} h</div>
              <div className="lab-hint">failed arms leave at once</div>
            </div>
            <div className="lab-stat">
              <div>Bench time reserved</div>
              <div className="lab-value">{whole(COHORT * age)} h</div>
              <div className="lab-hint">if every slot is held to the end</div>
            </div>
          </div>
          <p>
            {age === 0
              ? "The 11 arms stacked by the door could all go to work now."
              : `The ${CRATED} arms stacked by the door share ${BENCH_SLOTS} bench slots. That is ${Math.ceil(CRATED / BENCH_SLOTS)} loads of ${age} h, so up to ${Math.ceil(CRATED / BENCH_SLOTS) * age} h before the last arm is free. Expect ${(CRATED * (1 - survival(age, shape))).toFixed(1)} of them to fail there.`}
          </p>
          <details>
            <summary>Compare start ages as a table</summary>
            <div className="lab-scroll">
              <table style={{ minWidth: 340, overflowWrap: "normal" }}>
                <thead>
                  <tr>
                    <th scope="col">Start age</th>
                    <th scope="col">Next-run risk</th>
                    <th scope="col">Failed on bench</th>
                    <th scope="col">Bench hours</th>
                  </tr>
                </thead>
                <tbody>
                  {[0, 12, 24, 48, 100, 200].map((a) => (
                    <tr key={a}>
                      <th scope="row">{a} h</th>
                      <td>{pct(nextRunRisk(a, shape), 2)}</td>
                      <td>{(COHORT * (1 - survival(a, shape))).toFixed(1)}</td>
                      <td>{whole(COHORT * meanBenchHours(a, shape))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}

      <h3>Complication: two kinds of arm in one crate</h3>
      <p>
        Drop the Weibull curve. This crate of 100 hides weak arms with a hazard of 0.05 per hour
        among strong arms at 0.0025 per hour. Each arm&rsquo;s own hazard is constant, so running
        one longer never improves it.
      </p>
      <fieldset>
        <legend style={{ marginBottom: 8, fontWeight: 600 }}>
          Your call. After 48 h on the bench, what happens to the next-run risk of an arm drawn from
          the survivors?
        </legend>
        <div className="lab-row">
          {GUESSES.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={guess?.id === g.id}
              onClick={() => onChange({ crateGuess: g.id })}
            >
              {g.name}
            </button>
          ))}
        </div>
      </fieldset>
      {guess && (
        <>
          <p role="status">
            <strong>{guess.id === "down" ? "Yes, it falls." : "It falls."}</strong> With 20 weak
            arms in the crate, the risk drops from 9.8% to 3.4% over 48 h.{" "}
            {guess.id === "same"
              ? "Your answer is right for any single arm you can name. The mix of survivors is what changed."
              : "No arm got safer. The mix of survivors changed."}
          </p>
          <Slider
            label="Weak arms in the crate"
            shown={`${weakPct}%`}
            value={weakPct}
            min={0}
            max={60}
            step={5}
            onChange={(v) => onChange({ weakPct: v })}
          />
          <RiskByAge
            age={age}
            max={0.5}
            label={`Weak arms stay at ${pct(weakRisk)}, strong arms stay at ${pct(strongRisk)}. The surviving batch moves from ${pct(mixture(0))} at age 0 to ${pct(mixture(age))} at ${age} hours.`}
            lines={[
              { name: "Weak arm", fn: () => weakRisk, color: RED, dash: "2 4" },
              { name: "Strong arm", fn: () => strongRisk, color: MUTED, dash: "6 4" },
              { name: "Surviving batch", fn: mixture, color: TEAL, mark: true },
            ]}
          />
          <p>
            {weakPct === 0
              ? "With one kind of arm the batch curve is flat. There is nothing to sort out."
              : "The batch line falls because weak arms leave. No arm healed. A falling fitted hazard alone cannot tell sorting from units that settle in."}
          </p>

          <h3>Try a signal instead of hours</h3>
          <p>
            A short functional check reads motor current. It uses information beyond age. Set how
            often it catches a weak arm and how often it rejects a strong one.
          </p>
          <div className="lab-grid">
            <Slider
              label="Weak arms caught"
              shown={`${sensitivity}%`}
              value={sensitivity}
              min={0}
              max={100}
              step={5}
              onChange={(v) => onChange({ sensitivity: v })}
            />
            <Slider
              label="Strong arms rejected"
              shown={`${falseReject}%`}
              value={falseReject}
              min={0}
              max={50}
              step={1}
              onChange={(v) => onChange({ falseReject: v })}
            />
          </div>
          <div className="lab-scroll">
            <table style={{ minWidth: 500, overflowWrap: "normal" }}>
              <caption className="lab-hint">Expected results per 100 arms received</caption>
              <thead>
                <tr>
                  <th scope="col">Plan</th>
                  <th scope="col">Deployed</th>
                  <th scope="col">Weak deployed</th>
                  <th scope="col">Strong lost</th>
                  <th scope="col">Bench h</th>
                  <th scope="col">Next-run risk</th>
                </tr>
              </thead>
              <tbody>
                {plans.map((p) => (
                  <tr key={p.name}>
                    <th scope="row">{p.name}</th>
                    <td>{p.shipped.toFixed(1)}</td>
                    <td>{p.weakOut.toFixed(1)}</td>
                    <td>{p.goodLost.toFixed(1)}</td>
                    <td>{whole(p.hours)}</td>
                    <td>{pct(p.risk)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="lab-hint">
        Limits: the parameters are invented and independent of handling. Bench hours count like
        field hours, and wear during the 30 min check is ignored. Real early failures may come from
        the factory, shipping or commissioning, so record lot, revision and installer, and keep an
        unscreened group with the same duty cycle.
      </p>
    </div>
  );
}
