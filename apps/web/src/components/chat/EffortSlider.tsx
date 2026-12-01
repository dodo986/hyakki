import { useGT } from "gt-react";
import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";

import { DEFAULT_VARIANT_CHOICE_ID } from "@hyakki/shared/model";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { cn } from "~/lib/utils";

type EffortChoice = {
  readonly id: string;
  readonly label: string;
  readonly description?: string | undefined;
  readonly isDefault?: boolean | undefined;
};

/** A choice that sends no explicit level; it is a reset, not one of the model's presets. */
export function isDefaultEffortChoice(choice: { readonly id: string }) {
  return choice.id === DEFAULT_VARIANT_CHOICE_ID || choice.id === "default";
}

export function EffortSlider(props: {
  label: string;
  choices: ReadonlyArray<EffortChoice>;
  index: number;
  locked: boolean;
  /** The card header names the level, so the slider omits its own value row there. */
  showValue?: boolean;
  /** The compact card prints the level inside the track instead of above it. */
  levelInside?: boolean;
  /** Sits after the track, such as the reset button. */
  trailing?: ReactNode;
  onChange: (id: string) => void;
}) {
  const gt = useGT();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const lastIndex = Math.max(0, props.choices.length - 1);
  const committedIndex = Math.min(lastIndex, Math.max(0, props.index));
  const targetFor = (index: number) => (lastIndex > 0 ? index / lastIndex : 0);

  const [position, setPosition] = useState(targetFor(committedIndex));
  const motionRef = useRef<Motion>({
    x: targetFor(committedIndex),
    v: 0,
    target: targetFor(committedIndex),
    frame: null,
    last: 0,
  });
  const draggingRef = useRef(false);
  const dragPointerRef = useRef<number | null>(null);
  const targetIndexRef = useRef(committedIndex);
  const trackRef = useRef<HTMLDivElement>(null);

  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- follows a level changed outside the slider
  useEffect(() => {
    const motion = motionRef.current;
    const target = lastIndex > 0 ? committedIndex / lastIndex : 0;
    targetIndexRef.current = committedIndex;
    if (draggingRef.current) return;
    if (reducedMotion) jumpMotion(motion, target, setPosition);
    else animateMotion(motion, target, setPosition);
  }, [committedIndex, lastIndex, reducedMotion]);

  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- stops the frame loop on unmount
  useEffect(() => {
    const motion = motionRef.current;
    return () => stopMotion(motion);
  }, []);

  const move = (pct: number) => {
    if (reducedMotion) jumpMotion(motionRef.current, pct, setPosition);
    else animateMotion(motionRef.current, pct, setPosition);
  };

  const settle = (index: number) => {
    targetIndexRef.current = index;
    move(targetFor(index));
    const choice = props.choices[index];
    if (choice && choice.id !== props.choices[committedIndex]?.id) props.onChange(choice.id);
  };

  const pctFromClientX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= KNOB_SIZE) return 0;
    return clamp01((clientX - rect.left - KNOB_RADIUS) / (rect.width - KNOB_SIZE));
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (props.locked || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    draggingRef.current = true;
    dragPointerRef.current = event.pointerId;
    move(pctFromClientX(event.clientX));
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || dragPointerRef.current !== event.pointerId) return;
    move(pctFromClientX(event.clientX));
  };

  const finishDrag = (event: PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    if (!draggingRef.current || dragPointerRef.current !== event.pointerId) return;
    draggingRef.current = false;
    dragPointerRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const pct = cancelled ? motionRef.current.x : pctFromClientX(event.clientX);
    settle(Math.min(lastIndex, Math.max(0, Math.round(pct * lastIndex))));
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (props.locked) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return;
    const key = event.key;
    const from = targetIndexRef.current;
    let next: number | null = null;
    if (key === "ArrowLeft" || key === "ArrowDown") next = Math.max(0, from - 1);
    else if (key === "ArrowRight" || key === "ArrowUp") next = Math.min(lastIndex, from + 1);
    else if (key === "Home") next = 0;
    else if (key === "End") next = lastIndex;
    else if (key.length === 1 && key.trim() !== "") {
      const lower = key.toLowerCase();
      const match = props.choices.findIndex((choice) =>
        choice.label.toLowerCase().startsWith(lower),
      );
      if (match >= 0) next = match;
    }
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    settle(next);
  };

  // oxlint-disable-next-line hyakki/no-unreasoned-state-sync -- keeps star speed in step with the knob
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const rate = reducedMotion ? 1 : speedFor(position);
    for (const element of track.querySelectorAll<HTMLElement>("[data-effort-star]")) {
      for (const animation of element.getAnimations()) animation.playbackRate = rate;
    }
  }, [position, reducedMotion]);

  const shownIndex = Math.min(lastIndex, Math.max(0, Math.round(position * lastIndex)));
  const shown = props.choices[shownIndex] ?? props.choices[committedIndex]!;
  const unset = isDefaultEffortChoice(shown);
  const energy = energyFor(position);
  const starAnchor = lastIndex > 0 ? targetFor(1) : 0;
  const starSpan = 1 - starAnchor;
  const starProgress =
    starSpan > 1e-6 ? clamp01((position - starAnchor) / starSpan) : clamp01(position);
  const starLayerOpacity = 0.6 + 0.4 * energy;
  const starGlow = 0.45 + 0.55 * starProgress;
  const ringAlpha = 0.16 + 0.34 * energy;

  return (
    <div
      data-effort-slider
      className="mx-0.5 flex flex-col gap-2 rounded-xl px-1.5 py-2.5"
      style={{
        boxShadow:
          energy > 0 ? `inset 0 0 0 1px rgba(168,85,247,${ringAlpha.toFixed(2)})` : undefined,
      }}
    >
      {props.showValue === false || props.levelInside ? null : (
        <div className="flex min-w-0 items-center justify-end gap-1.5">
          {shown.isDefault ? (
            <span className="text-3xs text-muted-foreground/70">
              {gt("Default", { $context: "marks the default option" })}
            </span>
          ) : null}
          <span
            className={cn(
              "min-w-0 truncate text-sm font-medium",
              unset && "text-muted-foreground/80",
            )}
            style={unset ? undefined : { color: effortValueColor(position) }}
          >
            {shown.label}
          </span>
        </div>
      )}
      <div className="flex items-center gap-1.5">
        <div
          ref={trackRef}
          role="slider"
          aria-label={props.label}
          aria-valuemin={0}
          aria-valuemax={lastIndex}
          aria-valuenow={shownIndex}
          aria-valuetext={shown.label}
          aria-disabled={props.locked || undefined}
          tabIndex={props.locked ? -1 : 0}
          data-effort-row
          data-effort-level={props.choices[committedIndex]?.label ?? shown.label}
          data-disabled={props.locked || undefined}
          className={cn(
            "relative h-7 min-w-0 flex-1 touch-none select-none rounded-full bg-foreground/10 outline-none",
            "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
            props.locked ? "cursor-not-allowed opacity-60" : "cursor-pointer",
          )}
          style={{
            boxShadow:
              energy > 0 ? `0 0 ${Math.round(energy * 16)}px rgba(168,85,247,.5)` : undefined,
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => finishDrag(event, false)}
          onPointerCancel={(event) => finishDrag(event, true)}
          onKeyDown={onKeyDown}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden rounded-l-full"
            style={{
              width: knobOffsetOf(position),
              background: `linear-gradient(90deg, ${rgbOf(COLOR_BLUE)}, ${fillColorFor(position)})`,
            }}
          >
            <span
              className="absolute inset-0 rounded-l-full"
              style={{
                background:
                  "linear-gradient(90deg,#3b1178 0%,#6d28d9 30%,#9333ea 62%,#c084fc 100%)",
                opacity: energy,
                transition: reducedMotion ? undefined : "opacity .2s ease",
              }}
            >
              {energy > 0 && !reducedMotion ? (
                <span
                  className="absolute inset-0"
                  style={{
                    background:
                      "linear-gradient(100deg,transparent 18%,rgba(255,255,255,.30) 50%,transparent 82%)",
                    animation: "effort-energy-sweep 2.4s linear infinite",
                  }}
                />
              ) : null}
            </span>
            {starProgress > 0 ? (
              <span
                className="absolute inset-0 rounded-l-full"
                style={{
                  opacity: starLayerOpacity,
                  transition: reducedMotion ? undefined : "opacity .2s ease",
                }}
              >
                {STARS.map((star) => {
                  const reveal = clamp01((starProgress - star.threshold) / 0.22);
                  const brightness = star.brightness * starGlow;
                  return (
                    <span
                      key={star.index}
                      data-effort-star
                      className="pointer-events-none absolute inset-x-0 h-[3px]"
                      style={{
                        top: `${star.y}%`,
                        animationName: "effort-star-sweep",
                        animationTimingFunction: "linear",
                        animationIterationCount: "infinite",
                        animationDuration: `${star.duration}s`,
                        animationDelay: `${star.delay}s`,
                        animationPlayState: energy > 0 && !reducedMotion ? "running" : "paused",
                      }}
                    >
                      <span
                        className="absolute top-0 left-full size-[3px] rounded-full bg-white"
                        style={{
                          opacity: brightness * reveal,
                          transform: `translateX(-50%) scale(${brightness.toFixed(3)})`,
                          boxShadow: "0 0 4px rgba(255,255,255,.85)",
                        }}
                      />
                    </span>
                  );
                })}
              </span>
            ) : null}
          </span>
          {props.levelInside ? (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center px-2"
            >
              <span
                className={cn(
                  "max-w-[46%] truncate rounded-full bg-black/30 px-2 py-0.5 font-medium text-3xs text-white leading-none",
                  position < 0.5 ? "ms-auto" : "me-auto",
                )}
              >
                {shown.label}
              </span>
            </div>
          ) : null}
          {props.choices.map((choice, index) => (
            <span
              key={choice.id}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 size-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full"
              style={{
                left: knobOffsetOf(targetFor(index)),
                backgroundColor:
                  index <= shownIndex
                    ? "rgba(255,255,255,.5)"
                    : "color-mix(in srgb, currentColor 26%, transparent)",
              }}
            />
          ))}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 size-7 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white"
            style={{
              left: knobOffsetOf(position),
              boxShadow: "0 1px 5px rgba(0,0,0,.34), 0 0 0 .5px rgba(0,0,0,.06)",
            }}
          />
        </div>
        {props.trailing}
      </div>
      {shown.description ? (
        <p className="text-pretty text-3xs text-muted-foreground/80 leading-snug">
          {shown.description}
        </p>
      ) : null}
    </div>
  );
}

