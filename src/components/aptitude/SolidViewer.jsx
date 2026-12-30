"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Box, Play, RotateCcw, RotateCw, X } from "lucide-react";
import { paintedCount, solidFor } from "@/lib/aptitude/solids";
import { useTheme } from "@/lib/theme";

const MODE_NAMES = { 3: "3 faces", 2: "2 faces", 1: "1 face", 0: "No face" };
const button = "inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 hover:border-slate-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";

/** Once opened, the model stays open for the next questions of this visit. */
let keepOpen = false;

/** A 3D model of the solid in a question. It gives the answer away, so show it only after the question is answered. */
export default function SolidViewer({ prompt }) {
  const solid = useMemo(() => solidFor(prompt), [prompt]);
  const [open, setOpen] = useState(keepOpen);
  if (!solid) return null;
  const toggle = (next) => { keepOpen = next; setOpen(next); };
  if (!open) return <button type="button" onClick={() => toggle(true)} className={`${button} mt-4`}><Box size={17} />See it in 3D</button>;
  return <Model solid={solid} onClose={() => toggle(false)} />;
}

function Model({ solid, onClose }) {
  const { theme } = useTheme();
  const holder = useRef(null);
  const scene = useRef(null);
  const [status, setStatus] = useState("loading");
  const [amount, setAmount] = useState(0);
  const [mode, setMode] = useState(solid.kind === "painted" ? String(solid.faces) : null);
  const modes = solid.kind === "painted" ? ["3", "2", "1", "0"] : solid.kind === "views" ? ["First view", "Second view", "Opposite face"] : solid.kind === "net" ? [`See ${solid.asked}`, `See ${solid.opposite}`] : [];

  useEffect(() => {
    let active = true;
    let made = null;
    // three.js is large, so it is only downloaded when someone opens a model.
    import("./solid-scene").then(({ SolidScene }) => {
      if (!active) return;
      made = new SolidScene(holder.current, solid, { dark: theme === "dark", still: matchMedia("(prefers-reduced-motion: reduce)").matches, onAmount: setAmount });
      scene.current = made;
      setStatus("ready");
      if (solid.slider) made.play();
    }).catch(() => { if (active) setStatus("failed"); });
    return () => { active = false; scene.current = null; made?.dispose(); };
  }, [solid, theme]);

  const choose = (id) => { setMode(id); scene.current?.setMode(id); };
  return <figure className="mt-4 overflow-hidden rounded-xl border border-slate-200">
    <div className="flex items-start gap-3 border-b border-slate-200 bg-white px-4 py-3">
      <figcaption className="mr-auto text-sm leading-6 text-slate-700">{solid.caption}</figcaption>
      <button type="button" onClick={onClose} aria-label="Close the 3D model" className="-mr-1 rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"><X size={17} /></button>
    </div>
    <div className="relative h-72 bg-slate-50 sm:h-80">
      <div ref={holder} role="img" aria-label={`3D model. ${solid.caption}`} className="absolute inset-0" />
      {status !== "ready" && <p role="status" className="absolute inset-0 grid place-items-center px-6 text-center text-sm text-slate-600">{status === "loading" ? "Loading the model…" : "This browser could not draw the 3D model. The written solution above has every step."}</p>}
    </div>
    {status === "ready" && <div className="flex flex-wrap items-center gap-2.5 border-t border-slate-200 bg-white px-4 py-3">
      {solid.slider && <label className="flex min-w-60 flex-1 items-center gap-3 text-sm font-medium text-slate-800"><span className="shrink-0">{solid.slider}</span><input type="range" min="0" max="1" step="0.01" value={amount} onChange={(event) => { scene.current?.stop(); scene.current?.setAmount(Number(event.target.value)); }} className="h-1.5 w-full min-w-24 accent-blue-600" /></label>}
      {solid.slider && <button type="button" onClick={() => scene.current?.play()} aria-label="Play the movement again" className={button}><Play size={15} /></button>}
      {modes.length > 0 && <div role="group" aria-label="What to show" className="flex flex-wrap gap-1.5">{modes.map((id) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => choose(id)} className={`rounded-full px-3 py-1.5 text-xs font-semibold ${mode === id ? "bg-slate-950 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"}`}>{solid.kind === "painted" ? `${MODE_NAMES[id]}: ${paintedCount(solid.n, Number(id))}` : id}</button>)}</div>}
      <span className="ml-auto flex gap-1.5"><button type="button" onClick={() => scene.current?.turn(-Math.PI / 4)} aria-label="Turn the model left" className={button}><RotateCcw size={15} /></button><button type="button" onClick={() => scene.current?.turn(Math.PI / 4)} aria-label="Turn the model right" className={button}><RotateCw size={15} /></button></span>
    </div>}
  </figure>;
}
