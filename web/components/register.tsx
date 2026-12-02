"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { animate } from "animejs";

export type Slab = {
  key: string;
  at: number;
  kind: "UP" | "DOWN" | "ABSTAIN" | "EMPTY";
  status: "open" | "hit" | "miss" | "void" | "abstain" | "empty";
  id?: number;
  p?: number;
  k?: number;
  horizon?: number;
  hash?: string;
  note?: string;
  href?: string;
};

type Progress = { get(): number; on(e: "change", f: (v: number) => void): () => void };

const CW = 1;
const CH = 1.42;
const R = 6.2;
const STEP = 0.205;
const ink = { bg: "#161a20", line: "rgba(220,228,240,0.16)", t1: "#e8ebef", t2: "#a4adba", t3: "#7a8392", brass: "#c9a45c", miss: "#d98276" };

function face(s: Slab, mono: string, sans: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 728;
  const g = c.getContext("2d")!;
  g.fillStyle = ink.bg;
  g.fillRect(0, 0, 512, 728);
  g.strokeStyle = ink.line;
  g.lineWidth = 2;
  g.strokeRect(20, 20, 472, 688);
  const stampColor = s.status === "hit" ? ink.brass : s.status === "miss" ? ink.miss : ink.t2;
  const time = s.at ? new Date(s.at * 1000).toISOString().slice(11, 16) + " UTC" : "";

  g.fillStyle = ink.t3;
  g.font = `500 22px ${mono}`;
  g.fillText(s.kind === "ABSTAIN" ? "ABSTENTION" : s.kind === "EMPTY" ? "NEXT SLOT" : `CALL #${s.id}`, 48, 76);
  g.textAlign = "right";
  g.fillText(time, 464, 76);
  g.textAlign = "left";

  g.fillStyle = ink.t1;
  g.font = `600 86px ${sans}`;
  g.fillText(s.kind === "EMPTY" ? "—" : s.kind === "ABSTAIN" ? "NONE" : s.kind, 44, 200);

  if (s.p !== undefined) {
    g.fillStyle = ink.t2;
    g.font = `500 24px ${mono}`;
    g.fillText("PROBABILITY", 48, 290);
    g.fillStyle = ink.t1;
    g.font = `500 64px ${mono}`;
    g.fillText(`${(s.p * 100).toFixed(1)}%`, 44, 360);
    g.fillStyle = "rgba(220,228,240,0.1)";
    g.fillRect(48, 388, 416, 10);
    g.fillStyle = s.status === "hit" ? ink.brass : ink.t1;
    g.fillRect(48, 388, 416 * Math.min(1, s.p), 10);
    g.fillStyle = ink.t3;
    g.font = `500 22px ${mono}`;
    g.fillText(`K ${s.k} TICKS   H ${Math.round((s.horizon ?? 0) / 60)} MIN`, 48, 446);
  } else {
    g.fillStyle = ink.t2;
    g.font = `500 26px ${mono}`;
    let line = "";
    let y = 300;
    for (const w of (s.note ?? "").toUpperCase().split(" ")) {
      if (g.measureText(line + w).width > 400) {
        g.fillText(line, 48, y);
        line = "";
        y += 38;
      }
      line += w + " ";
    }
    g.fillText(line, 48, y);
  }

  g.strokeStyle = ink.line;
  g.beginPath();
  g.moveTo(48, 520);
  g.lineTo(464, 520);
  g.stroke();
  if (s.hash) {
    g.fillStyle = ink.t3;
    g.font = `500 22px ${mono}`;
    g.fillText("COMMIT", 48, 566);
    g.fillStyle = ink.t2;
    g.fillText(`${s.hash.slice(0, 12)}…${s.hash.slice(-6)}`, 48, 600);
  }

  const label = s.status.toUpperCase();
  g.font = `600 30px ${mono}`;
  const w = g.measureText(label).width + 40;
  g.strokeStyle = stampColor;
  g.fillStyle = stampColor;
  g.lineWidth = 3;
  g.strokeRect(464 - w, 630, w, 52);
  g.fillText(label, 484 - w, 667);

  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function Register({ slabs, progress, onReady }: { slabs: Slab[]; progress: Progress; onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const ready = useRef(onReady);
  ready.current = onReady;

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let still = mq.matches;
    let dirty = true;
    const onMq = (e: MediaQueryListEvent) => {
      still = e.matches;
      dirty = true;
    };
    mq.addEventListener("change", onMq);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.domElement.setAttribute("aria-hidden", "true");
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog("#0d1014", 6, 11.5);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.5;
    const key = new THREE.DirectionalLight("#fff1d6", 2.2);
    key.position.set(2, 4, 3);
    scene.add(key, new THREE.AmbientLight("#ffffff", 0.6));

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 0.35, 0.4);
    camera.lookAt(0, 0, -R);

    const css = getComputedStyle(document.documentElement);
    const mono = `${css.getPropertyValue("--mono").trim() || "monospace"}, monospace`;
    const sans = `${css.getPropertyValue("--sans").trim() || "sans-serif"}, sans-serif`;
    const geo = new THREE.BoxGeometry(CW, CH, 0.025);
    const edge = {
      hit: new THREE.MeshStandardMaterial({ color: "#c9a45c", metalness: 0.9, roughness: 0.3 }),
      miss: new THREE.MeshStandardMaterial({ color: "#8e4a41", metalness: 0.4, roughness: 0.5 }),
      other: new THREE.MeshStandardMaterial({ color: "#2a313b", metalness: 0.5, roughness: 0.4 }),
    };

    const cards: { mesh: THREE.Mesh; i: number; lift: number }[] = [];
    const textures: THREE.Texture[] = [];
    const faces: THREE.Material[] = [];
    let disposed = false;

    document.fonts.ready.then(() => {
      if (disposed) return;
      slabs.forEach((s, i) => {
        const tex = face(s, mono, sans);
        textures.push(tex);
        const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, metalness: 0.05 });
        faces.push(front);
        const side = s.status === "hit" ? edge.hit : s.status === "miss" ? edge.miss : edge.other;
        const mesh = new THREE.Mesh(geo, [side, side, side, side, front, edge.other]);
        mesh.userData.i = i;
        scene.add(mesh);
        cards.push({ mesh, i, lift: 0 });
      });
      dirty = true;
      ready.current?.();
    });

    const last = slabs.length - 1;
    let offset = 0;
    let target = 0;
    const fan = { v: still ? 1 : 0 };
    let hover = -1;

    const fanIn = still
      ? null
      : animate(fan, {
          v: 1,
          duration: 1400,
          delay: 300,
          ease: "outExpo",
          onUpdate: () => {
            dirty = true;
          },
        });

    const layout = () => {
      for (const c of cards) {
        const rel = (c.i - last + offset) * STEP * fan.v;
        const r = R - c.lift;
        c.mesh.position.set(Math.sin(rel) * r, -0.1 + c.lift * 0.12, -Math.cos(rel) * r + 0.4);
        c.mesh.rotation.set(0, -rel, rel * -0.08);
        c.mesh.visible = Math.abs(rel) < 1.4;
      }
    };

    const resize = () => {
      const { width, height } = el.getBoundingClientRect();
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      const wide = width > 860;
      camera.setViewOffset(width, height, wide ? -width * 0.25 : 0, wide ? 0 : height * 0.3, width, height);
      camera.updateProjectionMatrix();
      dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const unScroll = progress.on("change", (v) => {
      target = still ? 0 : v * Math.min(last, 14);
      dirty = true;
    });

    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const pick = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ptr, camera);
      const hit = ray.intersectObjects(
        cards.filter((c) => c.mesh.visible).map((c) => c.mesh),
        false,
      )[0];
      return hit ? (hit.object.userData.i as number) : -1;
    };
    const onMove = (e: PointerEvent) => {
      const i = pick(e);
      if (i !== hover) {
        hover = i;
        el.style.cursor = i >= 0 && slabs[i].href ? "pointer" : "";
        dirty = true;
      }
    };
    const onClick = (e: PointerEvent) => {
      const i = pick(e);
      if (i >= 0 && slabs[i].href) window.open(slabs[i].href, "_blank", "noopener");
    };
    const onLeave = () => {
      hover = -1;
      el.style.cursor = "";
      dirty = true;
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onClick);
    el.addEventListener("pointerleave", onLeave);

    let visible = true;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      dirty = true;
    });
    io.observe(el);

    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      if (!visible) return;
      let moving = false;
      const d = target - offset;
      if (Math.abs(d) > 0.001) {
        offset += still ? d : d * 0.12;
        moving = true;
      }
      for (const c of cards) {
        const want = c.i === hover ? 0.35 : 0;
        if (Math.abs(want - c.lift) > 0.002) {
          c.lift += still ? want - c.lift : (want - c.lift) * 0.18;
          moving = true;
        }
      }
      if (!dirty && !moving) return;
      dirty = false;
      layout();
      renderer.render(scene, camera);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      fanIn?.pause();
      ro.disconnect();
      io.disconnect();
      unScroll();
      mq.removeEventListener("change", onMq);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onClick);
      el.removeEventListener("pointerleave", onLeave);
      geo.dispose();
      textures.forEach((t) => t.dispose());
      faces.forEach((m) => m.dispose());
      Object.values(edge).forEach((m) => m.dispose());
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [slabs, progress]);

  return <div ref={host} className="register" />;
}
