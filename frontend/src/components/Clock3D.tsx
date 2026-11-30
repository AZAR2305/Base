"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { ClockSide, ClockState } from "@/lib/clock";
import { bps, clock, weight } from "@/lib/format";
import { createChessClockModel, type FaceHandle } from "@/lib/three/chessClockModel";
import ClockFaces, { sideScore } from "./ClockFaces";

function drawFace(face: FaceHandle, side: ClockSide, state: ClockState, _leaderLit: boolean, mono: string, nowMs: number) {
  const { ctx, canvas, texture } = face;
  const W = canvas.width;
  const H = canvas.height;
  const waiting = side.side === "black" && state.status === "OPEN";
  const score = sideScore(state, side.side);
  const lit = score ? score !== "0" : state.leader === side.side;
  const draw = score === "½";

  ctx.fillStyle = draw ? "#efe4c6" : lit ? "#cdd8bb" : "#a9b29c";
  ctx.fillRect(0, 0, W, H);
  // inner shade along the top edge, like a recessed LCD
  const g = ctx.createLinearGradient(0, 0, 0, 28);
  g.addColorStop(0, "rgba(0,0,0,0.22)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, 28);

  const ink = "#1c2416";
  ctx.fillStyle = ink;
  ctx.textBaseline = "alphabetic";

  // header: side marker + label
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.fillStyle = side.side === "white" ? "#f3f5f1" : ink;
  ctx.fillRect(34, 36, 22, 22);
  ctx.strokeRect(34, 36, 22, 22);
  ctx.fillStyle = ink;
  ctx.font = `500 28px ${mono}`;
  ctx.fillText(side.side === "white" ? "WHITE" : "BLACK", 70, 58);
  ctx.textAlign = "right";
  if (score) {
    ctx.font = `600 44px ${mono}`;
    ctx.fillStyle = draw ? "#8d6a1f" : ink;
    ctx.fillText(score, W - 34, 66);
    if (score === "0") {
      // fallen flag: pin, pivot and a drooped red pennant
      const x = W - 92;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(x, 30, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x - 2, 30, 4, 38);
      ctx.fillStyle = "#a8322a";
      ctx.beginPath();
      ctx.moveTo(x + 3, 36);
      ctx.lineTo(x + 22, 68);
      ctx.lineTo(x + 3, 62);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = ink;
  } else if (lit) {
    ctx.font = `600 28px ${mono}`;
    ctx.fillText("AHEAD", W - 34, 58);
  }
  ctx.textAlign = "left";

  // big return
  ctx.font = `600 96px ${mono}`;
  ctx.fillText(waiting ? "—" : bps(side.returnBps), 30, 178);

  // footer: line-up and time
  // right side first, so the line-up can be fitted into what's left
  let rightW = 0;
  const right = state.endsAt ? clock(state.endsAt * 1000 - nowMs) : null;
  if (right) {
    ctx.font = `600 46px ${mono}`;
    rightW = ctx.measureText(right).width;
    ctx.textAlign = "right";
    ctx.fillText(right, W - 34, H - 30);
    ctx.textAlign = "left";
  }
  ctx.font = `500 30px ${mono}`;
  const room = W - 34 - 34 - rightW - 24;
  const parts = waiting ? ["SEAT OPEN"] : side.legs.map((l) => `${l.symbol.replace(/c$/, "")} ${weight(l.weightBps)}`);
  let shown = parts.length;
  const textFor = (n: number) => parts.slice(0, n).join(" · ") + (n < parts.length ? ` +${parts.length - n}` : "");
  while (shown > 1 && ctx.measureText(textFor(shown)).width > room) shown--;
  ctx.fillText(textFor(shown), 34, H - 34);
  texture.needsUpdate = true;
}

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function Clock3D({ state, onReady }: { state: ClockState; onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const readyRef = useRef(onReady);
  readyRef.current = onReady;
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    if (!webglAvailable()) {
      setFallback(true);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mono =
      getComputedStyle(document.documentElement).getPropertyValue("--font-martian").trim() || "ui-monospace, monospace";

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      setFallback(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    const baseCam = new THREE.Vector3(1.6, 3.0, 7.4);
    camera.position.copy(baseCam);
    const lookAt = new THREE.Vector3(0, 0.45, 0);

    scene.add(new THREE.HemisphereLight("#fbfdf8", "#aeb7ab", 1.4));
    const key = new THREE.DirectionalLight("#fff8e8", 2.4);
    key.position.set(-3, 6, 5);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.radius = 6;
    key.shadow.camera.left = -4;
    key.shadow.camera.right = 4;
    key.shadow.camera.top = 4;
    key.shadow.camera.bottom = -4;
    scene.add(key);
    const rim = new THREE.DirectionalLight("#dfe6ff", 0.6);
    rim.position.set(4, 3, -4);
    scene.add(rim);

    const groundGeo = new THREE.PlaneGeometry(20, 20);
    const groundMat = new THREE.ShadowMaterial({ opacity: 0.16 });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const model = createChessClockModel();
    model.group.rotation.y = -0.32;
    scene.add(model.group);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      camera.aspect = w / Math.max(1, h);
      // pull back on narrow frames so the whole clock stays in view
      camera.position.copy(baseCam).multiplyScalar(camera.aspect < 1.1 ? 1.35 : 1);
      camera.lookAt(lookAt);
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const pointer = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
      pointer.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    };
    if (!reduce) window.addEventListener("pointermove", onMove, { passive: true });

    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(el);

    let lastDraw = 0;
    let lastFrame = performance.now();
    let raf = 0;
    let disposed = false;

    const redrawFaces = (now: number) => {
      const s = stateRef.current;
      drawFace(model.faces.white, s.white, s, s.leader === "white", mono, now);
      drawFace(model.faces.black, s.black, s, s.leader === "black", mono, now);
      model.setLeader(s.leader);
    };

    // Entrance: the clock settles into place once.
    const enterStart = performance.now();
    const loop = (t: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(loop);
      if (!visible) return;
      const dt = Math.min(0.05, (t - lastFrame) / 1000);
      lastFrame = t;
      if (t - lastDraw > 500) {
        redrawFaces(Date.now());
        lastDraw = t;
      }
      const e = reduce ? 1 : Math.min(1, (t - enterStart) / 1100);
      const ease = 1 - Math.pow(1 - e, 4);
      model.group.position.y = (1 - ease) * 0.35;
      model.group.rotation.y += (-0.32 + pointer.x * 0.12 - model.group.rotation.y) * (reduce ? 1 : 0.06);
      model.group.rotation.x += (pointer.y * 0.04 - model.group.rotation.x) * (reduce ? 1 : 0.06);
      model.tick(dt);
      renderer.render(scene, camera);
      if (!announced) {
        announced = true;
        readyRef.current?.();
      }
    };
    let announced = false;

    const start = () => {
      redrawFaces(Date.now());
      raf = requestAnimationFrame(loop);
    };
    if (document.fonts?.ready) document.fonts.ready.then(start);
    else start();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("pointermove", onMove);
      model.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  if (fallback) return <ClockFaces state={state} />;

  return (
    <div className="relative w-full h-full">
      <div ref={host} className="absolute inset-0" />
      {/* Accessible text for the clock drawn in WebGL */}
      <p className="sr-only">
        {state.sample ? "Sample duel. " : `Duel ${state.duelId}. `}
        White {bps(state.white.returnBps)}, Black {bps(state.black.returnBps)}.
      </p>
    </div>
  );
}
