"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import type { LabProps } from "@/lib/types";

/** hostMs, commandDeg, displayDeg, feedbackAgeMs, otherNodeAgeMs, frameIndex, visibleWristDeg */
type Row = [number, number, number, number, number, number, number];
const GOOD: Row[] = [
  [0, 0, 0, 0, 0, 0, 0],
  [50, 2, 1, 0, 0, 1, 1],
  [100, 4, 3, 0, 0, 2, 3],
  [150, 6, 5, 0, 0, 3, 5],
];

type Cause = "command" | "motion" | "feedback" | "shared" | "host";
type Case = { id: string; rows: Row[]; answer: Cause; story: string };
const CASES: Case[] = [
  {
    id: "1",
    answer: "feedback",
    rows: [
      [0, 0, 0, 0, 0, 0, 0],
      [50, 2, 1, 0, 0, 1, 1],
      [100, 4, 1, 50, 0, 2, 3],
      [150, 6, 1, 100, 0, 3, 5],
    ],
    story:
      "The wrist kept moving to 5° while the display repeated one old sample. The neighbor kept reporting, so the trouble sits in the wrist’s feedback or its own path. Encoder, connector, wire and node firmware are all still possible.",
  },
  {
    id: "2",
    answer: "motion",
    rows: [
      [0, 0, 0, 0, 0, 0, 0],
      [50, 2, 1, 0, 0, 1, 1],
      [100, 4, 1, 0, 0, 2, 1],
      [150, 6, 1, 0, 0, 3, 1],
    ],
    story:
      "The display was telling the truth. Fresh samples kept saying 1°, and the video agrees that the wrist stayed there. Motor, driver, brake, jam and an active limit are all still possible. The encoder is the one part with good evidence behind it.",
  },
  {
    id: "3",
    answer: "shared",
    rows: [
      [0, 0, 0, 0, 0, 0, 0],
      [50, 2, 1, 0, 0, 1, 1],
      [100, 4, 1, 50, 50, 2, 3],
      [150, 6, 1, 100, 100, 3, 5],
    ],
    story:
      "Two joints went quiet together while the host kept running. One shared path explains both more simply than two dead encoders. Commands reach the wrist by a separate route on this rig, so it kept moving. Feedback wiring, the adapter, the logger that collects the messages and one node jamming the segment are all still possible.",
  },
];

const CAUSES: { id: Cause; name: string; short: string }[] = [
  { id: "command", name: "No motion was commanded", short: "No command" },
  { id: "motion", name: "The wrist is not moving", short: "Wrist still" },
  { id: "feedback", name: "The wrist’s own feedback or its path", short: "Wrist feedback" },
  { id: "shared", name: "A path shared by several joints", short: "Shared path" },
  { id: "host", name: "The host stopped", short: "Host stopped" },
];

type TraceId = "c" | "f" | "n" | "k" | "v" | "h";
type Trace = {
  id: TraceId;
  name: string;
  unit: string;
  max: number;
  read: (r: Row) => number;
  beat?: boolean;
};
const DISPLAY = { name: "Displayed wrist angle", unit: "°", max: 6, read: (r: Row) => r[2] };
const TRACES: Trace[] = [
  { id: "c", name: "Commanded angle", unit: "°", max: 6, read: (r) => r[1] },
  { id: "f", name: "Age of wrist sample", unit: " ms", max: 100, read: (r) => r[3] },
  { id: "n", name: "Age of neighbor’s sample", unit: " ms", max: 100, read: (r) => r[4] },
  { id: "k", name: "Camera frame counter", unit: "", max: 6, read: (r) => r[5] },
  { id: "v", name: "Wrist angle seen on video", unit: "°", max: 6, read: (r) => r[6] },
  { id: "h", name: "Host heartbeat", unit: "", max: 1, read: () => 1, beat: true },
];

/**
 * What each trace shows, in words, and which explanations it removes in this toy model.
 * A stuck encoder also reports on time, so fresh samples clear the feedback only once
 * the video agrees with them.
 */
