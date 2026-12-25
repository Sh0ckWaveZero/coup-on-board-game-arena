import { lazy, useState, type ComponentType } from "react";

/**
 * A lazy() component that renders straight away once its chunk was prefetched: a suspended first render would show
 * an empty frame, which React then holds for a moment before revealing the content.
 */
function preloadable<P extends object>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | undefined;
  const preload = () => load().then((component) => { ready = component; });
  const Lazy = lazy(async () => ({ default: await load() })) as ComponentType<P>;
  function Preloadable(props: P) {
    // Fixed for the life of this instance, so a prefetch that finishes later does not remount it.
    const [Component] = useState(() => ready ?? Lazy);
    return <Component {...props} />;
  }
  return [Preloadable, preload] as const;
}

export const [GameScreen, preloadGameScreen] = preloadable(() => import("../features/game/GameScreen").then((m) => m.GameScreen));
export const [ProfileModal, preloadProfileModal] = preloadable(() => import("../features/profile/ProfileModal").then((m) => m.ProfileModal));
export const [RulesModal, preloadRulesModal] = preloadable(() => import("../features/rules/RulesModal").then((m) => m.RulesModal));
