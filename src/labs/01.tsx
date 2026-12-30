"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

const SHIFT = 480;
const FAIL = 60;
const PART_BACK = 300;
const REVIEW_AT = 360;
const SECOND = 420;
const REGISTER = 10;

type Span = [number, number];
type Setup = { part: boolean; spare: boolean; swap: number; reject: number; second: boolean };

const span = (a: number, b: number): Span[] => (b > a ? [[a, b]] : []);
const total = (list: Span[]) => list.reduce((sum, [a, b]) => sum + b - a, 0);
const clip = (list: Span[], a: number, b: number) =>
  list.flatMap(([x, y]) => span(Math.max(a, x), Math.min(b, y)));

/** Registration takes the last ten minutes of an exchange, less when the whole exchange is short. */
const videoAfter = (swap: number) => Math.max(1, swap - REGISTER);

/** One shift. The station records whenever it is ready; review rejects one window after 2:00 PM. */
function replay({ part, spare, swap, reject, second }: Setup) {
  const back = spare ? FAIL + swap : part ? PART_BACK : null;
  const hit = second && back !== null;
  const covered = hit && spare && part;
  const arm = [...span(0, FAIL), ...(part ? span(PART_BACK, hit && !spare ? SECOND : SHIFT) : [])];
  const station = [
    ...span(0, FAIL),
    ...(back === null ? [] : span(back, hit ? SECOND : SHIFT)),
    ...(covered ? span(SECOND + swap, SHIFT) : []),
  ];
  const unregistered = [
    ...(spare ? span(FAIL + videoAfter(swap), FAIL + swap) : []),
    ...(covered ? span(SECOND + videoAfter(swap), Math.min(SHIFT, SECOND + swap)) : []),
  ];
  const rejected = clip(station, REVIEW_AT, REVIEW_AT + reject);
  return {
    arm,
    station,
    unregistered,
    rejected,
    hit,
    covered,
    armMin: total(arm),
    stationMin: total(station),
    rejectedMin: total(rejected),
    acceptedMin: total(station) - total(rejected),
  };
}

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
/** Minutes since the 8:00 AM shift start, as a 12-hour clock time such as "9:12 AM". */
const clock = (m: number) => {
  const mins = Math.round(m);
  const hour = 8 + Math.floor(mins / 60);
  return `${hour % 12 || 12}:${String(mins % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
};
const inside = (list: Span[], t: number) =>
  list.some(([a, b]) => t >= a && (t < b || (b === SHIFT && t === SHIFT)));

const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border-hover)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";
const AMBER = "var(--warning)";
const box: CSSProperties = { minWidth: 0, overflow: "hidden" };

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

function Choice<T extends string>(props: {
  label: string;
  value: T | "";
  options: { id: T; name: string }[];
  onPick: (id: T) => void;
}) {
  const id = useId();
  return (
    <div role="group" aria-labelledby={id}>
      <div id={id} style={{ fontSize: 13, marginBottom: 5 }}>
        {props.label}
      </div>
      <div className="lab-row">
        {props.options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={props.value === o.id}
            onClick={() => props.onPick(o.id)}
          >
            {o.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Timeline({
  run,
  t,
  reject,
}: {
  run: ReturnType<typeof replay>;
  t: number;
  reject: number;
}) {
  const [ref, w] = useWidth();
  const hatch = `hatch${useId().replace(/[^\w-]/g, "")}`;
  const left = 4;
  const right = w - 4;
  const x = (m: number) => left + (m / SHIFT) * (right - left);
  const laneH = 26;
  const laneY = [38, 98, 158];
  const h = 214;
  const accepted = [
    ...clip(run.station, 0, REVIEW_AT),
    ...clip(run.station, REVIEW_AT + reject, SHIFT),
  ];
  const gaps = (list: Span[]) => {
    const out: Span[] = [];
    let at = 0;
    for (const [a, b] of [...list].sort((p, q) => p[0] - q[0])) {
      out.push(...span(at, a));
      at = Math.max(at, b);
    }
    return [...out, ...span(at, SHIFT)];
  };
  const lanes = [
    { name: "Original arm ready", list: run.arm, min: run.armMin },
    { name: "Station ready", list: run.station, min: run.stationMin },
    { name: "Accepted recording", list: accepted, min: run.acceptedMin },
  ];
  const say = (list: Span[]) =>
    list.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(", ") || "none";
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`Shift timeline 8:00 AM to 4:00 PM. ${lanes.map((l) => `${l.name}: ${l.min} minutes, ${say(l.list)}.`).join(" ")} Rejected recording: ${say(run.rejected)}.`}
      >
        <defs>
          <pattern
            id={hatch}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="var(--background)" />
            <rect width="3" height="6" fill={AMBER} />
          </pattern>
        </defs>
        {lanes.map((lane, i) => (
          <g key={lane.name}>
            <text x={left} y={laneY[i] - 7} fill={FG} style={ui}>
              {lane.name}
            </text>
            <text
              x={right}
              y={laneY[i] - 7}
              textAnchor="end"
              fill={FG}
              style={{ ...mono, fontSize: 12, fontWeight: 700 }}
            >
              {lane.min} min
            </text>
            <rect
              x={left}
              y={laneY[i]}
              width={right - left}
              height={laneH}
              fill="var(--secondary)"
              stroke={LINE}
            />
            {lane.list.map(([a, b]) => (
              <rect key={a} x={x(a)} y={laneY[i]} width={x(b) - x(a)} height={laneH} fill={TEAL} />
            ))}
            {i === 1 &&
              run.unregistered.map(([a, b]) => (
                <rect
                  key={a}
                  x={x(a)}
                  y={laneY[i] + 5}
                  width={x(b) - x(a)}
                  height={laneH - 10}
                  fill="none"
                  stroke={AMBER}
                  strokeWidth={1.5}
                />
              ))}
            {i === 2 &&
              run.rejected.map(([a, b]) => (
                <rect
                  key={a}
                  x={x(a)}
                  y={laneY[i]}
                  width={x(b) - x(a)}
                  height={laneH}
                  fill={`url(#${hatch})`}
                  stroke={AMBER}
                />
              ))}
            {gaps(i === 2 ? [...lane.list, ...run.rejected] : lane.list)
              .filter(([a, b]) => x(b) - x(a) > 92)
              .map(([a, b]) => (
                <text
                  key={a}
                  x={(x(a) + x(b)) / 2}
                  y={laneY[i] + 17}
                  textAnchor="middle"
                  fill={MUTED}
                  style={mono}
                >
                  {i === 0 ? "not ready" : i === 1 ? "dark" : "nothing"} {b - a}
                </text>
              ))}
          </g>
        ))}
        {(w > 640
          ? [0, 60, 120, 180, 240, 300, 360, 420, 480]
          : w > 340
            ? [0, 120, 240, 360, 480]
            : [0, 240, 480]
        ).map((m) => (
          <g key={m}>
            <line x1={x(m)} x2={x(m)} y1={184} y2={189} stroke={MUTED} />
            <text
              x={x(m)}
              y={203}
              textAnchor={m === 0 ? "start" : m === SHIFT ? "end" : "middle"}
              fill={MUTED}
              style={mono}
            >
              {clock(m)}
            </text>
          </g>
        ))}
        {laneY.map((y) => (
          <line
            key={y}
            x1={x(t)}
            x2={x(t)}
            y1={y - 3}
            y2={y + laneH + 3}
            stroke={FG}
            strokeWidth={2}
          />
        ))}
        <path d={`M${x(t) - 6},194 h12 l-6,-8 z`} fill={FG} />
      </svg>
    </div>
  );
}

