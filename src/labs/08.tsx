"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const SHIFTS = 1000;
const SHIFT_MIN = 480;
const UPDATE_P = 0.005;
const LOT_WEEKS = 1000;

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const pct = (v: number, d = 2) => `${(100 * v).toFixed(d)}%`;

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

type Cause = "power" | "update" | "own";
type Loss = { cause: Cause; at: number };
type Shift = { id: number; a?: Loss; b?: Loss };
type Setup = { shared: boolean; shock: number; own: number; update: number };

/** Every shift draws the same numbers in the same order, so changing the wiring replays the same luck. */
function runShifts(seed: number, s: Setup) {
  const rand = mulberry32(seed * 7919 + 17);
  const log: Shift[] = [];
  for (let id = 1; id <= SHIFTS; id++) {
    const [p1, p2, u, a, b, tp1, tp2, tu, ta, tb] = Array.from({ length: 10 }, rand);
    const lose = (power: number, tPower: number, own: number, tOwn: number): Loss | undefined => {
      if (power < s.shock) return { cause: "power", at: tPower * SHIFT_MIN };
      if (u < s.update) return { cause: "update", at: tu * SHIFT_MIN };
      if (own < s.own) return { cause: "own", at: tOwn * SHIFT_MIN };
      return undefined;
    };
    log.push({
      id,
      a: lose(p1, tp1, a, ta),
      b: s.shared ? lose(p1, tp1, b, tb) : lose(p2, tp2, b, tb),
    });
  }
  return log;
}

/** Exact chance that one camera fails, and that both do. */
function exactOdds({ shared, shock, own, update }: Setup) {
  const one = 1 - (1 - shock) * (1 - update) * (1 - own);
  const oneGivenNoUpdate = 1 - (1 - shock) * (1 - own);
  const both = shared
    ? 1 - (1 - shock) * (1 - update) * (1 - own * own)
    : update + (1 - update) * oneGivenNoUpdate ** 2;
  return { one, both };
}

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
const AMBER = "var(--warning)";

