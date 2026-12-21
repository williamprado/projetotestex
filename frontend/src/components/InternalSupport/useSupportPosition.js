import { useEffect, useRef, useState } from "react";

export function viewportBounds() {
  const v = window.visualViewport;
  return { x: v?.offsetLeft || 0, y: v?.offsetTop || 0,
    width: v?.width || window.innerWidth, height: v?.height || window.innerHeight };
}
export function clampPosition(position, size, bounds) {
  return { x: Math.max(bounds.x + 8, Math.min(position.x, bounds.x + bounds.width - size.width - 8)),
    y: Math.max(bounds.y + 8, Math.min(position.y, bounds.y + bounds.height - size.height - 8)) };
}

export function defaultSupportPosition(scope, size, bounds) {
  // Leave the authenticated sidebar clear; keep the right-hand composer/copilot free.
  const left = scope !== "public" && bounds.width >= 720 ? 176 : 20;
  return clampPosition({ x: bounds.x + left,
    y: bounds.y + bounds.height - size.height - 20 }, size, bounds);
}

// Coordinates belong to this user/company, never to the conversation credential.
export default function useSupportPosition(scope, name, size) {
  const key = `wa-support-position:${scope}:${name}`;
  const initial = () => {
    const b = viewportBounds();
    let saved;
    try { saved = JSON.parse(localStorage.getItem(key)); } catch (_) {}
    return saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)
      ? clampPosition(saved, size, b) : defaultSupportPosition(scope, size, b);
  };
  const [position, setPosition] = useState(initial);
  const drag = useRef(null);
  const suppressed = useRef(false);
  const persist = value => { try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) {} };
  const move = value => setPosition(() => {
    const next = clampPosition(value, size, viewportBounds()); persist(next); return next;
  });
  useEffect(() => {
    const resize = () => setPosition(old => clampPosition(old, size, viewportBounds()));
    resize();
    window.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("resize", resize);
    window.visualViewport?.addEventListener("scroll", resize);
    return () => {
      window.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("resize", resize);
      window.visualViewport?.removeEventListener("scroll", resize);
    };
  }, [size.width, size.height]);
  const handlers = {
    onPointerDown: e => {
      if (e.button !== 0 || e.target.closest("[data-no-drag]")) return;
      suppressed.current = false;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: position };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: e => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (Math.hypot(dx, dy) > 6) suppressed.current = true;
      if (suppressed.current) move({ x: d.start.x + dx, y: d.start.y + dy });
    },
    onPointerUp: () => { drag.current = null; },
    onPointerCancel: () => { drag.current = null; suppressed.current = false; },
    onKeyDown: e => {
      const offsets = { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] };
      if (!offsets[e.key] || e.target !== e.currentTarget) return;
      e.preventDefault(); const [x, y] = offsets[e.key]; move({ x: position.x + x, y: position.y + y });
    }
  };
  return { position, handlers, consumeDrag: () => {
    const value = suppressed.current; suppressed.current = false; return value;
  }, reset: () => { try { localStorage.removeItem(key); } catch (_) {} setPosition(initial()); } };
}