function MiniArm({
  x,
  y,
  color,
  broken,
}: {
  x: number;
  y: number;
  color: string;
  broken?: boolean;
}) {
  return (
    <g
      transform={`translate(${x},${y})`}
      fill="none"
      stroke={color}
      strokeWidth={4}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={broken ? "1 7" : undefined}
    >
      <path d="M-12,0 h24 M0,0 v-10 L-12,-36 L16,-48" />
      <path d="M16,-48 l9,-2 M16,-48 l7,8" strokeWidth={3} />
      <circle cx={-12} cy={-36} r={2.5} strokeDasharray="none" fill={color} />
    </g>
  );
}

function Floor({ setup, run, t }: { setup: Setup; run: ReturnType<typeof replay>; t: number }) {
  const { part, spare } = setup;
  const secondNow = run.hit && t >= SECOND;
  const ready = inside(run.station, t);
  const half = inside(run.unregistered, t);
  const rejecting = inside(run.rejected, t);
  // Who is standing at the station right now?
  const fitted =
    t < FAIL
      ? "Original"
      : spare
        ? secondNow && run.covered
          ? "Original"
          : "Spare"
        : part && t >= PART_BACK
          ? "Original"
          : "Empty";
  const fittedBroken = secondNow && !run.covered;
  const spareText = !spare
    ? "No spare"
    : fitted === "Spare"
      ? "Shelf empty"
      : t < FAIL
        ? "Spare waiting"
        : "Shelf empty";
  const bench =
    t < FAIL
      ? ""
      : run.covered && secondNow
        ? "Spare, failed"
        : fitted === "Original"
          ? ""
          : part && t >= PART_BACK
            ? "Original, ready"
            : "Original, failed";
  const view = ready
    ? rejecting
      ? "Recording, later rejected"
      : "Registered view"
    : half
      ? "Video, not registered"
      : "No usable view";
  const tone = ready ? (rejecting ? AMBER : TEAL) : half ? AMBER : RED;
  return (
    <svg
      viewBox="0 0 340 158"
      width="100%"
      style={{ maxWidth: 520 }}
      role="img"
      aria-label={`At ${clock(t)}. Shelf: ${spareText}. Station: ${fitted === "Empty" ? "no arm fitted" : `${fitted.toLowerCase()} arm fitted`}, ${view.toLowerCase()}. Bench: ${bench || "empty"}.`}
    >
      {[
        [4, 84, "Shelf"],
        [96, 148, "Station"],
        [252, 84, "Bench"],
      ].map(([x, w, name]) => (
        <g key={name}>
          <rect
            x={Number(x)}
            y={20}
            width={Number(w)}
            height={112}
            fill="var(--secondary)"
            stroke={name === "Station" ? tone : LINE}
            strokeWidth={name === "Station" ? 2 : 1}
          />
          <text x={Number(x)} y={13} fill={MUTED} style={ui}>
            {name}
          </text>
        </g>
      ))}
      <line x1={12} x2={80} y1={114} y2={114} stroke={MUTED} strokeWidth={2} />
      <line x1={104} x2={236} y1={114} y2={114} stroke={MUTED} strokeWidth={2} />
      <line x1={260} x2={328} y1={114} y2={114} stroke={MUTED} strokeWidth={2} />
      {spareText === "Spare waiting" && <MiniArm x={42} y={111} color={FG} />}
      {fitted !== "Empty" && (
        <MiniArm x={134} y={111} color={fittedBroken ? RED : FG} broken={fittedBroken} />
      )}
      {bench && (
        <MiniArm
          x={288}
          y={111}
          color={bench.includes("failed") ? RED : TEAL}
          broken={bench.includes("failed")}
        />
      )}
      <rect
        x={176}
        y={32}
        width={58}
        height={40}
        fill="var(--background)"
        stroke={tone}
        strokeWidth={2}
      />
      <line x1={205} x2={205} y1={72} y2={112} stroke={MUTED} strokeWidth={2} />
      {(ready || half) && (
        <g
          transform={half ? "rotate(16 205 52)" : undefined}
          fill="none"
          stroke={tone}
          strokeWidth={2}
          strokeLinejoin="round"
        >
          <path d="M196,43 l-9,6 4,6 4,-3 v13 h20 v-13 l4,3 4,-6 -9,-6 q-9,6 -18,0 z" />
        </g>
      )}
      {!ready && !half && <path d="M196,43 l18,18 m0,-18 l-18,18" stroke={RED} strokeWidth={2.5} />}
      <text x={8} y={149} fill={FG} style={{ ...ui, fontSize: 11 }}>
        {spareText}
      </text>
      <text
        x={170}
        y={149}
        textAnchor="middle"
        fill={tone}
        style={{ ...ui, fontSize: 11, fontWeight: 600 }}
      >
        {view}
      </text>
      <text x={334} y={149} textAnchor="end" fill={FG} style={{ ...ui, fontSize: 11 }}>
        {bench || "Bench empty"}
      </text>
    </svg>
  );
}

