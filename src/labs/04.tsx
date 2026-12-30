"use client";

import { useId } from "react";
import type { LabProps } from "@/lib/types";

type Need = "either" | "both";
type Gate = "and" | "or";
type Down = Record<string, boolean>;

/** Loss of the job, from the physical paths. */
const taskLost = (d: Down, need: Need) => d.H || (need === "either" ? d.A && d.B : d.A || d.B);
/** Loss of the job, as the student's tree predicts it. */
const treeLost = (d: Down, gate: Gate) => d.H || (gate === "and" ? d.A && d.B : d.A || d.B);

/** Every minimal set of failures that causes the loss, by checking all subsets from small to large. */
function minimalCuts(parts: string[], lost: (d: Down) => boolean) {
  const sets = Array.from({ length: 2 ** parts.length }, (_, m) =>
    parts.filter((_, i) => m & (1 << i)),
  ).sort((a, b) => a.length - b.length);
  const cuts: string[][] = [];
  for (const set of sets) {
    if (cuts.some((c) => c.every((p) => set.includes(p)))) continue;
    if (lost(Object.fromEntries(parts.map((p) => [p, set.includes(p)])))) cuts.push(set);
  }
  return cuts;
}

const NAMES: Record<string, string> = {
  H: "Hub",
  A: "A",
  B: "B",
  C: "C",
  H1: "Hub 1",
  H2: "Hub 2",
};
const show = (set: string[]) =>
  `{${set.map((p) => NAMES[p].replace(" ", "\u00a0")).join(",\u00a0")}}`;
const list = (sets: string[][]) =>
  sets.length < 2
    ? sets.map(show).join("")
    : `${sets.slice(0, -1).map(show).join(", ")} and ${show(sets[sets.length - 1])}`;
const SETS = [["H"], ["A"], ["B"], ["A", "B"], ["H", "A"], ["H", "B"], ["H", "A", "B"]];
const ROWS: Down[] = Array.from({ length: 8 }, (_, m) => ({
  H: !!(m & 4),
  A: !!(m & 2),
  B: !!(m & 1),
}));

const DESIGNS = [
  {
    id: "now",
    name: "As built",
    parts: ["H", "A", "B"],
    paths: [
      ["H", "A"],
      ["H", "B"],
    ],
  },
  {
    id: "third",
    name: "Third camera, same hub",
    parts: ["H", "A", "B", "C"],
    paths: [
      ["H", "A"],
      ["H", "B"],
      ["H", "C"],
    ],
  },
  {
    id: "hub",
    name: "Second hub for camera B",
    parts: ["H1", "H2", "A", "B"],
    paths: [
      ["H1", "A"],
      ["H2", "B"],
    ],
  },
] as const;
const designLost = (paths: readonly (readonly string[])[], need: Need) => (d: Down) =>
  paths.filter((p) => p.every((x) => !d[x])).length < (need === "either" ? 1 : 2);

const ui = { fontFamily: "var(--font-ui)", fontSize: 12 } as const;
const FG = "var(--foreground)";
const MUTED = "var(--muted-foreground)";
const LINE = "var(--border-hover)";
const TEAL = "var(--link)";
const RED = "var(--destructive)";