function finding(trace: TraceId, rows: Row[], opened: string): { text: string; out: Cause[] } {
  const last = rows[rows.length - 1];
  const agrees =
    opened.includes("f") && opened.includes("v") && last[3] === 0 && last[6] === last[2];
  switch (trace) {
    case "c":
      return { text: "Motion was requested, up to 6°.", out: ["command"] };
    case "f":
      return last[3] > 0
        ? { text: "The same sample is repeating. It is 100 ms old.", out: ["command", "motion"] }
        : {
            text: `Every sample is new.${agrees ? " The video agrees with the reading." : " The path works, but a stuck encoder can also report on time."}`,
            out: agrees ? ["shared", "host", "feedback"] : ["shared", "host"],
          };
    case "n":
      return last[4] > 0
        ? {
            text: "The neighbor went quiet at the same moment. A fault confined to the wrist would leave it reporting.",
            out: ["command", "motion", "feedback"],
          }
        : { text: "The neighbor still reports on time.", out: ["shared", "host"] };
    case "k":
      return { text: "New frames keep arriving, so the video is live.", out: ["host"] };
    case "v":
      return last[6] > 1
        ? { text: "The wrist kept moving, from 1° to 5°.", out: ["command", "motion"] }
        : {
            text: agrees
              ? "The wrist stays at 1°, just as the fresh samples say."
              : "The wrist stays at 1°. A still wrist fits several explanations.",
            out: agrees ? ["feedback"] : [],
          };
    case "h":
      return { text: "The host never missed a beat.", out: ["host"] };
  }
}