const GUESSES = [
  { id: "arm", name: "Arm only" },
  { id: "station", name: "Arm and station" },
  { id: "all", name: "All three" },
] as const;

export default function Lab({ value, onChange }: LabProps) {
  const part = value.part === true;
  const spare = value.spare !== false;
  const second = value.second === true;
  const swap = num(value.swap, 12, 3, 60);
  const reject = num(value.reject, 30, 0, 90);
  const t = num(value.t, 66, 0, SHIFT);
  const early = value.early === true;
  const guess = GUESSES.find((g) => g.id === value.guess)?.id ?? "";

  const setup: Setup = { part, spare, swap, reject, second };
  const run = replay(setup);
  const share = (m: number) => `${((100 * m) / SHIFT).toFixed(1)}% of 480`;
  const unregistered = total(run.unregistered);

  const fixes = [
    { name: "Halve the exchange time", next: { ...setup, swap: swap / 2 }, on: true },
    { name: "Prevent the labeling error", next: { ...setup, reject: 0 }, on: true },
    { name: "Stock a validated spare", next: { ...setup, spare: true }, on: !spare },
    { name: "Get the part by 1:00 PM", next: { ...setup, part: true }, on: !part },
  ]
    .filter((f) => f.on)
    .map((f) => {
      const after = replay(f.next);
      return {
        name: f.name,
        station: after.stationMin - run.stationMin,
        accepted: after.acceptedMin - run.acceptedMin,
      };
    });
  const top = Math.max(1, ...fixes.map((f) => f.accepted));
  const rows = [
    [true, false],
    [true, true],
    [false, true],
    [false, false],
  ].map(([s, p]) => ({
    s,
    p,
    r: replay({ ...setup, spare: s, part: p }),
  }));

  return (
    <div className="lab-stack">
      <Choice
        label="Make a call first. The spare is fitted at 9:12 AM. If the original arm also comes back at 1:00 PM, which totals grow?"
        value={guess}
        options={[...GUESSES]}
        onPick={(id) =>
          onChange({ guess: id, part: true, spare: true, swap: 12, reject: 30, second: false })
        }
      />
      {guess && (
        <p role="status">
          <strong>{guess === "arm" ? "Yes, arm only." : "Only the arm’s clock moves."}</strong> With
          a 12-minute exchange and 30 rejected minutes, arm ready goes from 60 to 240 minutes.
          Station stays at 468 and accepted stays at 438, because the spare was already doing the
          job.
        </p>
      )}

      <div className="lab-grid">
        <Choice
          label="Original arm"
          value={part ? "yes" : "no"}
          options={[
            { id: "no", name: "No part today" },
            { id: "yes", name: "Back at 1:00 PM" },
          ]}
          onPick={(id) => onChange({ part: id === "yes" })}
        />
        <Choice
          label="Validated spare"
          value={spare ? "yes" : "no"}
          options={[
            { id: "yes", name: "On the shelf" },
            { id: "no", name: "None" },
          ]}
          onPick={(id) => onChange({ spare: id === "yes" })}
        />
      </div>
      <div className="lab-grid">
        <Slider
          label="Exchange through calibration"
          shown={`${swap} min`}
          value={swap}
          min={3}
          max={60}
          step={1}
          onChange={(v) => onChange({ swap: v })}
        />
        <Slider
          label="Review rejects from 2:00 PM"
          shown={`${reject} min`}
          value={reject}
          min={0}
          max={90}
          step={5}
          onChange={(v) => onChange({ reject: v })}
        />
      </div>

      <div className="lab-grid" aria-live="polite">
        <div className="lab-stat">
          <div>Arm ready</div>
          <div className="lab-value">{run.armMin} min</div>
          <div className="lab-hint">{share(run.armMin)}</div>
        </div>
        <div className="lab-stat">
          <div>Station ready</div>
          <div className="lab-value">{run.stationMin} min</div>
          <div className="lab-hint">{share(run.stationMin)}</div>
        </div>
        <div className="lab-stat">
          <div>Accepted</div>
          <div className="lab-value">{run.acceptedMin} min</div>
          <div className="lab-hint">{run.rejectedMin} min rejected</div>
        </div>
      </div>

      <Timeline run={run} t={t} reject={reject} />
      <p className="lab-hint">
        Teal is ready or accepted. An amber outline is video before registration. Amber stripes are
        recorded, then rejected.
      </p>
      {reject > 0 && run.rejectedMin < reject && (
        <p>
          <strong>
            {run.rejectedMin === 0
              ? "Nothing to reject."
              : `Only ${run.rejectedMin} minutes to reject.`}
          </strong>{" "}
          Review planned to drop {reject} minutes, but the station{" "}
          {run.rejectedMin === 0 ? "was dark in that window" : "was dark for part of that window"}.
          Subtracting all {reject} would invent a loss.
        </p>
      )}

      <Slider
        label="Walk through the shift"
        shown={clock(t)}
        value={t}
        min={0}
        max={SHIFT}
        step={2}
        onChange={(v) => onChange({ t: v })}
      />
      <Floor setup={setup} run={run} t={t} />

      <div>
        <h3>Which fix buys the most today?</h3>
        <div className="lab-scroll">
          <table style={{ overflowWrap: "normal" }}>
            <caption className="lab-hint" style={{ textAlign: "left" }}>
              Minutes gained over the shift shown above, one change at a time
            </caption>
            <thead>
              <tr>
                <th scope="col">Change</th>
                <th scope="col">Station</th>
                <th scope="col">Accepted</th>
                <th scope="col" style={{ width: "32%" }}>
                  <span aria-hidden="true">Accepted gain</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {fixes.map((f) => (
                <tr key={f.name}>
                  <th scope="row">{f.name}</th>
                  <td>+{f.station}</td>
                  <td>+{f.accepted}</td>
                  <td>
                    <div
                      aria-hidden="true"
                      style={{
                        height: 12,
                        minWidth: f.accepted > 0 ? 2 : 0,
                        width: `${(100 * f.accepted) / top}%`,
                        background: TEAL,
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div>
        <h3>Complication: stop the clock at first video?</h3>
        <p>
          The replacement camera shows a picture {videoAfter(swap)}{" "}
          {videoAfter(swap) === 1 ? "minute" : "minutes"} after the failure. Registration takes the
          last {swap - videoAfter(swap)} minutes of the exchange.
        </p>
        <label>
          <input
            type="checkbox"
            checked={early}
            onChange={(e) => onChange({ early: e.target.checked })}
          />
          Report the station ready at first video
        </label>
        {early && (
          <p role="status">
            {unregistered > 0 ? (
              <>
                The report now says <strong>{run.stationMin + unregistered} minutes</strong>. The
                rig still delivered {run.stationMin}. The other {unregistered} hold pictures whose
                position nobody has verified.
              </>
            ) : (
              "There was no exchange in this shift, so first video changes nothing."
            )}
          </p>
        )}
      </div>

      <div>
        <h3>What was the repaired arm for?</h3>
        <label>
          <input
            type="checkbox"
            checked={second}
            onChange={(e) =>
              onChange({
                second: e.target.checked,
                ...(e.target.checked ? { t: SECOND + 40 } : {}),
              })
            }
          />
          Fail the running arm at 3:00 PM
        </label>
        {second && (
          <p role="status">
            {!run.hit ? (
              "The station was already dark at 3:00 PM. There was no running arm to lose."
            ) : run.covered ? (
              <>
                The original is ready, so it goes back on in {swap} minutes. Station ready is{" "}
                <strong>{run.stationMin}</strong>. Without that repair it would be{" "}
                {replay({ ...setup, part: false }).stationMin}.
              </>
            ) : (
              <>
                Nothing is left on the shelf. The station stays dark until 4:00 PM and ends at{" "}
                <strong>{run.stationMin}</strong> minutes
                {spare ? (
                  <>
                    . With the original repaired at 1:00 PM it would be{" "}
                    {replay({ ...setup, part: true }).stationMin}
                  </>
                ) : null}
                .
              </>
            )}
          </p>
        )}
      </div>

      <details>
        <summary>Compare all four situations as a table</summary>
        <div className="lab-scroll">
          <table style={{ overflowWrap: "normal" }}>
            <thead>
              <tr>
                <th scope="col">Spare</th>
                <th scope="col">Original at 1:00 PM</th>
                <th scope="col">Arm ready</th>
                <th scope="col">Station ready</th>
                <th scope="col">Accepted</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ s, p, r }) => {
                const here = s === spare && p === part;
                return (
                  <tr
                    key={`${s}${p}`}
                    style={here ? { background: "var(--accent-bg)" } : undefined}
                  >
                    <td>
                      {s ? "Yes" : "No"}
                      {here ? " (shown)" : ""}
                    </td>
                    <td>{p ? "Yes" : "No"}</td>
                    <td>{r.armMin}</td>
                    <td>{r.stationMin}</td>
                    <td>{r.acceptedMin}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>
      <p className="lab-hint">
        Assumes failure at 9:00 AM, a compatible spare, no idle time while ready, and a 1:00 PM
        return that already includes refitting and checks. Simulated shift, minutes.
      </p>
    </div>
  );
}