function fillColorFor(pct: number) {
  const t = clamp01(pct);
  if (t <= ENERGY_START) return rgbOf(COLOR_BLUE);
  if (t <= ENERGY_END) {
    return rgbOf(
      mixColor(COLOR_BLUE, COLOR_VIOLET, (t - ENERGY_START) / (ENERGY_END - ENERGY_START)),
    );
  }
  return rgbOf(mixColor(COLOR_VIOLET, COLOR_DEEP, (t - ENERGY_END) / (1 - ENERGY_END)));
}

function effortValueColor(pct: number) {
  return rgbOf(mixColor(COLOR_BLUE, COLOR_TEXT_VIOLET, energyFor(pct)));
}

function energyFor(pct: number) {
  return clamp01((clamp01(pct) - ENERGY_START) / (1 - ENERGY_START));
}

function speedFor(pct: number) {
  return Math.min(2, Math.max(0.55, 3 * clamp01(pct) - 1));
}

function knobOffsetOf(pct: number) {
  const t = Math.round(clamp01(pct) * 10000) / 10000;
  return `calc(${KNOB_RADIUS}px + ${t} * (100% - ${KNOB_SIZE}px))`;
}

function clamp01(value: number) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function mixColor(
  from: readonly [number, number, number],
  to: readonly [number, number, number],
  t: number,
) {
  const k = clamp01(t);
  return [
    Math.round(from[0] + (to[0] - from[0]) * k),
    Math.round(from[1] + (to[1] - from[1]) * k),
    Math.round(from[2] + (to[2] - from[2]) * k),
  ] as const;
}

