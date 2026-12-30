"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const CONTROLLER = 0.98;
const CAMERA = 0.9;
const BUDGET = 6;
const SHIFTS = 100;

type PartId = "C" | "A" | "B";
type Rel = Record<PartId, number>;
type Task = "either" | "both" | "away";
type Lens = "failures" | "structure" | "sensitivity" | "gain" | "perDollar";

const NAMES: Record<PartId, string> = { C: "Controller", A: "Camera A", B: "Camera B" };
const BUY_KEY: Record<PartId, string> = { C: "buyC", A: "buyA", B: "buyB" };

/** With camera B away its reliability is zero, so 'away' uses the either-view rule. */
const system = (r: Rel, task: Task) =>
  r.C * (task === "both" ? r.A * r.B : 1 - (1 - r.A) * (1 - r.B));
/** Birnbaum importance: how far system reliability moves between this part certainly down and certainly up. */
const sensitivity = (r: Rel, id: PartId, task: Task) =>
  system({ ...r, [id]: 1 }, task) - system({ ...r, [id]: 0 }, task);

const LENSES: { id: Lens; name: string; unit: string; asks: string }[] = [
  {
    id: "failures",
    name: "Failures seen",
    unit: "failures per 100 shifts",
    asks: "Which part files the most tickets?",
  },
  {
    id: "structure",
    name: "Structure",
    unit: "share of other-part states where it decides",
    asks: "Where does the part sit, ignoring its reliability?",
  },
  {
    id: "sensitivity",
    name: "Sensitivity",
    unit: "system gain per unit of part reliability",
    asks: "Where does a small, equal improvement count most?",
  },
  {
    id: "gain",
    name: "Gain of this bid",
    unit: "gain in system reliability",
    asks: "Which bid adds the most?",
  },
  {
    id: "perDollar",
    name: "Gain per unit cost",
    unit: "gain in system reliability per budget unit",
    asks: "Which bid adds the most for its price?",
  },
];

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const units = (v: number) => `${Number(v.toFixed(2))} unit${Math.abs(v - 1) < 1e-9 ? "" : "s"}`;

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
const LINE = "var(--border-hover)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";

