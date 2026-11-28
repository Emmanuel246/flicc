"use client";

/**
 * 3D card carousel for /card.
 *
 * Cards sit on a horizontal cylinder: the selected card faces the viewer,
 * neighbours roll away (smoothstep), showing their back faces, and the
 * outer ones peek at the stage edge before leaving it. Each card has real
 * volume (stacked layers), a front and a back face, and tilts toward the
 * cursor with inertia. One requestAnimationFrame loop drives everything.
 *
 * Faces only show real card data from the API (serial, owner, limit,
 * status). No numbers, names or CVVs are invented.
 */
import { useEffect, useRef, useState } from "react";
import type { CardDetail } from "@/lib/schemas";
import { formatAmount, formatSerial, shortId } from "@/lib/format";
import { cx } from "./ui";

const PALETTES = [
  ["#f2b705", "#a8a422", "#3d7a3e"], // brand gold to green
  ["#8f7cf6", "#5146c9", "#211c5e"], // indigo
  ["#ff9ab8", "#d9467c", "#6d1d44"], // pink
  ["#7fe0d4", "#2c9a9b", "#173f52"], // teal
  ["#ffc27a", "#e0702f", "#7a2a1c"], // amber
  ["#b8d985", "#5f8b3e", "#1f3d1f"], // lime
];
const THICKNESS = [-1.47, -0.73, 0, 0.73, 1.47];
const PERSPECTIVE = 1350;

function smooth(t: number) {
  return t * t * (3 - 2 * t);
}

