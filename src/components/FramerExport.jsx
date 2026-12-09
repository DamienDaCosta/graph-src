import React, { useEffect, useMemo, useRef, useState } from 'react';

/**
 * "Export for Framer" sheet: a live preview of the embed (rendered in an
 * isolated iframe, exactly as Framer will run it) and the snippet to copy.
 */
export function FramerExport({ build, previewDoc, onClose }) {
  const embed = useMemo(() => build(), [build]);
  const [copied, setCopied] = useState(false);
  const [nonce, setNonce] = useState(0);
  const frameRef = useRef(null);
  const textRef = useRef(null);

  // Esc closes
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const doc = useMemo(() => previewDoc(embed.html), [embed, previewDoc, nonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(embed.html);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      textRef.current?.select();
    }
  };

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label="Export for Framer">
        <div className="sheet-head">
          <span className="sheet-title">Export for Framer</span>
          <button type="button" className="sheet-close" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <div className="sheet-preview">
          <iframe
            key={nonce}
            ref={frameRef}
            title="Embed preview"
            srcDoc={doc}
            sandbox="allow-scripts"
            style={{ aspectRatio: `${embed.width} / ${embed.height}` }}
          />
          <div className="sheet-preview-bar">
            <span>Preview · animates when it scrolls into view</span>
            <button type="button" className="sheet-link" onClick={() => setNonce((n) => n + 1)}>Replay</button>
          </div>
        </div>

        <textarea ref={textRef} className="sheet-code" readOnly value={embed.html} spellCheck={false} aria-label="Embed code" />

        <div className="sheet-foot">
          <p className="hint">
            Ready to paste into a Framer <strong>Embed</strong> component (type: HTML). The graph fills the
            component's width, has a transparent background, and plays once when visitors scroll to it.
          </p>
          <button type="button" className="export-primary" onClick={copy}>{copied ? 'Copied' : 'Copy Embed Code'}</button>
        </div>
      </div>
    </div>
  );
}