function rgbOf(color: readonly [number, number, number]) {
  return `rgb(${color[0]},${color[1]},${color[2]})`;
}

const MOTION = { K: 20, A: 120, k: 40, amax: 240, vmax: 6, epsX: 0.0015, epsV: 0.02 };
const MAX_FRAME_DT = 0.05;

type Motion = {
  x: number;
  v: number;
  target: number;
  frame: number | null;
  last: number;
};

function stopMotion(motion: Motion) {
  if (motion.frame !== null) cancelAnimationFrame(motion.frame);
  motion.frame = null;
  motion.last = 0;
}

function startMotion(motion: Motion, setPosition: (value: number) => void) {
  if (motion.frame !== null) return;
  motion.last = 0;
  const frame = (now: number) => {
    motion.frame = null;
    const elapsed = motion.last === 0 ? 1 / 60 : (now - motion.last) / 1000;
    motion.last = now;
    stepMotion(motion, Math.min(MAX_FRAME_DT, Math.max(0, elapsed)));
    setPosition(motion.x);
    if (Math.abs(motion.target - motion.x) > MOTION.epsX || Math.abs(motion.v) > MOTION.epsV) {
      motion.frame = requestAnimationFrame(frame);
      return;
    }
    motion.x = motion.target;
    motion.v = 0;
    motion.last = 0;
    setPosition(motion.x);
  };
  motion.frame = requestAnimationFrame(frame);
}

