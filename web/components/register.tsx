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
  brier?: number;
  note?: string;
  href?: string;
};

export type Deck = { focus(i: number): void; step(d: number): void };

type Progress = { get(): number; on(e: "change", f: (v: number) => void): () => void };

const CW = 1;
const CH = 1.42;
const R = 6.2;
const STEP = 0.205;
const ink = { bg: "#161a20", line: "rgba(220,228,240,0.16)", t1: "#e8ebef", t2: "#a4adba", t3: "#7a8392", brass: "#c9a45c", miss: "#d98276" };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function face(s: Slab, mono: string, sans: string, scale: number) {
  const c = document.createElement("canvas");
  c.width = Math.round(512 * scale);
  c.height = Math.round(728 * scale);
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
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
  g.font = `600 expanded 72px ${sans}`;
  g.fontStretch = "expanded";
  const head = s.kind === "EMPTY" ? "—" : s.kind === "ABSTAIN" ? "NONE" : s.kind;
  g.fillText(head, 44, 196);
  if (s.p !== undefined) {
    const x = 44 + g.measureText(head).width + 16;
    g.fillStyle = ink.t2;
    g.font = `500 22px ${mono}`;
    g.fillText(`> ${s.k} TICKS`, x, 196);

    g.fillText("P(MOVE > K)", 48, 290);
    g.fillStyle = ink.t1;
    g.font = `500 64px ${mono}`;
    g.fillText(`${(s.p * 100).toFixed(1)}%`, 44, 360);
    g.fillStyle = "rgba(220,228,240,0.1)";
    g.fillRect(48, 388, 416, 10);
    g.fillStyle = s.status === "hit" ? ink.brass : ink.t1;
    g.fillRect(48, 388, 416 * Math.min(1, s.p), 10);
    g.fillStyle = ink.t3;
    g.font = `500 22px ${mono}`;
    g.fillText(`H ${Math.round((s.horizon ?? 0) / 60)} MIN`, 48, 446);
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
  if (scale < 1) {
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
  }
  return t;
}

export function Register({
  slabs,
  progress,
  deck,
  onReady,
  onFocus,
}: {
  slabs: Slab[];
  progress: Progress;
  deck?: { current: Deck | null };
  onReady?: () => void;
  onFocus?: (i: number) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const ready = useRef(onReady);
  const focused = useRef(onFocus);
  ready.current = onReady;
  focused.current = onFocus;

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      ready.current?.();
      return;
    }

    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let still = mq.matches;
    let dirty = true;
    let raf = 0;
    let visible = true;
    const kick = () => {
      dirty = true;
      raf ||= requestAnimationFrame(tick);
    };
    const onMq = (e: MediaQueryListEvent) => {
      still = e.matches;
      kick();
    };
    mq.addEventListener("change", onMq);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.domElement.setAttribute("aria-hidden", "true");
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog("#0d1014", 6, 11.5);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envRT = pmrem.fromScene(room, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.5;
    const key = new THREE.DirectionalLight("#fff1d6", 2.2);
    key.position.set(2, 4, 3);
    const rim = new THREE.DirectionalLight("#c9a45c", 0.8);
    rim.position.set(-4, 1.5, -9);
    scene.add(key, rim, new THREE.AmbientLight("#ffffff", 0.25));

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
    const frameGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(CW + 0.03, CH + 0.03));
    const frameMat = new THREE.LineBasicMaterial({ color: "#c9a45c", transparent: true, opacity: 0 });
    const frame = new THREE.LineSegments(frameGeo, frameMat);
    frame.position.z = 0.014;

    const last = slabs.length - 1;
    const textures: THREE.Texture[] = [];
    const cards = slabs.map((s, i) => {
      const front = new THREE.MeshStandardMaterial({ color: "#ffffff", map: null, roughness: 0.62, metalness: 0.05 });
      const side = s.status === "hit" ? edge.hit : s.status === "miss" ? edge.miss : edge.other;
      const mesh = new THREE.Mesh(geo, [side, side, side, side, front, edge.other]);
      mesh.userData.i = i;
      scene.add(mesh);
      return { mesh, front, i, lift: 0, drawn: false };
    });
    let disposed = false;
    let idle = 0;

    const draw = (n: number) => {
      let done = 0;
      for (let i = last; i >= 0 && done < n; i--) {
        const c = cards[i];
        if (c.drawn) continue;
        const tex = face(slabs[i], mono, sans, last - i < 3 ? 1 : 0.75);
        textures.push(tex);
        c.front.map = tex;
        c.front.needsUpdate = true;
        c.drawn = true;
        done++;
      }
      kick();
      return done;
    };
    const later = (f: () => void) =>
      "requestIdleCallback" in window ? window.requestIdleCallback(f) : (setTimeout(f, 32) as unknown as number);
    const rest = () => {
      if (disposed) return;
      if (draw(4)) idle = later(rest);
    };

    Promise.all([document.fonts.load(`600 expanded 72px ${sans}`), document.fonts.load(`500 22px ${mono}`)])
      .catch(() => null)
      .then(() => {
        if (disposed) return;
        draw(8);
        ready.current?.();
        idle = later(rest);
      });

    let offset = 0;
    let target = 0;
    let hover = -1;
    let shown = -2;
    let shift = 1;
    let wide = true;
    const fan = { v: still ? 1 : 0 };

    const fanIn = still
      ? null
      : animate(fan, {
          v: 1,
          duration: 1400,
          delay: 300,
          ease: "outExpo",
          onUpdate: kick,
        });

    const frontIndex = () => clamp(Math.round(last - offset), 0, last);

    const layout = () => {
      const f = frontIndex();
      for (const c of cards) {
        const u = c.i - last + offset;
        const rel = u * STEP * fan.v;
        const r = R - c.lift;
        c.mesh.position.set(Math.sin(rel) * r, -0.1 + c.lift * 0.12, -Math.cos(rel) * r + 0.4);
        c.mesh.rotation.set(0, -rel, rel * -0.08);
        const fade = wide ? 1 - shift * (1 - clamp((u + 1.1) / 0.8, 0, 1)) : 1;
        const dim = Math.max(0.35, 1 - 0.18 * Math.abs(u)) * fade;
        c.front.color.setScalar(c.i === hover ? 1 : dim);
        c.mesh.visible = c.drawn && Math.abs(rel) < 1.4 && fade > 0.04;
      }
      if (cards[f] && frame.parent !== cards[f].mesh) cards[f].mesh.add(frame);
      return f;
    };

    const resize = () => {
      const { width, height } = el.getBoundingClientRect();
      renderer.setSize(width, height, false);
      wide = width > 860;
      camera.fov = wide ? 34 : 26;
      camera.aspect = width / Math.max(1, height);
      camera.setViewOffset(width, height, wide ? -width * 0.18 * shift : 0, 0, width, height);
      camera.updateProjectionMatrix();
      kick();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const unScroll = progress.on("change", (v) => {
      const s = still ? 1 : 1 - clamp(v / 0.25, 0, 1);
      if (s !== shift) {
        shift = s;
        resize();
      }
      if (!still) target = v * Math.min(last, 14);
      kick();
    });

    const api: Deck = {
      focus(i) {
        hover = i;
        target = clamp(last - i, 0, last);
        kick();
      },
      step(d) {
        target = clamp(Math.round(target) + d, 0, last);
        kick();
      },
    };
    if (deck) deck.current = api;

    const ray = new THREE.Raycaster();
    const ptr = new THREE.Vector2();
    const pick = (e: PointerEvent | MouseEvent) => {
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
        kick();
      }
    };
    const down = { x: 0, y: 0 };
    const onDown = (e: PointerEvent) => {
      down.x = e.clientX;
      down.y = e.clientY;
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const i = pick(e);
      if (i >= 0 && slabs[i].href) window.open(slabs[i].href, "_blank", "noopener");
    };
    const onLeave = () => {
      hover = -1;
      el.style.cursor = "";
      kick();
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("click", onClick);
    el.addEventListener("pointerleave", onLeave);

    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) kick();
    });
    io.observe(el);

    function tick() {
      raf = 0;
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
      const glow = moving ? 0 : 1;
      if (Math.abs(glow - frameMat.opacity) > 0.01) {
        frameMat.opacity += still ? glow - frameMat.opacity : (glow - frameMat.opacity) * 0.15;
        moving = true;
      }
      if (!dirty && !moving) return;
      dirty = false;
      const f = layout();
      const now = hover >= 0 ? hover : f;
      if (now !== shown) {
        shown = now;
        focused.current?.(now);
      }
      renderer.render(scene, camera);
      if (moving) raf = requestAnimationFrame(tick);
    }
    kick();

    return () => {
      disposed = true;
      if (deck?.current === api) deck.current = null;
      cancelAnimationFrame(raf);
      if ("cancelIdleCallback" in window) window.cancelIdleCallback(idle);
      clearTimeout(idle);
      fanIn?.pause();
      ro.disconnect();
      io.disconnect();
      unScroll();
      mq.removeEventListener("change", onMq);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("click", onClick);
      el.removeEventListener("pointerleave", onLeave);
      geo.dispose();
      frameGeo.dispose();
      frameMat.dispose();
      textures.forEach((t) => t.dispose());
      cards.forEach((c) => c.front.dispose());
      Object.values(edge).forEach((m) => m.dispose());
      envRT.dispose();
      room.dispose();
      pmrem.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [slabs, progress, deck]);

  return <div ref={host} className="register" />;
}
