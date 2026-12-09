import React, { useRef, useState } from 'react';
import { ChevronDown, Plus } from './icons.jsx';

/** Collapsible titled section, per the Figma panel design. */
export function Section({ title, children }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="section">
      <button type="button" className="section-head" onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <ChevronDown className={`chev ${open ? '' : 'chev-closed'}`} />
      </button>
      {open && <div className="section-body">{children}</div>}
    </div>
  );
}

/**
 * Collapsible group inside a Section (Figma 66:154 closed / 66:200 open):
 * a 36px card row with label and chevron that expands in place to show
 * less-used controls. Open state is remembered per browser.
 */
export function Subsection({ id, title, defaultOpen = false, children }) {
  const key = `span-graph:sub:${id}`;
  const [open, setOpen] = useState(() => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? defaultOpen : v === '1';
    } catch {
      return defaultOpen;
    }
  });
  const toggle = () => {
    setOpen((o) => {
      try { localStorage.setItem(key, o ? '0' : '1'); } catch {}
      return !o;
    });
  };
  const bodyId = `sub-${id}`;
  return (
    <div className={`subsection ${open ? 'is-open' : ''}`}>
      <button type="button" className="subsection-head" aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
        <span className="subsection-title">{title}</span>
        <ChevronDown className={`chev ${open ? '' : 'chev-closed'}`} />
      </button>
      <div className="subsection-wrap" id={bodyId} inert={open ? undefined : ''}>
        <div className="subsection-body">{children}</div>
      </div>
    </div>
  );
}

const fmt = (v, decimals) =>
  decimals === 0 ? String(Math.round(v))
  : decimals === 1 ? String(parseFloat(v.toFixed(1))) // trim: 3 not 3.0, but 3.5
  : v.toFixed(decimals);

/**
 * Slider row: the whole 32px row is the track; a translucent fill shows
 * the value. Drag anywhere on the row to set the value.
 */
export function SliderRow({ label, value, min, max, step = 0.01, decimals = 2, onChange }) {
  const rowRef = useRef(null);

  const setFromPointer = (clientX) => {
    const rect = rowRef.current.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    let v = min + t * (max - min);
    v = Math.round(v / step) * step;
    onChange(Math.min(max, Math.max(min, v)));
  };

  const onPointerDown = (e) => {
    e.preventDefault();
    rowRef.current.setPointerCapture(e.pointerId);
    setFromPointer(e.clientX);
  };
  const onPointerMove = (e) => {
    if (rowRef.current.hasPointerCapture?.(e.pointerId)) setFromPointer(e.clientX);
  };

  const onKeyDown = (e) => {
    const delta = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
    if (!delta) return;
    e.preventDefault();
    onChange(Math.min(max, Math.max(min, value + delta)));
  };

  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div
      ref={rowRef}
      className="row row-slider"
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
    >
      <div className="row-fill" style={{ width: `${pct}%` }} />
      <span className="row-label">{label}</span>
      <span className="row-value">{fmt(value, decimals)}</span>
    </div>
  );
}

/** Select row styled like the design, backed by a native <select>. */
export function SelectRow({ value, options, onChange, ariaLabel }) {
  const current = options.find((o) => o.value === value);
  return (
    <div className="row row-select">
      <span className="row-label">{current?.label ?? value}</span>
      <ChevronDown className="chev" />
      <select aria-label={ariaLabel} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

/**
 * Color swatch backed by a label-wrapped native color input, so the
 * picker opens reliably on click (no programmatic .click() needed).
 * Updates live while picking; hover shows a remove button.
 */
export function Swatch({ color, removable = false, onColor, onRemove, ariaLabel }) {
  return (
    <span className="swatch">
      <label className="swatch-face" title="Click to change color" style={{ background: color }}>
        <input
          type="color"
          value={color}
          onChange={(e) => onColor(e.target.value)}
          aria-label={ariaLabel || `Color ${color}`}
        />
      </label>
      {removable && (
        <button type="button" className="swatch-x" aria-label="Remove color" onClick={onRemove}>×</button>
      )}
    </span>
  );
}

/**
 * "+" swatch: opens the native picker directly; the first change adds
 * the color, further changes while the picker is open update it live.
 */
export function AddSwatch({ onAdd, onUpdateLast }) {
  const addedRef = useRef(false);
  return (
    <label className="swatch-add" title="Add color">
      <Plus />
      <input
        type="color"
        defaultValue="#888888"
        aria-label="Add color"
        onChange={(e) => {
          if (!addedRef.current) {
            addedRef.current = true;
            onAdd(e.target.value);
          } else {
            onUpdateLast(e.target.value);
          }
        }}
        onBlur={() => { addedRef.current = false; }}
      />
    </label>
  );
}

/** Off/On segmented control from the Background row. */
export function Segmented({ value, onChange, ariaLabel }) {
  return (
    <span className="segmented" role="group" aria-label={ariaLabel}>
      <button type="button" className={value ? '' : 'seg-active'} onClick={() => onChange(false)}>Off</button>
      <button type="button" className={value ? 'seg-active' : ''} onClick={() => onChange(true)}>On</button>
    </span>
  );
}

/* ---------- graph tool additions ---------- */

/** Label + right-aligned text input (same look as the name field). */
export function TextRow({ label, value, placeholder, onChange }) {
  return (
    <div className="row row-input">
      <span className="row-label">{label}</span>
      <input type="text" aria-label={label} placeholder={placeholder} value={value}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Multi-line paste area for CSV / spreadsheet cells. */
export function TextAreaRow({ value, placeholder, onChange, ariaLabel }) {
  return (
    <div className="row row-textarea">
      <textarea aria-label={ariaLabel} placeholder={placeholder} spellCheck={false} value={value}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

/** Label + Off/On, optionally with a colour chip before the label. */
export function ToggleRow({ label, value, onChange, dot }) {
  return (
    <div className="row row-toggle">
      {dot && <span className="row-dot" style={{ background: dot }} />}
      <span className="row-label">{label}</span>
      <Segmented ariaLabel={label} value={value} onChange={onChange} />
    </div>
  );
}

/** Palette row: 30px swatch (opens the picker) + editable hex text. */
export function HexRow({ color, onChange, ariaLabel }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? color.toUpperCase();
  const commit = () => {
    if (draft != null && /^#[0-9a-f]{6}$/i.test(draft.trim())) onChange(draft.trim().toUpperCase());
    setDraft(null);
  };
  return (
    <div className="row row-hex">
      <label className="hex-swatch" style={{ background: color }} title="Click to change color">
        <input type="color" value={color} aria-label={ariaLabel} onChange={(e) => onChange(e.target.value.toUpperCase())} />
      </label>
      <input
        className="hex-text"
        type="text"
        aria-label={`${ariaLabel} hex`}
        value={shown}
        spellCheck={false}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      />
    </div>
  );
}
