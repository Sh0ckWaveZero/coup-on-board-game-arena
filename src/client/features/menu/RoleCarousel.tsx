import { ChevronLeft, ChevronRight } from "lucide-react";
import { ROLES, type Lang, type RoleId } from "../../../shared/engine";
import { RoleCard } from "../../components/RoleCard";
import { m } from "../../../paraglide/messages";
import { useRoleCarousel } from "./useRoleCarousel";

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
  const { trackRef, activeIndex, settledIndex, isOverflowing, scrollToSlide, dragHandlers, inspectUnlessDragged } = useRoleCarousel(roles, reduceMotion, onInspect);

  const position = (index: number) => m["carousel.position"]({ name: ROLES[roles[index]].name, index: index + 1, total: roles.length });

  return (
    <div
      className={`role-carousel${isOverflowing ? " is-scrollable" : ""}`}
      role="group"
      aria-roledescription={isOverflowing ? m["carousel.carousel"]() : undefined}
      aria-label={m["app.character_cards"]()}
    >
      <span className="visually-hidden" role="status">{isOverflowing && settledIndex !== null && settledIndex < roles.length ? position(settledIndex) : ""}</span>
      {isOverflowing && (
        <button
          type="button"
          className="role-carousel__nav role-carousel__nav--prev"
          aria-label={m["carousel.previous_card"]()}
          aria-disabled={activeIndex <= 0}
          onClick={() => scrollToSlide(activeIndex - 1)}
        >
          <ChevronLeft size={18} />
        </button>
      )}

      <div
        ref={trackRef}
        className="role-gallery"
        {...(isOverflowing && { tabIndex: 0, role: "region", "aria-label": m["app.character_cards"]() })}
        {...dragHandlers}
      >
        {roles.map((role, idx) => (
          <div
            key={role}
            className={`role-carousel__slide${idx === activeIndex ? " is-active-slide" : ""}`}
            {...(isOverflowing && { role: "group", "aria-roledescription": m["carousel.slide"](), "aria-label": position(idx) })}
          >
            <RoleCard
              role={role}
              lang={lang}
              compact
              reduceMotion={reduceMotion}
              onInspect={inspectUnlessDragged}
            />
          </div>
        ))}
      </div>

      {isOverflowing && (
        <button
          type="button"
          className="role-carousel__nav role-carousel__nav--next"
          aria-label={m["carousel.next_card"]()}
          aria-disabled={activeIndex >= roles.length - 1}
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
              aria-current={idx === activeIndex ? "true" : undefined}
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