const num = (v: unknown, fallback: number, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;

const mono = { fontFamily: "var(--font-mono)", fontSize: 11 } as const;
const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";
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

function Strip({
  trace,
  rows,
  compare,
  at,
}: {
  trace: Omit<Trace, "id">;
  rows: Row[];
  compare: boolean;
  at: number;
}) {
  const [ref, w] = useWidth();
  const h = 74;
  const x = (ms: number) => 16 + (ms / 150) * (w - 44);
  const y = (v: number) => 56 - (v / trace.max) * 36;
  const line = (list: Row[]) =>
    list.map((r) => `${x(r[0]).toFixed(1)},${y(trace.read(r)).toFixed(1)}`).join(" ");
  const show = (r: Row) => (trace.beat ? "beat" : `${trace.read(r)}${trace.unit}`);
  return (
    <div ref={ref} style={box}>
      <svg
        width="100%"
        height={h}
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label={`${trace.name}: ${rows.map((r) => `${show(r)} at ${r[0]} ms`).join(", ")}.${compare && !trace.beat ? ` Known good: ${GOOD.map(show).join(", ")}.` : ""}`}
      >
        <line x1={x(at * 50)} x2={x(at * 50)} y1={2} y2={60} stroke={FG} strokeDasharray="3 3" />
        <line x1={16} x2={w - 28} y1={56} y2={56} stroke={LINE} />
        {trace.beat ? (
          <path
            d={`M16,46 ${rows.map((r) => `L${x(r[0]) - 6},46 l3,0 l3,-24 l4,30 l3,-6`).join(" ")} H${w - 18}`}
            fill="none"
            stroke={TEAL}
            strokeWidth={2}
            strokeLinejoin="round"
          />
        ) : (
          <>
            {compare && (
              <polyline
                points={line(GOOD)}
                fill="none"
                stroke={MUTED}
                strokeWidth={2}
                strokeDasharray="5 4"
              />
            )}
            <polyline points={line(rows)} fill="none" stroke={TEAL} strokeWidth={2.5} />
            {rows.map((r, i) => (
              <g key={r[0]}>
                <circle
                  cx={x(r[0])}
                  cy={y(trace.read(r))}
                  r={i === at ? 5.5 : 3.5}
                  fill={TEAL}
                  stroke="var(--background)"
                  strokeWidth={1.5}
                />
                <text
                  x={x(r[0]) + (i === 0 ? -4 : i === at ? -6 : -3)}
                  y={y(trace.read(r)) - 8}
                  textAnchor={i === 0 ? "start" : "end"}
                  fill={FG}
                  stroke="var(--card)"
                  strokeWidth={5}
                  paintOrder="stroke"
                  style={{ ...mono, fontWeight: i === at ? 700 : 400 }}
                >
                  {show(r)}
                </text>
              </g>
            ))}
          </>
        )}
        {rows.map((r) => (
          <text
            key={r[0]}
            x={x(r[0])}
            y={71}
            textAnchor="middle"
            fill={MUTED}
            style={{ ...mono, fontSize: 10 }}
          >
            {r[0]}
          </text>
        ))}
        <text x={w - 2} y={71} textAnchor="end" fill={MUTED} style={{ ...mono, fontSize: 10 }}>
          ms
        </text>
      </svg>
    </div>
  );
}

/** Station sketch. A part stays teal while an explanation that lives there is still open. */
function Station({ left, row, opened }: { left: Cause[]; row: Row; opened: string }) {
  const on = (c: Cause) => left.includes(c);
  const paint = (c: Cause) =>
    on(c)
      ? { stroke: TEAL, fill: "var(--accent-bg)", strokeWidth: 2.5 }
      : { stroke: "var(--border-hover)", fill: "var(--background)", strokeWidth: 1.5 };
  const seen = opened.includes("v");
  const a = (-(seen ? row[6] : row[2]) * 6 * Math.PI) / 180;
  const label = (x: number, y: number, text: string, c: Cause) => (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      fill={on(c) ? FG : MUTED}
      style={{ ...ui, fontWeight: on(c) ? 600 : 400 }}
    >
      {text}
    </text>
  );
  const quiet = (known: boolean, age: number) =>
    !known ? "not checked" : age > 0 ? `${age} ms old` : "fresh";
  return (
    <svg
      viewBox="0 0 340 208"
      width="100%"
      style={{ maxWidth: 520 }}
      role="img"
      aria-label={`Station sketch. Still possible: ${CAUSES.filter((c) => on(c.id))
        .map((c) => c.name.toLowerCase())
        .join(
          "; ",
        )}. The wrist’s sample is ${quiet(opened.includes("f"), row[3])}, neighbor’s sample is ${quiet(opened.includes("n"), row[4])}.`}
    >
      <rect x={6} y={56} width={76} height={62} {...paint("host")} />
      {label(44, 83, "Host", "host")}
      <text
        x={44}
        y={101}
        textAnchor="middle"
        fill={on("command") ? FG : MUTED}
        style={{ ...ui, fontSize: 11 }}
      >
        {on("command") ? "sent a move?" : "sent a move"}
      </text>
      <path
        d="M82,87 H212"
        fill="none"
        stroke={on("shared") ? TEAL : "var(--border-hover)"}
        strokeWidth={on("shared") ? 6 : 3}
      />
      {label(146, 78, "shared path", "shared")}
      <path
        d="M212,87 V48 H238 M212,87 V146 H238"
        fill="none"
        stroke="var(--border-hover)"
        strokeWidth={3}
      />
      <path
        d="M212,87 V48 H238"
        fill="none"
        stroke={on("feedback") ? TEAL : "none"}
        strokeWidth={5}
      />
      <rect x={238} y={22} width={96} height={52} {...paint("feedback")} />
      {label(286, 43, "Wrist joint", "feedback")}
      <text
        x={286}
        y={61}
        textAnchor="middle"
        fill={opened.includes("f") && row[3] > 0 ? RED : MUTED}
        style={mono}
      >
        {quiet(opened.includes("f"), row[3])}
      </text>
      <rect
        x={238}
        y={122}
        width={96}
        height={48}
        fill="var(--background)"
        stroke="var(--border-hover)"
        strokeWidth={1.5}
      />
      <text x={286} y={142} textAnchor="middle" fill={FG} style={ui}>
        Neighbor
      </text>
      <text
        x={286}
        y={160}
        textAnchor="middle"
        fill={opened.includes("n") && row[4] > 0 ? RED : MUTED}
        style={mono}
      >
        {quiet(opened.includes("n"), row[4])}
      </text>
      <g transform="translate(96,176)">
        <line x1={-20} x2={0} y1={0} y2={0} stroke={MUTED} strokeWidth={7} strokeLinecap="round" />
        {opened.includes("c") && (
          <line
            x1={0}
            y1={0}
            x2={64 * Math.cos((row[1] * 6 * Math.PI) / 180)}
            y2={-64 * Math.sin((row[1] * 6 * Math.PI) / 180)}
            stroke={MUTED}
            strokeWidth={2}
            strokeDasharray="4 4"
          />
        )}
        <line
          x1={0}
          y1={0}
          x2={56 * Math.cos(a)}
          y2={56 * Math.sin(a)}
          stroke={on("motion") ? TEAL : FG}
          strokeWidth={7}
          strokeLinecap="round"
        />
        <circle r={5} fill="var(--background)" stroke={FG} strokeWidth={2} />
      </g>
      <text x={6} y={204} fill={MUTED} style={{ ...ui, fontSize: 11 }}>
        {seen ? `Wrist on video, ${row[6]}°` : `Wrist as displayed, ${row[2]}°`} (drawn at 6×)
      </text>
    </svg>
  );
}

const CALLS = [
  ...CAUSES.map((c) => ({ id: c.id as string, name: c.name })),
  { id: "solder", name: "A cracked solder joint" },
];

export default function Lab({ value, onChange }: LabProps) {
  const groupId = useId();
  const sliderId = useId();
  const current = CASES.find((c) => c.id === value.incident) ?? CASES[0];
  const openKey = `open${current.id}`;
  const callKey = `call${current.id}`;
  const readOpen = (id: string) => {
    const v = value[`open${id}`];
    return typeof v === "string"
      ? TRACES.map((t) => t.id)
          .filter((t) => v.includes(t))
          .sort((a, b) => v.indexOf(a) - v.indexOf(b))
          .join("")
      : "";
  };
  const opened = readOpen(current.id);
  const call = CALLS.find((c) => c.id === value[callKey])?.id ?? "";
  const compare = value.compare === true;
  const at = Math.round(num(value.at, 3, 0, 3));
  const row = current.rows[at];

  const ruledOut = new Map<Cause, TraceId>();
  for (const id of opened) {
    for (const cause of finding(id as TraceId, current.rows, opened).out)
      if (!ruledOut.has(cause)) ruledOut.set(cause, id as TraceId);
  }
  const left = CAUSES.map((c) => c.id).filter((c) => !ruledOut.has(c));
  const settled = left.length === 1;
  const blocked = CAUSES.find((c) => c.id === call && ruledOut.has(c.id));
  const nameOf = (id: TraceId | undefined) =>
    TRACES.find((t) => t.id === id)?.name.toLowerCase() ?? "";
  const reason = (cause: Cause) => {
    const by = ruledOut.get(cause);
    return cause === "feedback" && by !== "n"
      ? "the fresh samples and the video together"
      : nameOf(by);
  };

  const verdict =
    call === "solder" ? (
      <>
        <strong>These traces cannot show that.</strong> They locate silence or stillness. Solder is
        one mechanism among several, and it needs a physical inspection.
      </>
    ) : blocked ? (
      <>
        <strong>Your own evidence argues against it.</strong> Look again at {reason(blocked.id)}.
      </>
    ) : !settled ? (
      <>
        <strong>Possible, and not yet earned.</strong> {left.length} explanations still fit the{" "}
        {opened.length + 1} {opened.length === 0 ? "trace" : "traces"} you have. Open one that would
        split them.
      </>
    ) : (
      <>
        <strong>
          Supported, with {opened.length} {opened.length === 1 ? "trace" : "traces"} opened.
        </strong>{" "}
        {current.story}
      </>
    );

  const solved = CASES.filter((c) => {
    const out = new Set(
      [...readOpen(c.id)].flatMap((id) => finding(id as TraceId, c.rows, readOpen(c.id)).out),
    );
    return CAUSES.filter((k) => !out.has(k.id)).length === 1 && value[`call${c.id}`] === c.answer;
  }).length;

  return (
    <div className="lab-stack">
      <div role="group" aria-labelledby={groupId}>
        <div id={groupId} style={{ fontSize: 13, marginBottom: 5 }}>
          Three reports of a stalled wrist. The operator saw the same screen each time.
        </div>
        <div className="lab-row">
          {CASES.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === current.id}
              onClick={() => onChange({ incident: c.id })}
            >
              Incident {c.id}
            </button>
          ))}
        </div>
      </div>
      <p>
        The display froze at 1°. Pick the trace that would split the remaining explanations, then
        the next. Two or three are enough if you choose well.
      </p>

      <label>
        <input
          type="checkbox"
          checked={compare}
          onChange={(e) => onChange({ compare: e.target.checked })}
        />
        Overlay a known-good run, dashed
      </label>

      <div>
        <div style={{ fontWeight: 600, fontSize: 13 }}>{DISPLAY.name}</div>
        <Strip trace={DISPLAY} rows={current.rows} compare={compare} at={at} />
      </div>
      <div className="lab-row" role="group" aria-label="Open a trace">
        {TRACES.map((t) => {
          const isOpen = opened.includes(t.id);
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={isOpen}
              onClick={() =>
                onChange({ [openKey]: isOpen ? opened.replace(t.id, "") : opened + t.id })
              }
            >
              {t.name}
            </button>
          );
        })}
      </div>
      {[...opened].map((id) => {
        const t = TRACES.find((v) => v.id === id)!;
        return (
          <div key={id}>
            <div style={{ fontSize: 13 }}>
              <strong>{t.name}.</strong> {finding(t.id, current.rows, opened).text}
            </div>
            <Strip trace={t} rows={current.rows} compare={compare} at={at} />
          </div>
        );
      })}
      {opened.includes("v") && !opened.includes("k") && (
        <p className="lab-hint">
          A frozen video can also mislead. The frame counter would show whether this picture is
          live.
        </p>
      )}

      <div>
        <label htmlFor={sliderId} style={{ display: "flex", justifyContent: "space-between" }}>
          <span>Line up every trace at</span>
          <span style={mono}>{at * 50} ms</span>
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={3}
          step={1}
          value={at}
          aria-valuetext={`${at * 50} milliseconds`}
          onChange={(e) => onChange({ at: Number(e.target.value) })}
        />
      </div>

      <div
        className="lab-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,260px),1fr))" }}
      >
        <div>
          <h3>Where could it be?</h3>
          <Station left={left} row={row} opened={opened} />
          <p className="lab-hint">Teal marks places your evidence has not cleared.</p>
        </div>
        <div>
          <h3 aria-live="polite">{left.length} of 5 explanations left</h3>
          <ul style={{ listStyle: "none" }}>
            {CAUSES.map((c) => {
              const by = ruledOut.get(c.id);
              return (
                <li
                  key={c.id}
                  style={{
                    padding: "6px 0",
                    borderBottom: `1px solid ${LINE}`,
                    color: by ? MUTED : FG,
                  }}
                >
                  <span
                    style={{
                      textDecoration: by ? "line-through" : undefined,
                      fontWeight: by ? 400 : 600,
                    }}
                  >
                    {c.name}
                  </span>
                  <div className="lab-hint">
                    {by ? `Does not fit ${reason(c.id)}` : "Still fits"}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div>
        <h3>What would you write on the ticket?</h3>
        <div className="lab-row" role="group" aria-label="Your call">
          {CALLS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={call === c.id}
              onClick={() => onChange({ [callKey]: c.id })}
            >
              {c.name}
            </button>
          ))}
        </div>
        {call && (
          <p role="status" style={{ marginTop: 10 }}>
            {verdict}
          </p>
        )}
        <p className="lab-hint" style={{ marginTop: 6 }}>
          {solved} of 3 incidents located
        </p>
      </div>

      {solved === 3 && (
        <div>
          <h3>Same screen, three different faults</h3>
          <div className="lab-scroll">
            <table style={{ overflowWrap: "normal" }}>
              <caption className="lab-hint" style={{ textAlign: "left" }}>
                Every trace at 150 ms
              </caption>
              <thead>
                <tr>
                  <th scope="col">Run</th>
                  <th scope="col">Command</th>
                  <th scope="col">Display</th>
                  <th scope="col">Wrist age</th>
                  <th scope="col">Neighbor age</th>
                  <th scope="col">Wrist on video</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { name: "Known good", r: GOOD[3] },
                  ...CASES.map((c) => ({ name: `Incident ${c.id}`, r: c.rows[3] })),
                ].map(({ name, r }) => (
                  <tr key={name}>
                    <th scope="row">{name}</th>
                    <td>{r[1]}°</td>
                    <td>{r[2]}°</td>
                    <td>{r[3]} ms</td>
                    <td>{r[4]} ms</td>
                    <td>{r[6]}°</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <details>
        <summary>Read the opened traces as a table</summary>
        <div className="lab-scroll">
          <table style={{ overflowWrap: "normal" }}>
            <thead>
              <tr>
                <th scope="col">Trace</th>
                {current.rows.map((r) => (
                  <th key={r[0]} scope="col">
                    {r[0]} ms
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[DISPLAY, ...[...opened].map((id) => TRACES.find((t) => t.id === id)!)].map(
                (t: Omit<Trace, "id">) => (
                  <tr key={t.name}>
                    <th scope="row">{t.name}</th>
                    {current.rows.map((r) => (
                      <td key={r[0]}>{t.beat ? "beat" : `${t.read(r)}${t.unit}`}</td>
                    ))}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </details>
      <p className="lab-hint">
        Assumes one fault at a time, one host boot and one clock for every trace. Real incidents can
        break all three. A gap may also come from the logger that collected the data. Simulated
        samples.
      </p>
    </div>
  );
}