export function CardCarousel({
  cards,
  selected,
  onSelect,
}: {
  cards: CardDetail[];
  selected: string;
  onSelect: (serial: string) => void;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const progress = useRef(0);
  const mouse = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const [m, setM] = useState({ w: 300, h: 188, stageH: 420 });
  const count = cards.length;
  const target = Math.max(0, cards.findIndex((c) => c.serial === selected));
  const targetRef = useRef(target);
  targetRef.current = target;

  // Size cards from the stage, not the window.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const sw = el.clientWidth;
      const sh = el.clientHeight;
      const w = Math.round(Math.min(336, Math.max(200, Math.min(sw * 0.72, sh * 0.78))));
      setM({ w, h: Math.round(w / 1.5925), stageH: sh });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Cursor tilt, relative to the stage.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const move = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      mouse.current.tx = Math.max(-1, Math.min(1, (e.clientX - r.left - r.width / 2) / (r.width / 2)));
      mouse.current.ty = Math.max(-1, Math.min(1, (e.clientY - r.top - r.height / 2) / (r.height / 2)));
    };
    const leave = () => {
      mouse.current.tx = 0;
      mouse.current.ty = 0;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);

  // Render loop.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const tick = () => {
      const n = cardRefs.current.length;
      if (n > 0) {
        // Ease progress toward the selected card along the shortest way round.
        let diff = targetRef.current - progress.current;
        while (diff > n / 2) diff -= n;
        while (diff < -n / 2) diff += n;
        progress.current = reduce ? targetRef.current : progress.current + diff * 0.075;

        const mo = mouse.current;
        mo.x += (mo.tx - mo.x) * (reduce ? 1 : 0.08);
        mo.y += (mo.ty - mo.y) * (reduce ? 1 : 0.08);

        const { h: cardH, stageH } = m;
        const gap = Math.round(cardH * 0.17);
        const peek = -Math.round(cardH * 0.18);
        for (let i = 0; i < n; i++) {
          const el = cardRefs.current[i];
          if (!el) continue;
          let offset = i - progress.current;
          while (offset > n / 2) offset -= n;
          while (offset < -n / 2) offset += n;
          const abs = Math.abs(offset);
          const sign = Math.sign(offset);
          if (abs > 3 || (n === 1 && i !== 0)) {
            el.style.visibility = "hidden";
            continue;
          }
          el.style.visibility = "visible";

          let y = 0;
          let z = 0;
          let rot = 0;
          if (abs <= 1) {
            const t = smooth(abs);
            y = t * (cardH + gap);
            z = 400 + t * (220 - 400);
            rot = t * 132;
          } else if (abs <= 2) {
            const t = smooth(abs - 1);
            const yEnd = (stageH / 2 - peek) / (PERSPECTIVE / (PERSPECTIVE + 460)) - cardH / 2;
            y = cardH + gap + t * (yEnd - (cardH + gap));
            z = 220 + t * (-60 - 220);
            rot = 132 + t * (175 - 132);
          } else {
            const t = smooth(Math.min(abs - 2, 1));
            const yStart = (stageH / 2 - peek) / (PERSPECTIVE / (PERSPECTIVE + 460)) - cardH / 2;
            const yEnd = (stageH / 2 + 100) / (PERSPECTIVE / (PERSPECTIVE + 650)) + cardH / 2;
            y = yStart + t * (yEnd - yStart);
            z = -60 + t * (-250 + 60);
            rot = 175 + t * 20;
          }
          const center = Math.max(0, 1 - abs);
          const rx = -sign * rot - mo.y * 12 * center;
          const ry = mo.x * 15 * center;
          el.style.zIndex = String(Math.round(z));
          el.style.transform = `translateY(${(-sign * y).toFixed(2)}px) translateZ(${(z - 400).toFixed(2)}px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) rotateZ(-3deg)`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [m]);

  const step = (d: number) => {
    if (count < 2) return;
    onSelect(cards[(target + d + count) % count].serial);
  };

  return (
    <div className="card relative bg-black" style={{ background: "#000" }}>
      <div
        ref={stageRef}
        className="relative h-[360px] touch-pan-y select-none overflow-hidden sm:h-[440px]"
        style={{ perspective: `${PERSPECTIVE}px` }}
        role="group"
        aria-roledescription="carousel"
        aria-label="Your cards"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" || e.key === "ArrowLeft") step(-1);
          if (e.key === "ArrowDown" || e.key === "ArrowRight") step(1);
        }}
      >
        <div
          className="absolute top-1/2 left-1/2"
          style={{ width: m.w, height: m.h, marginLeft: -m.w / 2, marginTop: -m.h / 2, transformStyle: "preserve-3d" }}
        >
          {cards.map((c, i) => (
            <div
              key={c.serial}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              className={cx("absolute inset-0", c.serial !== selected && "cursor-pointer")}
              style={{ transformStyle: "preserve-3d", visibility: "hidden", ["--cw" as string]: `${m.w}px` }}
              onClick={() => c.serial !== selected && onSelect(c.serial)}
              aria-hidden={c.serial !== selected}
            >
              {THICKNESS.map((z, li) =>
                li === THICKNESS.length - 1 ? (
                  <CardFront key={li} card={c} palette={PALETTES[i % PALETTES.length]} z={z} index={i} />
                ) : li === 0 ? (
                  <CardBack key={li} card={c} palette={PALETTES[i % PALETTES.length]} z={z} />
                ) : (
                  <div
                    key={li}
                    className="pointer-events-none absolute inset-0 rounded-[calc(var(--cw)*0.048)]"
                    style={{ background: "#808080", transform: `translateZ(${z}px)` }}
                  />
                ),
              )}
            </div>
          ))}
        </div>

        {count > 1 && (
          <div className="absolute right-3 bottom-3 z-[1000] flex gap-1.5">
            <StageButton label="Previous card" onClick={() => step(-1)} d="M12 15l-5-5 5-5" />
            <StageButton label="Next card" onClick={() => step(1)} d="M8 5l5 5-5 5" />
          </div>
        )}
        {count > 1 && (
          <div className="absolute bottom-4 left-4 z-[1000] flex gap-1.5" aria-hidden>
            {cards.map((c) => (
              <span key={c.serial} className={cx("h-1.5 rounded-full transition-all", c.serial === selected ? "w-5 bg-white" : "w-1.5 bg-white/35")} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function StageButton({ label, onClick, d }: { label: string; onClick: () => void; d: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-full bg-white/10 text-white backdrop-blur transition-colors hover:bg-white/20"
    >
      <svg viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={d} />
      </svg>
    </button>
  );
}

function surface(p: string[]) {
  return {
    backgroundImage: `radial-gradient(60% 80% at 20% 15%, ${p[0]} 0%, transparent 60%), radial-gradient(70% 90% at 85% 90%, ${p[2]} 0%, transparent 65%), linear-gradient(135deg, ${p[0]} 0%, ${p[1]} 50%, ${p[2]} 100%)`,
  };
}

const FACE = "pointer-events-none absolute inset-0 overflow-hidden rounded-[calc(var(--cw)*0.048)] border border-white/15";

function CardFront({ card, palette, z, index }: { card: CardDetail; palette: string[]; z: number; index: number }) {
  return (
    <div
      className={FACE}
      style={{
        transform: `translateZ(${z}px)`,
        backfaceVisibility: "hidden",
        boxShadow: "inset 0 1px 1px rgb(255 255 255 / 0.15)",
        filter: card.locked ? "grayscale(1) brightness(0.8)" : undefined,
      }}
    >
      <div className="fc-surface absolute -inset-[20%]" style={surface(palette)} />
      <div className="fc-sheen absolute inset-0" />
      <div className="absolute inset-0 bg-black/15 text-white" style={{ padding: "calc(var(--cw) * 0.07)" }}>
        <div className="flex items-start justify-between">
          <div className="flex gap-1">
            {card.fundingMode === "generated" && <FaceTag>Demo</FaceTag>}
            {card.locked && <FaceTag>Locked</FaceTag>}
          </div>
          <span className="font-extrabold tracking-[-0.04em]" style={{ fontSize: "calc(var(--cw) * 0.085)" }}>
            Flicc
          </span>
        </div>
        <svg
          className="absolute top-1/2 -translate-y-1/2"
          style={{ left: "calc(var(--cw) * 0.07)", width: "calc(var(--cw) * 0.095)", height: "calc(var(--cw) * 0.095)" }}
          viewBox="0 0 60 60"
          fill="none"
          aria-hidden
        >
          <defs>
            <linearGradient id={`chip-${index}`} x1="30" y1="8" x2="30" y2="52" gradientUnits="userSpaceOnUse">
              <stop stopColor="white" />
              <stop offset="1" stopColor="#999999" />
            </linearGradient>
          </defs>
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M20 8H40V14C40 15.1 40.9 16 42 16H59V24H42C40.9 24 40 24.9 40 26V52H20V8ZM18 8H8C4.5 8 1.6 10.6 1.1 14H18V8ZM1 16V44H18V36H1V34H18V26H1V24H18V16H1ZM1.1 46C1.6 49.4 4.5 52 8 52H18V46H1.1ZM42 14V8H52C55.5 8 58.4 10.6 58.9 14H42ZM59 26H42V34H59V26ZM59 36H42V44H59V36ZM52 52H42V46H58.9C58.4 49.4 55.5 52 52 52Z"
            fill={`url(#chip-${index})`}
          />
        </svg>
        <svg
          className="absolute top-1/2 -translate-y-1/2 opacity-90"
          style={{ left: "calc(var(--cw) * 0.19)", width: "calc(var(--cw) * 0.07)", height: "calc(var(--cw) * 0.07)" }}
          viewBox="0 0 24 24"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M8.5 9a4.5 4.5 0 0 1 0 6M12 6.5a8 8 0 0 1 0 11M15.5 4a11.5 11.5 0 0 1 0 16" />
        </svg>
        <div
          className="absolute flex items-center opacity-90"
          style={{ right: "calc(var(--cw) * 0.07)", bottom: "calc(var(--cw) * 0.07)" }}
          aria-hidden
        >
          <span className="rounded-full border border-white/10 bg-white/20" style={{ width: "calc(var(--cw) * 0.072)", height: "calc(var(--cw) * 0.072)" }} />
          <span
            className="rounded-full border border-white/10 bg-white/35"
            style={{ width: "calc(var(--cw) * 0.072)", height: "calc(var(--cw) * 0.072)", marginLeft: "calc(var(--cw) * -0.036)" }}
          />
        </div>
        <span className="absolute font-mono font-medium tracking-[0.12em] text-white/85" style={{ left: "calc(var(--cw) * 0.07)", bottom: "calc(var(--cw) * 0.07)", fontSize: "calc(var(--cw) * 0.036)" }}>
          {formatSerial(card.serial)}
        </span>
      </div>
    </div>
  );
}

function CardBack({ card, palette, z }: { card: CardDetail; palette: string[]; z: number }) {
  return (
    <div
      className={FACE}
      style={{ transform: `translateZ(${z}px) rotateX(180deg)`, backfaceVisibility: "hidden", boxShadow: "inset 0 1px 1px rgb(255 255 255 / 0.15)" }}
    >
      <div className="fc-surface absolute -inset-[20%]" style={{ ...surface(palette), filter: "blur(16px)" }} />
      <div className="absolute right-0 left-0 bg-black/85" style={{ top: "calc(var(--cw) * 0.06)", height: "calc(var(--cw) * 0.11)" }} />
      <div className="absolute flex flex-col gap-0.5 font-mono text-white" style={{ left: "calc(var(--cw) * 0.06)", bottom: "calc(var(--cw) * 0.06)" }}>
        <span className="font-medium tracking-[0.14em]" style={{ fontSize: "calc(var(--cw) * 0.038)" }}>
          {formatSerial(card.serial)}
        </span>
        <span className="flex items-center gap-2 tracking-wide text-white/70" style={{ fontSize: "calc(var(--cw) * 0.027)" }}>
          <span>{card.fundingMode === "linked" ? `OWNER ${shortId(card.owner, 4, 4)}` : "CUSTODIAL DEMO"}</span>
          <span className="text-white/40">•</span>
          <span>LIMIT {formatAmount(card.dailyLimit)}/DAY</span>
        </span>
      </div>
    </div>
  );
}

function FaceTag({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-full bg-black/30 font-semibold uppercase backdrop-blur-sm" style={{ fontSize: "calc(var(--cw) * 0.03)", padding: "calc(var(--cw) * 0.008) calc(var(--cw) * 0.025)" }}>
      {children}
    </span>
  );
}
