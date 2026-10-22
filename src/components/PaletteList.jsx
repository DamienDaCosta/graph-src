import React, { useRef, useState } from 'react';
import { HexRow } from './Panel.jsx';

/** Six-dot grip, 16px box. */
function Grip() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {[4, 8, 12].flatMap((y) => [5.5, 10.5].map((x) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
    </svg>
  );
}

/**
 * Reorderable palette. Drag a row by its grip (mouse, pen or touch); the
 * other rows slide out of the way and the order commits on release. Arrow
 * keys on a focused grip move the row one step. `onReorder` receives the
 * new palette array; series and categories re-colour from it immediately.
 */
export function PaletteList({ colors, onChange, onReorder }) {
  const [drag, setDrag] = useState(null); // { from, to, dy, startY, rowH }
  const listRef = useRef(null);
  const rowRefs = useRef([]);

  const order = drag ? moved(colors.map((_, i) => i), drag.from, drag.to) : null;

  const onPointerDown = (i) => (e) => {
    if (e.button != null && e.button !== 0) return;
    e.preventDefault();
    const rows = rowRefs.current.filter(Boolean);
    const rowH = rows.length > 1 ? rows[1].offsetTop - rows[0].offsetTop : rows[0].offsetHeight + 4;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ from: i, to: i, dy: 0, startY: e.clientY, rowH });
  };

  const onPointerMove = (e) => {
    if (!drag || !listRef.current) return;
    const dy = e.clientY - drag.startY;
    const to = Math.max(0, Math.min(colors.length - 1, drag.from + Math.round(dy / drag.rowH)));
    if (dy !== drag.dy || to !== drag.to) setDrag({ ...drag, dy, to });
  };

  const onPointerUp = () => {
    if (!drag) return;
    if (drag.to !== drag.from) onReorder(moved(colors, drag.from, drag.to));
    setDrag(null);
  };

  const onKeyDown = (i) => (e) => {
    const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    const to = i + d;
    if (to < 0 || to >= colors.length) return;
    onReorder(moved(colors, i, to));
    requestAnimationFrame(() => rowRefs.current[to]?.querySelector('.grip')?.focus());
  };

  return (
    <div ref={listRef} className={`palette-list ${drag ? 'dragging' : ''}`} role="list">
      {colors.map((c, i) => {
        let style;
        if (drag) {
          if (i === drag.from) style = { transform: `translateY(${drag.dy}px)`, zIndex: 2 };
          else {
            // rows between the origin and the target slide one slot toward the origin
            const shift = order.indexOf(i) - i;
            style = { transform: `translateY(${shift * drag.rowH}px)` };
          }
        }
        return (
          <div
            key={c + i}
            ref={(el) => { rowRefs.current[i] = el; }}
            role="listitem"
            className={`palette-row ${drag && i === drag.from ? 'lifted' : ''}`}
            style={style}
          >
            <HexRow color={c} ariaLabel={`Series ${i + 1} color`} onChange={(v) => onChange(i, v)} />
            <button
              type="button"
              className="grip"
              aria-label={`Move color ${i + 1}; use arrow keys to reorder`}
              title="Drag to reorder"
              onPointerDown={onPointerDown(i)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onKeyDown={onKeyDown(i)}
            >
              <Grip />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/** Array with item `from` moved to index `to`. */
function moved(arr, from, to) {
  const out = arr.slice();
  const [it] = out.splice(from, 1);
  out.splice(to, 0, it);
  return out;
}