function BlockDiagram({ base, now, task }: { base: Rel; now: Rel; task: Task }) {
  const [ref, w] = useWidth();
  const h = 176;
  const series = task === "both";
  const bw = series ? Math.min(130, (w - 64) / 3) : Math.min(150, Math.max(92, w * 0.27));
  const bh = 50;
  const mid = 88;
  const cx = 26;
  const gap = (w - 52 - 3 * bw) / 2;
  const split = cx + bw + (w - 2 * bw - 52) * 0.42;
  const camX = split + 18;
  const join = camX + bw + 18;
  const block = (id: PartId, x: number, y: number) => {
    const out = id === "B" && task === "away";
    const up = now[id] > base[id] + 1e-9;
    return (
      <g>
        <rect
          x={x}
          y={y - bh / 2}
          width={bw}
          height={bh}
          fill={up ? "var(--accent-bg)" : "var(--card)"}
          stroke={out ? RED : up ? TEAL : FG}
          strokeWidth={up ? 2.5 : 1.3}
          strokeDasharray={out ? "5 4" : undefined}
        />
        <text x={x + bw / 2} y={y - 5} textAnchor="middle" fill={FG} style={ui}>
          {NAMES[id]}
        </text>
        <text
          x={x + bw / 2}
          y={y + 13}
          textAnchor="middle"
          fill={FG}
          style={{ ...mono, fontWeight: 700 }}
        >
          {out ? "away" : up ? `${base[id].toFixed(2)}→${now[id].toFixed(2)}` : now[id].toFixed(2)}
        </text>
      </g>
    );
  };
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Success diagram. ${series ? "The controller and both cameras are in series." : "The controller is in series with a camera pair in parallel."} Controller ${now.C.toFixed(2)}, camera A ${now.A.toFixed(2)}, camera B ${task === "away" ? "away for repair" : now.B.toFixed(2)}. System reliability is ${system(now, task).toFixed(4)}.`}
      >
        <g fill="none" stroke={LINE} strokeWidth={2}>
          {series ? (
            <path d={`M8,${mid} H${w - 8}`} />
          ) : (
            <>
              <path
                d={`M8,${mid} H${split} M${split},46 V130 M${split},46 H${join} M${join},46 V130 M${join},${mid} H${w - 8}`}
              />
              <path
                d={`M${split},130 H${join}`}
                strokeDasharray={task === "away" ? "3 5" : undefined}
              />
            </>
          )}
        </g>
        <circle cx={8} cy={mid} r={4} fill={FG} />
        <circle cx={w - 8} cy={mid} r={4} fill={FG} />
        {block("C", cx, mid)}
        {block("A", series ? cx + bw + gap : camX, series ? mid : 46)}
        {block("B", series ? cx + 2 * (bw + gap) : camX, series ? mid : 130)}
        {!series && (
          <text x={cx} y={mid + 46} fill={MUTED} style={ui}>
            no way around
          </text>
        )}
        <text
          x={series ? w / 2 : camX}
          y={series ? 150 : 171}
          textAnchor={series ? "middle" : "start"}
          fill={MUTED}
          style={ui}
        >
          {series
            ? "every part is needed"
            : task === "away"
              ? "one view left"
              : "either view works"}
        </text>
      </svg>
    </div>
  );
}

function TicketsVersusLosses({
  rel,
  parts,
  task,
  revealed,
}: {
  rel: Rel;
  parts: PartId[];
  task: Task;
  revealed: boolean;
}) {
  const [ref, w] = useWidth();
  const rows = parts.map((id) => {
    const failures = SHIFTS * (1 - rel[id]);
    return { id, failures, decisive: failures * sensitivity(rel, id, task) };
  });
  const max = Math.max(...rows.map((r) => r.failures));
  const right = w - 40;
  const h = rows.length * 50 + 4;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={rows
          .map(
            (r) =>
              `${NAMES[r.id]}: ${r.failures.toFixed(0)} failures per 100 shifts${revealed ? `, ${r.decisive.toFixed(2)} of them decide the shift` : ""}.`,
          )
          .join(" ")}
      >
        {rows.map((r, i) => {
          const y = i * 50;
          const full = (r.failures / max) * right;
          return (
            <g key={r.id}>
              <text x={1} y={y + 14} fill={FG} style={ui}>
                {NAMES[r.id]}
                {revealed && (
                  <tspan dx={8} fill={MUTED}>{`${r.decisive.toFixed(2)} decide the shift`}</tspan>
                )}
              </text>
              <rect
                x={1}
                y={y + 21}
                width={full}
                height={18}
                fill="var(--secondary)"
                stroke={LINE}
              />
              {revealed && (
                <rect x={1} y={y + 21} width={(r.decisive / max) * right} height={18} fill={RED} />
              )}
              <text x={full + 7} y={y + 34} fill={FG} style={mono}>
                {r.failures.toFixed(0)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function RankChart({
  rows,
  unit,
  digits,
}: {
  rows: { id: PartId; v: number }[];
  unit: string;
  digits: number;
}) {
  const [ref, w] = useWidth();
  const max = Math.max(...rows.map((r) => r.v), 1e-12);
  const left = 88;
  const right = w - 62;
  const h = rows.length * 34 + 26;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Ranking by ${unit}: ${rows.map((r) => `${NAMES[r.id]} ${r.v.toFixed(digits)}`).join(", ")}.`}
      >
        {rows.map((r, i) => {
          const y = i * 34 + 4;
          const top = r.v >= rows[0].v - 1e-9;
          const len = Math.max(2, (r.v / max) * (right - left));
          return (
            <g key={r.id}>
              <text x={1} y={y + 16} fill={FG} style={{ ...ui, fontWeight: top ? 700 : 400 }}>
                {NAMES[r.id]}
              </text>
              <rect
                x={left}
                y={y}
                width={len}
                height={23}
                fill={top ? TEAL : MUTED}
                fillOpacity={top ? 1 : 0.4}
              />
              <text
                x={left + len + 7}
                y={y + 16}
                fill={FG}
                style={{ ...mono, fontWeight: top ? 700 : 400 }}
              >
                {r.v.toFixed(digits)}
              </text>
            </g>
          );
        })}
        <text x={1} y={h - 5} fill={MUTED} style={ui}>
          {unit}
        </text>
      </svg>
    </div>
  );
}

const list = (ids: PartId[]) => (ids.length ? ids.map((id) => NAMES[id]).join(" + ") : "nothing");

const TASKS: { id: Task; name: string }[] = [
  { id: "either", name: "Either view works" },
  { id: "both", name: "Task needs both views" },
  { id: "away", name: "Camera B is away" },
];

