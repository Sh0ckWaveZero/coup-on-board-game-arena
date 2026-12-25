import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ROLES, type Lang, type RoleId } from "../../../shared/engine";
import { RoleCard } from "../../components/RoleCard";
import { m } from "../../../paraglide/messages";

export function RoleCarousel({
  roles,
  lang,
  reduceMotion,
  onInspect,
}: {
  roles: readonly RoleId[];
  lang: Lang;
  reduceMotion: boolean;
  onInspect: (role: RoleId) => void;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isOverflowing, setIsOverflowing] = useState(false);

  // Mouse drag-to-scroll state (touch uses native inertia + scroll-snap)
  const mouseDragRef = useRef<{ active: boolean; startX: number; startScroll: number; moved: boolean }>({
    active: false,
    startX: 0,
    startScroll: 0,
    moved: false,
  });
  const suppressClickRef = useRef(false);
  // A clicked smooth scroll passes *through* the neighbouring slides on its way to the chosen one. Until it arrives,
  // the scroll position must not pull the active slide back to whichever it is passing, or the indicator stutters.
  const glideRef = useRef<{ idx: number; left: number; dist: number } | null>(null);

  const syncMetrics = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const overflowing = getComputedStyle(track).overflowX === "auto" && track.scrollWidth > track.clientWidth + 6;
    setIsOverflowing(overflowing);
    if (!overflowing) {
      setActiveIndex(0);
      return;
    }
    const slides = Array.from(track.querySelectorAll<HTMLElement>(".role-carousel__slide"));
    if (!slides.length) return;
    const centerX = track.scrollLeft + track.clientWidth / 2;
    let bestIdx = 0;
    let bestDist = Infinity;
    slides.forEach((slide, idx) => {
      const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
      const dist = Math.abs(slideCenter - centerX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    const glide = glideRef.current;
    if (glide) {
      const dist = Math.abs(track.scrollLeft - glide.left);
      // Arrived, or moving away from the target (the user grabbed the scroll): the scroll position is in charge again.
      if (dist < 2 || dist > glide.dist + 0.5) glideRef.current = null;
      else {
        glide.dist = dist;
        bestIdx = glide.idx;
      }
    }
    setActiveIndex(bestIdx);
  }, []);

  useEffect(() => {
    syncMetrics();
    const track = trackRef.current;
    if (!track) return;
    const ro = new ResizeObserver(syncMetrics);
    ro.observe(track);
    return () => ro.disconnect();
  }, [roles, syncMetrics]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        syncMetrics();
      });
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      track.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [syncMetrics]);

  const scrollToSlide = (idx: number) => {
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(roles.length - 1, idx));
    const slides = track.querySelectorAll<HTMLElement>(".role-carousel__slide");
    const target = slides[clamped];
    if (!target) return;
    const left = target.offsetLeft - (track.clientWidth - target.offsetWidth) / 2;
    const rest = Math.max(0, Math.min(left, track.scrollWidth - track.clientWidth));
    glideRef.current = { idx: clamped, left: rest, dist: Math.abs(track.scrollLeft - rest) };
    track.scrollTo({ left: Math.max(0, left), behavior: reduceMotion ? "auto" : "smooth" });
    setActiveIndex(clamped);
  };

  return (
    <div className={`role-carousel${isOverflowing ? " is-scrollable" : ""}`}>
      {isOverflowing && (
        <button
          type="button"
          className="role-carousel__nav role-carousel__nav--prev"
          aria-label={m["carousel.previous_card"]()}
          disabled={activeIndex <= 0}
          onClick={() => scrollToSlide(activeIndex - 1)}
        >
          <ChevronLeft size={18} />
        </button>
      )}

      <div
        ref={trackRef}
        className="role-gallery"
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse" || e.button !== 0 || !isOverflowing) return;
          const track = trackRef.current;
          if (!track) return;
          mouseDragRef.current = { active: true, startX: e.clientX, startScroll: track.scrollLeft, moved: false };
          suppressClickRef.current = false;
          track.classList.add("is-dragging");
          try { track.setPointerCapture(e.pointerId); } catch {}
        }}
        onPointerMove={(e) => {
          const drag = mouseDragRef.current;
          const track = trackRef.current;
          if (!drag.active || !track) return;
          const dx = e.clientX - drag.startX;
          if (Math.abs(dx) > 6) {
            drag.moved = true;
            suppressClickRef.current = true;
          }
          track.scrollLeft = drag.startScroll - dx;
        }}
        onPointerUp={(e) => {
          const drag = mouseDragRef.current;
          const track = trackRef.current;
          if (!drag.active || !track) return;
          drag.active = false;
          track.classList.remove("is-dragging");
          try { track.releasePointerCapture(e.pointerId); } catch {}
          if (drag.moved) {
            window.setTimeout(() => { suppressClickRef.current = false; }, 60);
          }
        }}
        onPointerCancel={() => {
          mouseDragRef.current.active = false;
          trackRef.current?.classList.remove("is-dragging");
          suppressClickRef.current = false;
        }}
      >
        {roles.map((role, idx) => (
          <div
            key={role}
            className={`role-carousel__slide${idx === activeIndex ? " is-active-slide" : ""}`}
          >
            <RoleCard
              role={role}
              lang={lang}
              compact
              reduceMotion={reduceMotion}
              onInspect={(picked) => {
                if (suppressClickRef.current) return;
                onInspect(picked);
              }}
            />
          </div>
        ))}
      </div>

      {isOverflowing && (
        <button
          type="button"
          className="role-carousel__nav role-carousel__nav--next"
          aria-label={m["carousel.next_card"]()}
          disabled={activeIndex >= roles.length - 1}
          onClick={() => scrollToSlide(activeIndex + 1)}
        >
          <ChevronRight size={18} />
        </button>
      )}

      {isOverflowing && (
        <div className="role-carousel__dots" role="group" aria-label={m["carousel.slides"]()}>
          {roles.map((role, idx) => (
            <button
              key={role}
              type="button"
              aria-pressed={idx === activeIndex}
              aria-label={ROLES[role].name}
              className={`role-carousel__dot${idx === activeIndex ? " is-active" : ""}`}
              onClick={() => scrollToSlide(idx)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