function Choice<T extends string>(props: {
  label: string;
  value: T | "";
  options: readonly { id: T; name: string }[];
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

function GateMark({ x, y, kind, hot }: { x: number; y: number; kind: Gate; hot: boolean }) {
  const d =
    kind === "and"
      ? "M-20,16 V0 A20,18 0 0 1 20,0 V16 Z"
      : "M-20,16 C-20,-4 -8,-13 0,-19 C8,-13 20,-4 20,16 Q0,6 -20,16 Z";
  return (
    <g transform={`translate(${x},${y})`}>
      <path
        d={d}
        fill={hot ? "var(--danger-bg)" : "var(--accent-bg)"}
        stroke={hot ? RED : TEAL}
        strokeWidth={2}
      />
      <text y={6} textAnchor="middle" fill={FG} style={{ ...ui, fontSize: 11, fontWeight: 700 }}>
        {kind.toUpperCase()}
      </text>
    </g>
  );
}

function FaultTree({ down, gate }: { down: Down; gate: Gate }) {
  const both = gate === "and" ? down.A && down.B : down.A || down.B;
  const top = down.H || both;
  const wire = (d: string, hot: boolean) => (
    <path d={d} fill="none" stroke={hot ? RED : LINE} strokeWidth={hot ? 3.5 : 1.5} />
  );
  const event = (x: number, y: number, name: string, hot: boolean) => (
    <g>
      <circle
        cx={x}
        cy={y}
        r={25}
        fill={hot ? "var(--danger-bg)" : "var(--background)"}
        stroke={hot ? RED : FG}
        strokeWidth={hot ? 2.5 : 1.5}
      />
      <text x={x} y={y - 2} textAnchor="middle" fill={FG} style={{ ...ui, fontSize: 11 }}>
        {name}
      </text>
      <text
        x={x}
        y={y + 12}
        textAnchor="middle"
        fill={hot ? RED : MUTED}
        style={{ ...ui, fontSize: 11, fontWeight: 700 }}
      >
        {hot ? "down" : "up"}
      </text>
    </g>
  );
  return (
    <svg
      viewBox="0 0 320 296"
      width="100%"
      style={{ maxWidth: 430 }}
      role="img"
      aria-label={`Fault tree. Top event, required view lost, is ${top ? "true" : "false"}. It is an OR of hub down and an ${gate.toUpperCase()} of camera A down and camera B down. Hub ${down.H ? "down" : "up"}, A ${down.A ? "down" : "up"}, B ${down.B ? "down" : "up"}.`}
    >
      {wire("M160,40 V60", top)}
      {wire("M150,92 V112 H76 V131", down.H)}
      {wire("M170,92 V112 H226 V130", both)}
      {wire("M226,162 V170", both)}
      {wire("M216,200 V214 H170 V229", down.A)}
      {wire("M236,200 V214 H284 V229", down.B)}
      <rect
        x={78}
        y={6}
        width={164}
        height={36}
        fill={top ? RED : "var(--background)"}
        stroke={top ? RED : FG}
        strokeWidth={1.5}
      />
      <text
        x={160}
        y={29}
        textAnchor="middle"
        fill={top ? "var(--background)" : FG}
        style={{ ...ui, fontWeight: 600 }}
      >
        {top ? "Required view lost" : "Required view kept"}
      </text>
      <GateMark x={160} y={78} kind="or" hot={top} />
      {event(76, 156, "Hub", down.H)}
      <rect
        x={168}
        y={130}
        width={116}
        height={32}
        fill="var(--background)"
        stroke={both ? RED : FG}
        strokeWidth={1.5}
      />
      <text x={226} y={151} textAnchor="middle" fill={FG} style={{ ...ui, fontSize: 11 }}>
        Camera paths fail
      </text>
      <GateMark x={226} y={188} kind={gate} hot={both} />
      {event(170, 254, "Path A", down.A)}
      {event(284, 254, "Path B", down.B)}
      <text x={6} y={254} fill={MUTED} style={{ ...ui, fontSize: 11 }}>
        Your gate sits
      </text>
      <text x={6} y={269} fill={MUTED} style={{ ...ui, fontSize: 11 }}>
        above A and B
      </text>
    </svg>
  );
}

function SuccessDiagram({ down, need }: { down: Down; need: Need }) {
  const ok = !taskLost(down, need);
  const h = !down.H;
  const a = h && !down.A;
  const b = need === "either" ? h && !down.B : a && !down.B;
  const wire = (d: string, live: boolean) => (
    <path
      d={d}
      fill="none"
      stroke={live ? TEAL : LINE}
      strokeWidth={live ? 4 : 1.5}
      strokeDasharray={live ? undefined : "4 4"}
    />
  );
  const block = (x: number, y: number, name: string, bad: boolean) => (
    <g>
      <rect
        x={x - 27}
        y={y - 18}
        width={54}
        height={36}
        fill={bad ? "var(--danger-bg)" : "var(--background)"}
        stroke={bad ? RED : FG}
        strokeWidth={bad ? 2.5 : 1.5}
      />
      <text x={x} y={y - 2} textAnchor="middle" fill={FG} style={ui}>
        {name}
      </text>
      <text
        x={x}
        y={y + 12}
        textAnchor="middle"
        fill={bad ? RED : MUTED}
        style={{ ...ui, fontSize: 11, fontWeight: 700 }}
      >
        {bad ? "down" : "up"}
      </text>
    </g>
  );
  return (
    <svg
      viewBox="0 0 320 150"
      width="100%"
      style={{ maxWidth: 430 }}
      role="img"
      aria-label={`Success diagram. Hub in series with ${need === "either" ? "A and B in parallel" : "A and then B in series"}. A working path ${ok ? "reaches" : "does not reach"} the finish.`}
    >
      {need === "either" ? (
        <>
          {wire("M18,74 H62", true)}
          {wire("M116,74 H140 V36 H164", h)}
          {wire("M140,74 V112 H164", h)}
          {wire("M218,36 H248 V74", a)}
          {wire("M218,112 H248 V74", b)}
          {wire("M248,74 H300", ok)}
          {block(89, 74, "Hub", down.H)}
          {block(191, 36, "Path A", down.A)}
          {block(191, 112, "Path B", down.B)}
        </>
      ) : (
        <>
          {wire("M18,74 H44", true)}
          {wire("M98,74 H132", h)}
          {wire("M186,74 H220", a)}
          {wire("M274,74 H300", b)}
          {block(71, 74, "Hub", down.H)}
          {block(159, 74, "Path A", down.A)}
          {block(247, 74, "Path B", down.B)}
        </>
      )}
      <circle cx={14} cy={74} r={6} fill={FG} />
      <circle
        cx={304}
        cy={74}
        r={8}
        fill={ok ? TEAL : "var(--background)"}
        stroke={ok ? TEAL : RED}
        strokeWidth={2.5}
      />
      <text
        x={316}
        y={104}
        textAnchor="end"
        fill={ok ? TEAL : RED}
        style={{ ...ui, fontWeight: 700 }}
      >
        {ok ? "view" : "no view"}
      </text>
    </svg>
  );
}

function Wiring({ design, need }: { design: (typeof DESIGNS)[number]; need: Need }) {
  const cams = design.paths.map((p) => p[1]);
  const hubs = [...new Set(design.paths.map((p) => p[0]))];
  const y = (i: number, n: number) => 60 + (i - (n - 1) / 2) * 38;
  const singles = minimalCuts([...design.parts], designLost(design.paths, need))
    .filter((c) => c.length === 1)
    .flat();
  const node = (x: number, yy: number, id: string, w: number) => (
    <g key={id}>
      <rect
        x={x}
        y={yy - 14}
        width={w}
        height={28}
        fill={singles.includes(id) ? "var(--danger-bg)" : "var(--background)"}
        stroke={singles.includes(id) ? RED : TEAL}
        strokeWidth={2}
      />
      <text x={x + w / 2} y={yy + 4} textAnchor="middle" fill={FG} style={ui}>
        {NAMES[id]}
      </text>
    </g>
  );
  return (
    <svg
      viewBox="0 0 220 120"
      width="100%"
      style={{ maxWidth: 260 }}
      role="img"
      aria-label={`${design.name}: ${design.paths.map(([h, c]) => `camera ${NAMES[c]} through ${NAMES[h].toLowerCase()}`).join(", ")}, to the host. Single points: ${singles.map((p) => NAMES[p]).join(", ") || "none"}.`}
    >
      {design.paths.map(([h, c], i) => (
        <line
          key={c}
          x1={42}
          y1={y(i, cams.length)}
          x2={86}
          y2={y(hubs.indexOf(h), hubs.length)}
          stroke={LINE}
          strokeWidth={2}
        />
      ))}
      {hubs.map((h, i) => (
        <line
          key={h}
          x1={138}
          y1={y(i, hubs.length)}
          x2={176}
          y2={60}
          stroke={LINE}
          strokeWidth={2}
        />
      ))}
      {cams.map((c, i) => node(10, y(i, cams.length), c, 34))}
      {hubs.map((h, i) => node(86, y(i, hubs.length), h, 52))}
      <text x={180} y={64} fill={MUTED} style={ui}>
        host
      </text>
    </svg>
  );
}

const COUNTS = [
  { id: "3", name: "3 of 8" },
  { id: "4", name: "4 of 8" },
  { id: "6", name: "6 of 8" },
] as const;

export default function Lab({ value, onChange }: LabProps) {
  const need: Need = value.need === "both" ? "both" : "either";
  const gate: Gate = value.gate === "or" ? "or" : "and";
  const down: Down = { H: value.H === true, A: value.A === true, B: value.B === true };
  const picks =
    typeof value.picks === "string"
      ? value.picks.split(",").filter((k) => SETS.some((s) => s.join("") === k))
      : [];
  const cutsShown = value.cuts === true;
  const guess = value.guess === "third" || value.guess === "hub" ? value.guess : "";

  const right = (gate === "and") === (need === "either");
  const treeCuts = minimalCuts(["H", "A", "B"], (d) => treeLost(d, gate));
  const taskCuts = minimalCuts(["H", "A", "B"], (d) => taskLost(d, need));
  const keys = treeCuts.map((c) => c.join(""));
  const matched = picks.length === keys.length && picks.every((k) => keys.includes(k));
  const misses = ROWS.filter((d) => treeLost(d, gate) !== taskLost(d, need));
  const treeNow = treeLost(down, gate);
  const taskNow = taskLost(down, need);
  const oversized = picks
    .map((k) => SETS.find((s) => s.join("") === k)!)
    .find(
      (s) =>
        treeLost(Object.fromEntries(s.map((p) => [p, true])), gate) && !keys.includes(s.join("")),
    );
  const tooSmall = picks
    .map((k) => SETS.find((s) => s.join("") === k)!)
    .find((s) => !treeLost(Object.fromEntries(s.map((p) => [p, true])), gate));
  const hide = { cuts: false, picks: "" };
  const count = COUNTS.find((c) => c.id === value.count)?.id ?? "";
  const kept = ROWS.filter((d) => !taskLost(d, need)).length;

  return (
    <div className="lab-stack">
      <p>
        This is Station 5. Path A carries the wrist view, path B carries the overhead view, and both
        feed one hub.
      </p>
      <Choice
        label="Make a call first. The task accepts either view. Each of the three parts is up or down, which makes eight combinations. How many still deliver a view?"
        value={count}
        options={COUNTS}
        onPick={(id) =>
          onChange({
            count: id,
            need: "either",
            gate: "and",
            H: false,
            A: false,
            B: false,
            ...hide,
          })
        }
      />
      {count && (
        <p role="status">
          <strong>
            {count === "3"
              ? "Yes, 3 of 8 while either view will do."
              : "It is 3 of 8 while either view will do."}
          </strong>{" "}
          {count === "6"
            ? "Two cameras cover 3 of their own 4 combinations, which gives 6 of 8. The hub is down in half of those."
            : "The hub alone wipes out four, and losing both paths takes one more."}{" "}
          Now choose what the task needs, choose the gate, and break things.
        </p>
      )}
      <div className="lab-grid">
        <Choice
          label="The task needs"
          value={need}
          options={[
            { id: "either", name: "Either view" },
            { id: "both", name: "Both views" },
          ]}
          onPick={(id) => onChange({ need: id, ...hide })}
        />
        <Choice
          label="Your gate above A down, B down"
          value={gate}
          options={[
            { id: "and", name: "AND" },
            { id: "or", name: "OR" },
          ]}
          onPick={(id) => onChange({ gate: id, ...hide })}
        />
      </div>
      <div className="lab-row" role="group" aria-label="Inject faults">
        <span style={{ fontSize: 13 }}>Inject faults</span>
        {(["H", "A", "B"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={down[k]}
            onClick={() => onChange({ [k]: !down[k] })}
          >
            {k === "H" ? "Hub" : `Path ${k}, ${k === "A" ? "wrist" : "overhead"},`}{" "}
            {down[k] ? "down" : "up"}
          </button>
        ))}
      </div>

      <div
        className="lab-grid"
        style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,270px),1fr))" }}
      >
        <div>
          <h3>Your fault tree predicts</h3>
          <FaultTree down={down} gate={gate} />
        </div>
        <div>
          <h3>The success diagram delivers</h3>
          <SuccessDiagram down={down} need={need} />
          <p role="status">
            {treeNow === taskNow ? (
              taskNow ? (
                "Both say the required view is lost."
              ) : (
                "Both say the required view survives."
              )
            ) : treeNow ? (
              <>
                <strong>They disagree.</strong> Your tree declares a loss, and the task still has
                the view it needs.
              </>
            ) : (
              <>
                <strong>They disagree.</strong> Your tree says all is well, and the task has lost a
                view it needs.
              </>
            )}
            {treeNow === taskNow &&
              !right &&
              " Try one camera at a time before you trust the tree."}
          </p>
        </div>
      </div>

      <div>
        <h3>Which failure sets are minimal cuts of your tree?</h3>
        <p>
          A cut set causes the loss. It is minimal if removing any member stops it from doing so.
          Pick them, then check.
        </p>
        <div
          className="lab-row"
          role="group"
          aria-label="Candidate minimal cut sets"
          style={{ marginTop: 8 }}
        >
          {SETS.map((s) => {
            const k = s.join("");
            const on = picks.includes(k);
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() =>
                  onChange({
                    picks: (on ? picks.filter((p) => p !== k) : [...picks, k]).join(","),
                    cuts: false,
                  })
                }
              >
                {show(s)}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          style={{ marginTop: 10 }}
          aria-expanded={cutsShown}
          onClick={() => onChange({ cuts: !cutsShown })}
        >
          {cutsShown ? "Hide the cuts" : picks.length ? "Check my cuts" : "Reveal the cuts"}
        </button>
        {cutsShown && (
          <div role="status" style={{ marginTop: 10 }}>
            <p>
              <strong>{picks.length ? (matched ? "Exactly right. " : "Not quite. ") : ""}</strong>
              The minimal cuts of this tree are <strong>{list(treeCuts)}</strong>.{" "}
              {treeCuts.filter((c) => c.length === 1).length === 1
                ? "One is a single point of failure."
                : `All ${treeCuts.length} are single points of failure.`}
            </p>
            {!matched && oversized && (
              <p>
                {show(oversized)} does cause the loss, but a smaller set inside it already does.
              </p>
            )}
            {!matched && tooSmall && <p>{show(tooSmall)} leaves the tree’s top event false.</p>}
            {!right && (
              <p>
                These belong to a tree that does not match the task. The task itself has{" "}
                {list(taskCuts)}.
              </p>
            )}
          </div>
        )}
      </div>

      <div>
        <h3>All eight combinations</h3>
        <p style={{ marginBottom: 8 }}>
          {misses.length === 0 ? (
            "The tree and the success diagram agree on every row. One is the negative of the other."
          ) : (
            <>
              <strong>{misses.length} rows disagree.</strong> Falsifying test: fail only path{" "}
              {misses[0].A ? "A" : "B"}, with everything else up. The tree says{" "}
              {treeLost(misses[0], gate) ? "lost" : "kept"} and the task says{" "}
              {taskLost(misses[0], need) ? "lost" : "kept"}, so the gate is wrong.
            </>
          )}{" "}
          The task keeps its view in <strong>{kept} of 8</strong>.
        </p>
        <div className="lab-scroll">
          <table style={{ overflowWrap: "normal" }}>
            <thead>
              <tr>
                <th scope="col">Load</th>
                <th scope="col">Hub</th>
                <th scope="col">A</th>
                <th scope="col">B</th>
                <th scope="col">Tree</th>
                <th scope="col">Task</th>
                <th scope="col">Agree</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map((d) => {
                const now = d.H === down.H && d.A === down.A && d.B === down.B;
                const t = treeLost(d, gate);
                const s = taskLost(d, need);
                const label = `hub ${d.H ? "down" : "up"}, A ${d.A ? "down" : "up"}, B ${d.B ? "down" : "up"}`;
                return (
                  <tr
                    key={label}
                    style={{
                      background:
                        t !== s ? "var(--danger-bg)" : now ? "var(--accent-bg)" : undefined,
                    }}
                  >
                    <td>
                      <button
                        type="button"
                        aria-pressed={now}
                        aria-label={`Load row: ${label}`}
                        onClick={() => onChange(d)}
                      >
                        {now ? "Shown" : "Try"}
                      </button>
                    </td>
                    {(["H", "A", "B"] as const).map((k) => (
                      <td key={k} style={{ color: d[k] ? RED : undefined }}>
                        {d[k] ? "down" : "up"}
                      </td>
                    ))}
                    <td>{t ? "lost" : "kept"}</td>
                    <td>{s ? "lost" : "kept"}</td>
                    <td>{t === s ? "yes" : <strong style={{ color: RED }}>no</strong>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="lab-stack">
        <Choice
          label={
            need === "either"
              ? "Counterfactual. You can buy one change. Which removes every single point of failure?"
              : "Counterfactual. The task still needs any two views. Which change removes the hub as a single point of failure?"
          }
          value={guess}
          options={[
            { id: "third", name: "Third camera, same hub" },
            { id: "hub", name: "Second hub for camera B" },
          ]}
          onPick={(id) => onChange({ guess: id })}
        />
        {guess && (
          <>
            <div
              className="lab-grid"
              style={{ gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,200px),1fr))" }}
            >
              {DESIGNS.map((d) => {
                const cuts = minimalCuts([...d.parts], designLost(d.paths, need));
                const n = cuts.filter((c) => c.length === 1).length;
                return (
                  <div key={d.id} className="lab-stat">
                    <div style={{ fontWeight: 600 }}>{d.name}</div>
                    <Wiring design={d} need={need} />
                    <div>
                      <span className="lab-value">{n}</span> single {n === 1 ? "point" : "points"}
                    </div>
                    <div className="lab-hint">Minimal cuts {cuts.map(show).join(", ")}</div>
                  </div>
                );
              })}
            </div>
            <p role="status">
              {need === "either" ? (
                <>
                  <strong>
                    {guess === "hub" ? "Yes, the second hub." : "The second hub does."}
                  </strong>{" "}
                  A third camera only enlarges the camera cut. Every view still crosses the same
                  hub.
                </>
              ) : (
                <>
                  <strong>Neither one does.</strong> With two views required, a third camera covers
                  a lost camera and leaves the hub. Two hubs with one camera each make either hub
                  fatal.
                </>
              )}
            </p>
          </>
        )}
      </div>
      <p className="lab-hint">
        Assumes each part is fully up or fully down, and that host, power and software stay up. Draw
        those in before calling a real station free of single points. Synthetic task and wiring.
      </p>
    </div>
  );
}