export default function Lab({ value, onChange }: LabProps) {
  const pick = (["C", "A", "B"] as const).find((id) => id === value.pick);
  const task: Task = TASKS.find((t) => t.id === value.task)?.id ?? "either";
  const costC = num(value.costC, 6, 2, 6);
  const costCam = num(value.costCam, 6, 0.2, 6);
  const points = Math.round(num(value.points, 1, 1, 10));
  const lens = LENSES.find((l) => l.id === value.lens) ?? LENSES[0];
  const showBest = value.showBest === true;
  const connector = value.connector === true;
  const outage = num(value.outage, 960, 12, 1440);
  const prevented = num(value.prevented, 60, 10, 90);

  const parts: PartId[] = task === "away" ? ["C", "A"] : ["C", "A", "B"];
  const base: Rel = { C: CONTROLLER, A: CAMERA, B: task === "away" ? 0 : CAMERA };
  const lift: Rel = { C: 0.01, A: points / 100, B: points / 100 };
  const cost: Rel = { C: costC, A: costCam, B: costCam };
  const withBids = (ids: PartId[]): Rel =>
    ids.reduce((r, id) => ({ ...r, [id]: Math.min(1, r[id] + lift[id]) }), base);
  const price = (ids: PartId[]) => ids.reduce((t, id) => t + cost[id], 0);
  const fits = (total: number) => total <= BUDGET + 1e-9;

  const bought = parts.filter((id) => value[BUY_KEY[id]] === true);
  const spent = price(bought);
  const now = withBids(bought);
  const r0 = system(base, task);
  const r1 = system(now, task);
  const gain = (ids: PartId[]) => system(withBids(ids), task) - r0;

  const score = (id: PartId): number => {
    if (lens.id === "failures") return SHIFTS * (1 - base[id]);
    if (lens.id === "structure")
      return sensitivity({ C: 0.5, A: 0.5, B: task === "away" ? 0 : 0.5 }, id, task);
    if (lens.id === "sensitivity") return sensitivity(base, id, task);
    if (lens.id === "gain") return gain([id]);
    return gain([id]) / cost[id];
  };
  const digits = { failures: 0, structure: 2, sensitivity: 3, gain: 5, perDollar: 5 }[lens.id];
  const ranked = parts.map((id) => ({ id, v: score(id) })).sort((a, b) => b.v - a.v);
  const leaders = ranked.filter((r) => r.v >= ranked[0].v - 1e-9).map((r) => r.id);

  const subsets = parts.reduce<PartId[][]>(
    (all, id) => [...all, ...all.map((s) => [...s, id])],
    [[]],
  );
  const best = subsets
    .filter((s) => fits(price(s)))
    .reduce((a, b) => (gain(b) > gain(a) + 1e-12 ? b : a), []);
  const breakEven = (costC * gain(["A"])) / gain(["C"]);

  // Floor comparison over one planning window.
  const routeSaved = (12 * 30 * prevented) / 100;
  const jointSaved = 1.5 * Math.max(0, outage - 90) - (connector ? 80 : 0);
  const routeRate = routeSaved / 3;
  const jointRate = jointSaved / 24;

  return (
    <div className="lab-stack">
      <p>
        Rig 04 finishes a shift only if its controller works and a usable view reaches it. You have{" "}
        {BUDGET} budget units. Three bids are open, and each raises one part&rsquo;s chance of
        lasting the shift.
      </p>
      <BlockDiagram base={base} now={now} task={task} />

      <h3>What the wall chart shows</h3>
      <TicketsVersusLosses rel={base} parts={parts} task={task} revealed={pick !== undefined} />
      <p className="lab-hint">
        Expected failures in 100 shifts.
        {pick &&
          ` Red marks failures that decide the shift, because the view would have survived if that part had worked.${task === "either" ? " When both cameras fail, each one counts it." : ""}`}
      </p>

      <fieldset>
        <legend style={{ marginBottom: 8, fontWeight: 600 }}>
          Your call. Every bid adds one point and costs 6 units, so only one fits. Which do you
          fund?
        </legend>
        <div className="lab-row">
          {(["C", "A", "B"] as const).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={pick === id}
              disabled={pick !== undefined && pick !== id}
              onClick={() => {
                if (!pick) onChange({ pick: id, [BUY_KEY[id]]: true, lens: "gain" });
              }}
            >
              {NAMES[id]} +0.01
            </button>
          ))}
        </div>
      </fieldset>

      {!pick ? (
        <p role="status" className="lab-hint">
          System reliability before any upgrade is {r0.toFixed(4)}. Place a bid to open the books.
        </p>
      ) : (
        <>
          <p role="status">
            <strong>
              {pick === "C"
                ? "At that price the controller gains 0.0099. A camera gains 0.00098, about a tenth as much."
                : `At that price ${NAMES[pick]} gains 0.00098. The controller gains 0.0099, about ten times as much.`}
            </strong>{" "}
            The two cameras log ten times as many failures, but the other view covers nine camera
            failures in ten.
          </p>

          <h3>Reopen the auction</h3>
          <div className="lab-row" role="group" aria-label="Task">
            {TASKS.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={t.id === task}
                onClick={() => onChange({ task: t.id })}
              >
                {t.name}
              </button>
            ))}
          </div>
          <div className="lab-grid">
            <Slider
              label="Controller bid, +0.01"
              shown={units(costC)}
              value={costC}
              min={2}
              max={6}
              step={0.5}
              onChange={(v) => onChange({ costC: v })}
            />
            <Slider
              label="Each camera bid"
              shown={units(costCam)}
              value={costCam}
              min={0.2}
              max={6}
              step={0.1}
              onChange={(v) => onChange({ costCam: Math.round(v * 10) / 10 })}
            />
            <Slider
              label="Size of a camera upgrade"
              shown={`+${(points / 100).toFixed(2)}`}
              value={points}
              min={1}
              max={10}
              step={1}
              onChange={(v) => onChange({ points: v })}
            />
          </div>
          <div className="lab-row" role="group" aria-label="Load a set of bids">
            <button
              type="button"
              onClick={() =>
                onChange({
                  costC: 6,
                  costCam: 6,
                  points: 1,
                  buyC: pick === "C",
                  buyA: pick === "A",
                  buyB: pick === "B",
                })
              }
            >
              Equal bids
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  costC: 6,
                  costCam: 0.5,
                  points: 1,
                  lens: "perDollar",
                  buyC: false,
                  buyA: true,
                  buyB: false,
                })
              }
            >
              Cheap camera fix
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  costC: 6,
                  costCam: 2,
                  points: 7,
                  lens: "perDollar",
                  buyC: false,
                  buyA: true,
                  buyB: false,
                })
              }
            >
              Camera +0.07 for 2 units
            </button>
            <button
              type="button"
              onClick={() =>
                onChange({
                  costC: 6,
                  costCam: 6,
                  points: 10,
                  lens: "gain",
                  buyC: false,
                  buyA: true,
                  buyB: false,
                })
              }
            >
              One perfect camera
            </button>
          </div>

          <div className="lab-row" role="group" aria-label="Fund bids">
            {parts.map((id) => {
              const on = bought.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && !fits(spent + cost[id])}
                  onClick={() => onChange({ [BUY_KEY[id]]: !on })}
                >
                  {on ? "Funded" : "Fund"} · {NAMES[id]}, {units(cost[id])}
                </button>
              );
            })}
          </div>
          <div className="lab-grid">
            <div className="lab-stat">
              <div>System before</div>
              <div className="lab-value">{r0.toFixed(4)}</div>
            </div>
            <div className="lab-stat">
              <div>With funded bids</div>
              <div className="lab-value">{r1.toFixed(4)}</div>
              <div className="lab-hint">gain {(r1 - r0).toFixed(5)}</div>
            </div>
            <div className="lab-stat">
              <div>{fits(spent) ? "Budget left" : "Over budget by"}</div>
              <div
                className="lab-value"
                style={fits(spent) ? undefined : { color: "var(--destructive)" }}
              >
                {units(Math.abs(BUDGET - spent))}
              </div>
              <div className="lab-hint">
                {fits(spent) ? `of ${units(BUDGET)}` : "drop a bid to continue"}
              </div>
            </div>
          </div>

          <h3>Rank the same parts five ways</h3>
          <div className="lab-row" role="group" aria-label="Rank by">
            {LENSES.map((l) => (
              <button
                key={l.id}
                type="button"
                aria-pressed={l.id === lens.id}
                onClick={() => onChange({ lens: l.id })}
              >
                {l.name}
              </button>
            ))}
          </div>
          <RankChart rows={ranked} unit={lens.unit} digits={digits} />
          <p role="status">
            <strong>{lens.asks}</strong>{" "}
            {leaders.length === parts.length
              ? "A tie."
              : `${list(leaders)}${leaders.length > 1 ? ", tied" : ""}.`}
          </p>
          <p>
            {task === "away"
              ? "With camera B gone, nothing covers camera A. Its sensitivity is now 0.98, above the controller’s 0.90, though camera A itself has not changed."
              : task === "both"
                ? "The parts now form a chain. Camera sensitivity is 0.882 and controller sensitivity is 0.81, so cameras win an equal bid. The hardware is the same. The task changed."
                : points === 10
                  ? "A perfect camera gains 0.0098. One point on the controller gains 0.0099. The second camera already covered most of what the first one lost."
                  : `Per unit of cost, a camera bid of this size wins below ${units(breakEven)}. ${costCam < breakEven ? "It does now, although the controller still gives the larger single gain." : "It costs more than that now."}`}
          </p>
          <div className="lab-scroll">
            <table style={{ minWidth: 500, overflowWrap: "normal" }}>
              <thead>
                <tr>
                  <th scope="col">Bid</th>
                  <th scope="col">Failures / 100 shifts</th>
                  <th scope="col">Sensitivity</th>
                  <th scope="col">Gain</th>
                  <th scope="col">Cost</th>
                  <th scope="col">Gain / unit</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((id) => (
                  <tr key={id}>
                    <th scope="row">
                      {NAMES[id]} +{lift[id].toFixed(2)}
                    </th>
                    <td>{(SHIFTS * (1 - base[id])).toFixed(0)}</td>
                    <td>{sensitivity(base, id, task).toFixed(3)}</td>
                    <td>{gain([id]).toFixed(5)}</td>
                    <td>{Number(cost[id].toFixed(1))}</td>
                    <td>{(gain([id]) / cost[id]).toFixed(5)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <button
              type="button"
              aria-expanded={showBest}
              onClick={() => onChange({ showBest: !showBest })}
            >
              {showBest ? "Hide the best set" : "Reveal the best set for 6 units"}
            </button>
          </div>
          {showBest && (
            <p role="status">
              <strong>Fund {list(best)}</strong> for {units(price(best))} and gain{" "}
              {gain(best).toFixed(5)}.{" "}
              {best.length > 1
                ? "Gains are recalculated together, because one upgrade changes what the next is worth."
                : "The best bid per unit and the best use of the whole budget can differ, because bids come in lumps."}
            </p>
          )}

          <h3>Now rank two floor projects in minutes</h3>
          <p>
            In one planning window, expect 12 cable incidents at 30 min each. A reroute costs 3
            units. Also expect 1.5 joint failures. A modular actuator costs 24 units and cuts each
            joint outage to 90 min.
          </p>
          <div className="lab-grid">
            <Slider
              label="Cable incidents prevented"
              shown={`${prevented}%`}
              value={prevented}
              min={10}
              max={90}
              step={5}
              onChange={(v) => onChange({ prevented: v })}
            />
            <Slider
              label="Joint outage without the module"
              shown={`${outage} min`}
              value={outage}
              min={12}
              max={1440}
              step={12}
              onChange={(v) => onChange({ outage: v })}
            />
          </div>
          <label>
            <input
              type="checkbox"
              checked={connector}
              onChange={(e) => onChange({ connector: e.target.checked })}
            />
            The module&rsquo;s new connector adds four 20 min stops
          </label>
          <div className="lab-row">
            <button type="button" onClick={() => onChange({ outage: 12 })}>
              Put a compatible spare arm on the shelf · 12 min
            </button>
          </div>
          <div className="lab-grid">
            {[
              {
                name: "Cable reroute",
                saved: routeSaved,
                rate: routeRate,
                win: routeRate > jointRate,
              },
              {
                name: "Modular actuator",
                saved: jointSaved,
                rate: jointRate,
                win: jointRate > routeRate,
              },
            ].map((o) => (
              <div
                key={o.name}
                className="lab-stat"
                style={
                  o.win ? { borderColor: "var(--link)", background: "var(--accent-bg)" } : undefined
                }
              >
                <div>
                  {o.name}
                  {o.win ? " · leads per unit" : ""}
                </div>
                <div className="lab-value">{o.rate.toFixed(1)} min</div>
                <div className="lab-hint">
                  per budget unit · {o.saved.toLocaleString("en-US", { maximumFractionDigits: 0 })}{" "}
                  min recovered in total
                </div>
              </div>
            ))}
          </div>
          <p role="status">
            {jointSaved <= 0
              ? "The module recovers no station time here. It may still return broken arms to the spare pool sooner."
              : jointRate > routeRate
                ? "The module now leads per unit. Rare, long outages outweigh frequent short ones at these inputs."
                : jointSaved > routeSaved
                  ? "The reroute leads per unit. The module recovers more minutes in total if 24 units are available."
                  : "The reroute leads per unit and in total."}{" "}
            This ranking uses recovered minutes. Structural importance is a separate column.
          </p>
        </>
      )}
      <p className="lab-hint">
        Limits: parts fail independently, nothing is repaired during a shift, and each bid delivers
        exactly its stated improvement. All reliabilities, costs and minutes are invented.
      </p>
    </div>
  );
}
