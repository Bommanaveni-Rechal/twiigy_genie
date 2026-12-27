"use client";

import { useEffect, useRef, useState } from "react";

type Speck = { id: number; x: number; y: number; dx: number };

export function SparkleWriteIn({
  phrases,
  className = "",
}: {
  phrases: string[];
  className?: string;
}) {
  const lines = phrases.map((line) => line.trim()).filter(Boolean);
  const cursorRef = useRef<HTMLSpanElement>(null);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const speckId = useRef(0);
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const [phase, setPhase] = useState<"typing" | "hold" | "clear">("typing");
  const [specks, setSpecks] = useState<Speck[]>([]);
  const [reduceMotion, setReduceMotion] = useState(false);
  const phrase = lines[index % Math.max(lines.length, 1)] || "";
  const visible = phrase.slice(0, count);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setIndex(0);
    setCount(0);
    setPhase("typing");
    setSpecks([]);
  }, [lines.join("|")]);

  useEffect(() => {
    if (!phrase) return;
    if (reduceMotion) {
      setCount(phrase.length);
      const timer = window.setTimeout(() => {
        setIndex((current) => (current + 1) % lines.length);
        setCount(0);
      }, 30000);
      return () => window.clearTimeout(timer);
    }
    if (phase === "typing") {
      if (count >= phrase.length) {
        setSpecks([]);
        setPhase("hold");
        return;
      }
      const timer = window.setTimeout(() => setCount((current) => current + 1), 58);
      return () => window.clearTimeout(timer);
    }
    if (phase === "hold") {
      const timer = window.setTimeout(() => setPhase("clear"), 1400);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setTimeout(() => {
      setIndex((current) => (current + 1) % lines.length);
      setCount(0);
      setSpecks([]);
      setPhase("typing");
    }, 380);
    return () => window.clearTimeout(timer);
  }, [count, lines.length, phase, phrase, reduceMotion]);

  useEffect(() => {
    if (phase !== "typing") setSpecks([]);
  }, [phase]);

  useEffect(() => {
    if (reduceMotion || phase !== "typing" || count === 0) return;
    const cursor = cursorRef.current;
    const wrap = wrapRef.current;
    if (!cursor || !wrap) return;
    const cursorBox = cursor.getBoundingClientRect();
    const wrapBox = wrap.getBoundingClientRect();
    const next: Speck[] = Array.from({ length: 2 + (count % 2) }, () => {
      speckId.current += 1;
      return {
        id: speckId.current,
        x: cursorBox.left - wrapBox.left + (Math.random() * 8 - 6),
        y: cursorBox.top - wrapBox.top + (Math.random() * 6 - 2),
        dx: Math.random() * 10 - 5,
      };
    }).slice(0, 3);
    setSpecks(next);
    const timer = window.setTimeout(() => {
      setSpecks((current) => current.filter((speck) => !next.some((row) => row.id === speck.id)));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [count, phase, reduceMotion]);

  if (!phrase) return null;

  return (
    <span ref={wrapRef} className={`sparkle-write ${className}`} aria-label={phrase}>
      <span className={`sparkle-write-text ${phase === "clear" ? "is-clearing" : ""}`}>
        {reduceMotion ? phrase : visible}
        {!reduceMotion && phase === "typing" && (
          <span ref={cursorRef} className="sparkle-cursor" aria-hidden="true">✦</span>
        )}
      </span>
      {specks.map((speck) => (
        <span
          key={speck.id}
          className="sparkle-speck"
          style={{ left: speck.x, top: speck.y, ["--dx" as string]: `${speck.dx}px` }}
          aria-hidden="true"
        >
          ✦
        </span>
      ))}
    </span>
  );
}