function animateMotion(motion: Motion, pct: number, setPosition: (value: number) => void) {
  motion.target = clamp01(pct);
  startMotion(motion, setPosition);
}

function jumpMotion(motion: Motion, pct: number, setPosition: (value: number) => void) {
  stopMotion(motion);
  motion.target = clamp01(pct);
  motion.x = motion.target;
  motion.v = 0;
  setPosition(motion.x);
}

function stepMotion(motion: Motion, dt: number) {
  const error = motion.target - motion.x;
  const speed = Math.min(
    MOTION.K * Math.abs(error),
    Math.sqrt(2 * MOTION.A * Math.abs(error)),
    MOTION.vmax,
  );
  const desired = error > 0 ? speed : error < 0 ? -speed : 0;
  const acceleration = Math.max(
    -MOTION.amax,
    Math.min(MOTION.amax, MOTION.k * (desired - motion.v)),
  );
  motion.v = Math.max(-MOTION.vmax, Math.min(MOTION.vmax, motion.v + acceleration * dt));
  if (error !== 0 && Math.abs(motion.v * dt) >= Math.abs(error)) {
    motion.x = motion.target;
    motion.v = 0;
    return;
  }
  const raw = motion.x + motion.v * dt;
  if (raw <= 0) {
    motion.x = 0;
    if (motion.v < 0) motion.v = 0;
  } else if (raw >= 1) {
    motion.x = 1;
    if (motion.v > 0) motion.v = 0;
  } else {
    motion.x = raw;
  }
  if (Math.abs(motion.target - motion.x) <= MOTION.epsX && Math.abs(motion.v) <= MOTION.epsV) {
    motion.x = motion.target;
    motion.v = 0;
  }
}

const KNOB_SIZE = 28;
const KNOB_RADIUS = KNOB_SIZE / 2;
const ENERGY_START = 1 / 3;
const ENERGY_END = 2 / 3;
const COLOR_BLUE = [77, 147, 248] as const;
const COLOR_VIOLET = [147, 51, 234] as const;
const COLOR_DEEP = [76, 29, 149] as const;
const COLOR_TEXT_VIOLET = [139, 92, 246] as const;

const STAR_COUNT = 22;
const STARFIELD_MIN = 0.5;
const STARFIELD_DURATION = 2;
const STARFIELD_SPREAD = 0.08;

function starHash01(index: number, salt: number) {
  const value = ((index + 1) * salt * 2654435761) % 4294967296;
  return ((value >>> 8) % 1000) / 1000;
}

const STARS = Array.from({ length: STAR_COUNT }, (_, index) => {
  const phase = ((index + 1) * 0.6180339887498949) % 1;
  const duration =
    STARFIELD_DURATION * (1 - STARFIELD_SPREAD + 2 * STARFIELD_SPREAD * starHash01(index, 29));
  return {
    index,
    phase,
    threshold: index / STAR_COUNT,
    brightness: STARFIELD_MIN + (1 - STARFIELD_MIN) * starHash01(index, 61),
    duration: Number(duration.toFixed(3)),
    delay: Number((-phase * duration).toFixed(3)),
  };
})
  .sort((a, b) => a.phase - b.phase)
  .map((star, rank) => ({
    index: star.index,
    threshold: star.threshold,
    brightness: star.brightness,
    duration: star.duration,
    delay: star.delay,
    y: 8 + (((rank * 9) % STAR_COUNT) / (STAR_COUNT - 1)) * 84,
  }));