function Wiring({ shared, update }: { shared: boolean; update: boolean }) {
  const [ref, w] = useWidth();
  const h = 170;
  const bw = Math.min(140, w * 0.36);
  const ax = w * 0.27;
  const bx = w * 0.73;
  const node = (x: number, y: number, text: string, color: string, width = bw) => (
    <g>
      <rect
        x={x - width / 2}
        y={y}
        width={width}
        height={32}
        fill="var(--card)"
        stroke={color}
        strokeWidth={2}
      />
      <text x={x} y={y + 21} textAnchor="middle" fill={FG} style={ui}>
        {text}
      </text>
    </g>
  );
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${shared ? "One power supply feeds both cameras." : "Each camera has its own power supply."} ${update ? "One firmware push reaches both cameras." : "Firmware is not shared in this case."}`}
      >
        {shared ? (
          <path
            d={`M${w / 2},34 V50 M${ax},68 V50 H${bx} V68`}
            fill="none"
            stroke={RED}
            strokeWidth={2.5}
          />
        ) : (
          <path d={`M${ax},34 V68 M${bx},34 V68`} fill="none" stroke={TEAL} strokeWidth={2.5} />
        )}
        {update && (
          <path
            d={`M${w / 2},134 V118 M${ax},100 V118 H${bx} V100`}
            fill="none"
            stroke={RED}
            strokeWidth={2.5}
            strokeDasharray="5 4"
          />
        )}
        {shared ? (
          node(w / 2, 2, "Shared supply", RED)
        ) : (
          <>
            {node(ax, 2, "Supply 1", TEAL)}
            {node(bx, 2, "Supply 2", TEAL)}
          </>
        )}
        {node(ax, 68, "Camera A", FG)}
        {node(bx, 68, "Camera B", FG)}
        {update ? (
          node(w / 2, 134, "Same update push", RED)
        ) : (
          <text x={w / 2} y={150} textAnchor="middle" fill={MUTED} style={ui}>
            update path not in this case
          </text>
        )}
      </svg>
    </div>
  );
}

function EventLog({ log, focus }: { log: Shift[]; focus?: number }) {
  const [ref, w] = useWidth();
  const left = 62;
  const right = w - 8;
  const x = (id: number) => left + ((id - 1) / (SHIFTS - 1)) * (right - left);
  const doubles = log.filter((m) => m.a && m.b);
  const count = (k: "a" | "b") => log.filter((m) => m[k]).length;
  const lane = (k: "a" | "b", y: number, name: string) => (
    <g>
      <text x={1} y={y + 14} fill={FG} style={ui}>
        {name}
      </text>
      <line x1={left} x2={right} y1={y + 20} y2={y + 20} stroke={LINE} />
      {log.map(
        (m) =>
          m[k] && (
            <line
              key={m.id}
              x1={x(m.id)}
              x2={x(m.id)}
              y1={y}
              y2={y + 20}
              stroke={m.a && m.b ? RED : MUTED}
              strokeWidth={m.a && m.b ? 2.5 : 1.3}
            />
          ),
      )}
    </g>
  );
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={142}
        viewBox={`0 0 ${w} 142`}
        role="img"
        aria-label={`Paired event log of ${SHIFTS} shifts. Camera A fails in ${count("a")}, camera B in ${count("b")}, and both fail in ${doubles.length}.`}
      >
        {lane("a", 6, "Camera A")}
        {lane("b", 58, "Camera B")}
        {doubles.map((m) => (
          <g key={m.id}>
            <line
              x1={x(m.id)}
              x2={x(m.id)}
              y1={26}
              y2={58}
              stroke={RED}
              strokeWidth={m.id === focus ? 3 : 1.5}
            />
            <circle cx={x(m.id)} cy={42} r={m.id === focus ? 6 : 4} fill={RED} />
          </g>
        ))}
        <text x={1} y={46} fill={RED} style={{ ...ui, fontWeight: 700 }}>
          both: {doubles.length}
        </text>
        {[1, 500, 1000].map((id) => (
          <text
            key={id}
            x={x(id)}
            y={97}
            textAnchor={id === 1 ? "start" : id === 1000 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {id}
          </text>
        ))}
        <text x={(left + right) / 2} y={114} textAnchor="middle" fill={MUTED} style={ui}>
          shift number
        </text>
        <text x={left} y={135} fill={MUTED} style={ui}>
          gray: one failed · red: both failed
        </text>
      </svg>
    </div>
  );
}

function OddsBars({ rows }: { rows: { name: string; v: number; hot?: boolean }[] }) {
  const [ref, w] = useWidth();
  const max = Math.max(...rows.map((r) => r.v), 1e-9);
  const right = w - 78;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={rows.length * 48}
        viewBox={`0 0 ${w} ${rows.length * 48}`}
        role="img"
        aria-label={`Chance both cameras fail. ${rows.map((r) => `${r.name}: ${r.v.toFixed(6)}`).join(". ")}.`}
      >
        {rows.map((r, i) => {
          const len = Math.max(2, (r.v / max) * right);
          return (
            <g key={r.name}>
              <text
                x={1}
                y={i * 48 + 13}
                fill={FG}
                style={{ ...ui, fontWeight: r.hot ? 700 : 400 }}
              >
                {r.name}
              </text>
              <rect
                x={1}
                y={i * 48 + 19}
                width={len}
                height={18}
                fill={r.hot ? TEAL : MUTED}
                fillOpacity={r.hot ? 1 : 0.45}
              />
              <text x={len + 8} y={i * 48 + 33} fill={FG} style={{ ...mono, fontWeight: 700 }}>
                {r.v.toFixed(6)}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

const GUESSES = [
  { id: "both", name: "Both fall" },
  { id: "pair", name: "Only double blackouts fall" },
  { id: "single", name: "Only single records fall" },
] as const;

type Link = "shared" | "spread" | "chance";
const LINKS: { id: Link; name: string }[] = [
  { id: "shared", name: "Shared cause" },
  { id: "spread", name: "One failure spread" },
  { id: "chance", name: "Separate events" },
];
const INCIDENTS: {
  key: string;
  title: string;
  note: string;
  a: number;
  b: number;
  best: Link;
  why: string;
  test: string;
  volts: [number, number][];
}[] = [
  {
    key: "inc1",
    title: "Case 1",
    a: 24,
    b: 24,
    best: "shared",
    note: "The supply drops at 24 s. Both feeds stop in that second.",
    volts: [
      [0, 12],
      [23.6, 12],
      [24, 5],
      [60, 5],
    ],
    why: "The supply fell first and both feeds sit downstream. That order favors a shared cause. Matching timestamps alone would not.",
    test: "On the bench, feed each camera separately and repeat the same load. If the supply is the link, only one feed should drop at a time.",
  },
  {
    key: "inc2",
    title: "Case 2",
    a: 18,
    b: 31,
    best: "spread",
    note: "Camera A draws a surge and stops at 18 s. The supply sags after it. Camera B stops at 31 s.",
    volts: [
      [0, 12],
      [18, 12],
      [31, 7.5],
      [60, 7.5],
    ],
    why: "A failed first and dragged the supply down until B lost power. The second failure depends on the first.",
    test: "Give each branch its own current limit. A fault injected on a dummy load at A should leave B above its minimum voltage.",
  },
  {
    key: "inc3",
    title: "Case 3",
    a: 12,
    b: 49,
    best: "chance",
    note: "The supply stays flat. Camera A stops at 12 s and camera B at 49 s. Their fault codes differ.",
    volts: [
      [0, 12],
      [60, 12],
    ],
    why: "Nothing recorded connects them, so separate events is the best current call. Heat or an update could still link them without showing on this trace.",
    test: "Compare temperature and firmware history, then count how often pairs fail together over many shifts.",
  },
];

function IncidentTrace({
  a,
  b,
  volts,
  title,
}: {
  a: number;
  b: number;
  volts: [number, number][];
  title: string;
}) {
  const [ref, w] = useWidth();
  const left = 66;
  const right = w - 10;
  const x = (t: number) => left + (t / 60) * (right - left);
  const y = (v: number) => 56 - (v / 12) * 40;
  const feed = (name: string, stop: number, top: number) => (
    <g>
      <text x={1} y={top + 14} fill={FG} style={ui}>
        {name}
      </text>
      <rect x={x(0)} y={top} width={x(stop) - x(0)} height={20} fill={TEAL} fillOpacity={0.7} />
      <rect
        x={x(stop)}
        y={top}
        width={x(60) - x(stop)}
        height={20}
        fill="none"
        stroke={RED}
        strokeDasharray="4 3"
      />
      <text x={x(stop) + 6} y={top + 14} fill={FG} style={mono}>
        {x(60) - x(stop) > 90 ? `stops ${stop} s` : `${stop} s`}
      </text>
    </g>
  );
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={164}
        viewBox={`0 0 ${w} 164`}
        role="img"
        aria-label={`${title} trace. Supply voltage goes ${volts.map(([t, v]) => `${v} volts at ${t} seconds`).join(", ")}. Camera A stops at ${a} seconds. Camera B stops at ${b} seconds.`}
      >
        <text x={1} y={20} fill={FG} style={ui}>
          Supply
        </text>
        <text x={left - 5} y={y(0) + 3} textAnchor="end" fill={MUTED} style={mono}>
          0 V
        </text>
        <line x1={left} x2={right} y1={y(0)} y2={y(0)} stroke={LINE} />
        <path
          d={volts
            .map(([t, v], i) => `${i ? "L" : "M"}${x(t).toFixed(1)},${y(v).toFixed(1)}`)
            .join("")}
          fill="none"
          stroke={AMBER}
          strokeWidth={2.5}
        />
        <text x={left + 4} y={y(12) - 5} fill={MUTED} style={mono}>
          12 V
        </text>
        {feed("Camera A", a, 72)}
        {feed("Camera B", b, 102)}
        {[0, 30, 60].map((t) => (
          <text
            key={t}
            x={x(t)}
            y={138}
            textAnchor={t === 0 ? "start" : t === 60 ? "end" : "middle"}
            fill={MUTED}
            style={mono}
          >
            {t}
          </text>
        ))}
        <text x={(left + right) / 2} y={157} textAnchor="middle" fill={MUTED} style={ui}>
          seconds
        </text>
      </svg>
    </div>
  );
}

function LotBars({
  rows,
}: {
  rows: { name: string; failures: number; shifts: number; lotX: boolean }[];
}) {
  const [ref, w] = useWidth();
  const left = 104;
  const right = w - 52;
  const max = 0.2;
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={rows.length * 34}
        viewBox={`0 0 ${w} ${rows.length * 34}`}
        role="img"
        aria-label={rows
          .map(
            (r) => `${r.name}: ${r.shifts ? pct(r.failures / r.shifts, 1) : "no weeks recorded"}`,
          )
          .join(". ")}
      >
        {rows.map((r, i) => {
          const y = i * 34 + 4;
          const rate = r.shifts ? r.failures / r.shifts : 0;
          const len = (rate / max) * (right - left);
          return (
            <g key={r.name}>
              <text x={1} y={y + 16} fill={FG} style={ui}>
                {r.name}
              </text>
              {r.shifts ? (
                <>
                  <rect
                    x={left}
                    y={y}
                    width={len}
                    height={23}
                    fill={r.lotX ? TEAL : MUTED}
                    fillOpacity={r.lotX ? 1 : 0.5}
                  />
                  <text
                    x={left + len + 6}
                    y={y + 16}
                    fill={FG}
                    style={{ ...mono, fontWeight: 700 }}
                  >
                    {pct(rate, 1)}
                  </text>
                </>
              ) : (
                <>
                  <rect
                    x={left}
                    y={y}
                    width={right - left}
                    height={23}
                    fill="none"
                    stroke={LINE}
                    strokeDasharray="4 4"
                  />
                  <text x={left + 8} y={y + 16} fill={MUTED} style={ui}>
                    no weeks to compare
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Lab({ value, onChange }: LabProps) {
  const shared = value.isolated !== true;
  const shock = num(value.shock, 0.01, 0, 0.05);
  const own = num(value.own, 0.02, 0, 0.1);
  const updateOn = value.update === true;
  const seed = Math.round(num(value.seed, 1, 1, 9999));
  const beta = num(value.beta, 0.1, 0, 1);
  const setup: Setup = { shared, shock, own, update: updateOn ? UPDATE_P : 0 };

  const log = runShifts(seed, setup);
  const doubles = log.filter((m) => m.a && m.b);
  const focus = doubles.find((m) => m.id === value.focus) ?? doubles[0];

  const { one, both } = exactOdds(setup);
  const sharedBoth = exactOdds({ ...setup, shared: true }).both;
  const isolatedBoth = exactOdds({ ...setup, shared: false }).both;
  const naive = one * one;
  const ratio = naive > 0 ? both / naive : 0;
  const expected = SHIFTS * both;
  const sd = Math.sqrt(SHIFTS * both * (1 - both));
  const betaBoth = beta * one + ((1 - beta) * one) ** 2;

  const guess = GUESSES.find((g) => g.id === value.guess);
  const showIsolated = guess !== undefined || !shared;

  const incident = INCIDENTS.find((i) => i.key === value.incident) ?? INCIDENTS[0];
  const answer = LINKS.find((l) => l.id === value[incident.key]);

  const rackShare = Math.round(num(value.rackShare, 80, 0, 100) / 10) * 10;
  const split = value.split === true;
  const world = value.world === "lot" ? "lot" : "task";
  const rate = (lotX: boolean, rack: boolean) => ((world === "task" ? rack : lotX) ? 0.2 : 0.05);
  const cells = [true, false].flatMap((lotX) =>
    [true, false].map((rack) => {
      const shifts = LOT_WEEKS * ((lotX === rack ? rackShare : 100 - rackShare) / 100);
      return {
        lotX,
        rack,
        shifts,
        failures: Math.round(shifts * rate(lotX, rack)),
        name: `${lotX ? "Lot X" : "Lot Y"} · ${rack ? "rack" : "counter"}`,
      };
    }),
  );
  const pooled = [true, false].map((lotX) => {
    const mine = cells.filter((c) => c.lotX === lotX);
    return {
      lotX,
      name: `${lotX ? "Lot X" : "Lot Y"} · all`,
      shifts: LOT_WEEKS,
      failures: mine.reduce((s, c) => s + c.failures, 0),
    };
  });
  const confounded = rackShare === 0 || rackShare === 100;
  const byTask = [cells[0], cells[2], cells[1], cells[3]];

  return (
    <div className="lab-stack">
      <p>
        On Rig 09, two cameras back each other up. A power shock takes out every camera on that
        supply. Without a shock, each camera still has its own separate chance of failing. Change
        the wiring and replay the same 1,000 shifts.
      </p>
      <div className="lab-row" role="group" aria-label="Power wiring">
        <button type="button" aria-pressed={shared} onClick={() => onChange({ isolated: false })}>
          Shared power
        </button>
        <button type="button" aria-pressed={!shared} onClick={() => onChange({ isolated: true })}>
          Isolated power
        </button>
      </div>
      <Wiring shared={shared} update={updateOn} />
      <div className="lab-grid">
        <Slider
          label="Shock per supply, per shift"
          shown={pct(shock, 1)}
          value={shock}
          min={0}
          max={0.05}
          step={0.001}
          onChange={(v) => onChange({ shock: Math.round(v * 1000) / 1000 })}
        />
        <Slider
          label="Own failure, given no shock"
          shown={pct(own, 1)}
          value={own}
          min={0}
          max={0.1}
          step={0.005}
          onChange={(v) => onChange({ own: Math.round(v * 1000) / 1000 })}
        />
      </div>
      <label>
        <input
          type="checkbox"
          checked={updateOn}
          onChange={(e) => onChange({ update: e.target.checked })}
        />
        Add one firmware push to both cameras, with a 0.5% chance per shift of disabling them
      </label>

      <h3>Paired event log</h3>
      <EventLog log={log} focus={focus?.id} />
      <div className="lab-row">
        <button type="button" onClick={() => onChange({ seed: seed >= 9999 ? 1 : seed + 1 })}>
          Next 1,000 shifts
        </button>
        <span className="lab-hint">seed {seed}</span>
      </div>
      <p role="status">
        Both failed in <strong>{doubles.length}</strong> of 1,000 shifts. The model expects{" "}
        {expected.toFixed(1)}, with a typical swing of ±{sd.toFixed(1)}.
      </p>
      <details>
        <summary>Open the double failures as a table</summary>
        {doubles.length === 0 ? (
          <p>None in this replay.</p>
        ) : (
          <div className="lab-scroll">
            <table style={{ minWidth: 290, overflowWrap: "normal" }}>
              <thead>
                <tr>
                  <th scope="col">Shift</th>
                  <th scope="col">A stops, min</th>
                  <th scope="col">B stops, min</th>
                  <th scope="col">Simulated cause, A / B</th>
                </tr>
              </thead>
              <tbody>
                {doubles.map((m) => (
                  <tr key={m.id}>
                    <th scope="row">
                      <button
                        type="button"
                        aria-pressed={m.id === focus?.id}
                        aria-label={`Mark shift ${m.id} on the log`}
                        onClick={() => onChange({ focus: m.id })}
                      >
                        {m.id}
                      </button>
                    </th>
                    <td>{m.a?.at.toFixed(1)}</td>
                    <td>{m.b?.at.toFixed(1)}</td>
                    <td>
                      {m.a?.cause} / {m.b?.cause}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>

      <h3>What independence would have promised</h3>
      <fieldset>
        <legend style={{ marginBottom: 8, fontWeight: 600 }}>
          Your call. Give each camera its own supply that sags just as often. What happens to each
          camera&rsquo;s own record and to double blackouts?
        </legend>
        <div className="lab-row">
          {GUESSES.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={guess?.id === g.id}
              onClick={() => onChange({ guess: g.id })}
            >
              {g.name}
            </button>
          ))}
        </div>
      </fieldset>
      {guess && (
        <p role="status">
          <strong>
            {guess.id === "pair" ? "Right, only the doubles fall." : "Only the doubles fall."}
          </strong>{" "}
          Each camera still meets a sag as often as before. The two sags now rarely land in the same
          shift. Switch the wiring above to replay it.
        </p>
      )}
      <OddsBars
        rows={[
          { name: "Naive: square one camera’s rate", v: naive },
          { name: "Shared power", v: sharedBoth, hot: shared },
          ...(showIsolated ? [{ name: "Isolated power", v: isolatedBoth, hot: !shared }] : []),
        ]}
      />
      <p style={{ fontFamily: "var(--font-mono)" }}>
        {updateOn ? (
          <>
            both fail = <strong>{both.toFixed(6)}</strong>
          </>
        ) : shared ? (
          <>
            {shock.toFixed(3)} + {(1 - shock).toFixed(3)} × {own.toFixed(3)}² ={" "}
            <strong>{both.toFixed(6)}</strong>
          </>
        ) : (
          <>
            ({shock.toFixed(3)} + {(1 - shock).toFixed(3)} × {own.toFixed(3)})² ={" "}
            <strong>{both.toFixed(6)}</strong>
          </>
        )}
      </p>
      <div
        className="lab-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,150px),1fr))" }}
      >
        <div className="lab-stat">
          <div>One camera fails</div>
          <div className="lab-value">{one.toFixed(4)}</div>
          <div className="lab-hint">
            {showIsolated ? "the same with either wiring" : "either camera, seen alone"}
          </div>
        </div>
        <div className="lab-stat">
          <div>Both fail</div>
          <div className="lab-value">{both.toFixed(6)}</div>
        </div>
        <div className="lab-stat">
          <div>If A is dark, B is too</div>
          <div className="lab-value">{one > 0 ? pct(both / one, 0) : "n/a"}</div>
          <div className="lab-hint">before looking at A, {pct(one, 1)}</div>
        </div>
        <div className="lab-stat">
          <div>Against the naive estimate</div>
          <div className="lab-value">{naive > 0 ? `${ratio.toFixed(1)}×` : "n/a"}</div>
        </div>
      </div>
      <p role="status">
        <strong>
          {both === 0
            ? "Nothing can fail at these settings."
            : shared && shock > 0
              ? "Nothing in either camera’s own record reveals the shared supply. It shows only when you read the logs as pairs."
              : updateOn
                ? "The power link is gone. The update path still reaches both cameras, so the naive estimate is still too low."
                : "With no link left in the model, squaring one camera’s rate gives the right answer."}
        </strong>
      </p>

      <h3>A different bookkeeping: the beta factor</h3>
      <p>
        Here you hold one camera&rsquo;s total at {one.toFixed(4)} and choose what fraction of it is
        shared. Raising the shock slider above does something else. It adds failures to each
        camera&rsquo;s total.
      </p>
      <Slider
        label="Shared fraction, β"
        shown={beta.toFixed(2)}
        value={beta}
        min={0}
        max={1}
        step={0.01}
        onChange={(v) => onChange({ beta: v })}
      />
      <p style={{ fontFamily: "var(--font-mono)" }}>
        {beta.toFixed(2)} × {one.toFixed(4)} + ({(1 - beta).toFixed(2)} × {one.toFixed(4)})² ={" "}
        <strong>{betaBoth.toFixed(6)}</strong>
      </p>
      <p className="lab-hint">
        This uses the usual rare-event sum.
        {one > 0 && shared && !updateOn
          ? ` The shared supply above corresponds to β near ${(shock / one).toFixed(2)}.`
          : ""}
      </p>

      <h3>Two feeds stopped. What links them?</h3>
      <div className="lab-row" role="group" aria-label="Incident">
        {INCIDENTS.map((i) => (
          <button
            key={i.key}
            type="button"
            aria-pressed={i.key === incident.key}
            onClick={() => onChange({ incident: i.key })}
          >
            {i.title}
          </button>
        ))}
      </div>
      <IncidentTrace a={incident.a} b={incident.b} volts={incident.volts} title={incident.title} />
      <p>{incident.note}</p>
      <div className="lab-row" role="group" aria-label={`Best explanation for ${incident.title}`}>
        {LINKS.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={answer?.id === l.id}
            onClick={() => onChange({ [incident.key]: l.id })}
          >
            {l.name}
          </button>
        ))}
      </div>
      <div role="status">
        {answer && (
          <p>
            <strong>
              {answer.id === incident.best
                ? "That fits the evidence best."
                : `The evidence points more to: ${LINKS.find((l) => l.id === incident.best)?.name.toLowerCase()}.`}
            </strong>{" "}
            {incident.why} <strong>Next test:</strong> {incident.test}
          </p>
        )}
      </div>

      <h3>Complication: is lot X bad, or is the rack hard?</h3>
      <p>
        Scale the lot record from earlier up to 1,000 camera-weeks per lot. Lot X spends {rackShare}
        % of them reaching into the rack and lot Y spends {100 - rackShare}% there. Split the log by
        task, then look for an assignment that leaves the log unable to answer.
      </p>
      <LotBars rows={split ? byTask : pooled} />
      <div className="lab-row">
        <button type="button" aria-pressed={!split} onClick={() => onChange({ split: false })}>
          Pool all weeks
        </button>
        <button type="button" aria-pressed={split} onClick={() => onChange({ split: true })}>
          Split by task
        </button>
      </div>
      {split && (
        <>
          <Slider
            label="Lot X weeks on the rack"
            shown={`${rackShare}%`}
            value={rackShare}
            min={0}
            max={100}
            step={10}
            onChange={(v) => onChange({ rackShare: v })}
          />
          <div
            className="lab-row"
            role="group"
            aria-label="What truly drives failure in the simulation"
          >
            <button
              type="button"
              aria-pressed={world === "task"}
              onClick={() => onChange({ world: "task" })}
            >
              World 1: the rack causes it
            </button>
            <button
              type="button"
              aria-pressed={world === "lot"}
              onClick={() => onChange({ world: "lot" })}
            >
              World 2: the lot causes it
            </button>
          </div>
          <div className="lab-scroll">
            <table style={{ minWidth: 290, overflowWrap: "normal" }}>
              <thead>
                <tr>
                  <th scope="col">Group</th>
                  <th scope="col">Camera-weeks</th>
                  <th scope="col">Failures</th>
                  <th scope="col">Rate</th>
                </tr>
              </thead>
              <tbody>
                {[...pooled, ...byTask].map((r) => (
                  <tr key={r.name}>
                    <th scope="row">{r.name}</th>
                    <td>{r.shifts}</td>
                    <td>{r.failures}</td>
                    <td>{r.shifts ? pct(r.failures / r.shifts, 1) : "no data"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p role="status">
            <strong>
              {confounded
                ? "Each lot now works only one task. Switch worlds and the log does not change, so this data cannot separate lot from task."
                : world === "task"
                  ? "Within each task the lots match. The pooled gap came from who was sent to the rack."
                  : "Lot X fails more within both tasks. Now the lot deserves the next test."}
            </strong>
          </p>
          <p>
            Try 100%, then switch worlds. A useful trial assigns both lots to both tasks at random.
          </p>
        </>
      )}
      <p className="lab-hint">
        Limits: shocks always disable every connected camera, rates stay constant and lot counts are
        expected values. The log&rsquo;s cause column is known only because this is a simulation.
        All events are invented.
      </p>
    </div>
  );
}
