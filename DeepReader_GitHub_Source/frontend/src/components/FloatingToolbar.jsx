import { useLayoutEffect, useRef, useState } from 'react'

function FloatingToolbar({
  position,
  onExplain,
  onParaphrase,
  onXray,
  onClose,
  loading,
}) {
  const toolbarRef = useRef(null)

  const [coordinates, setCoordinates] = useState(null)

  useLayoutEffect(() => {
    if (!position || !toolbarRef.current) return

    const toolbar = toolbarRef.current

    const width = toolbar.offsetWidth
    const height = toolbar.offsetHeight

    const left = Math.max(
      8,
      Math.min(
        position.x - width / 2,
        window.innerWidth - width - 8
      )
    )

    const top =
      position.top - height - 12 >= 8
        ? position.top - height - 12
        : position.bottom + 12

    setCoordinates({ left, top })
  }, [position])

  if (!position) return null

  return (
    <div
      ref={toolbarRef}
      className="floating-toolbar"
      role="toolbar"
      aria-label="Selected text actions"
      style={{
        left: coordinates?.left ?? 0,
        top: coordinates?.top ?? 0,
        visibility: coordinates ? 'visible' : 'hidden',
      }}
      onMouseDown={(event) => event.preventDefault()}
    >
      <button
        onClick={onExplain}
        disabled={Boolean(loading)}
      >
        Explain
      </button>

      <span className="toolbar-divider" />

      <button
        onClick={onParaphrase}
        disabled={Boolean(loading)}
      >
        Paraphrase
      </button>

      <span className="toolbar-divider" />

      <button onClick={onXray} disabled={Boolean(loading)}>X-ray</button>
      <span className="toolbar-divider" />
      <button
        className="toolbar-close"
        onClick={onClose}
        aria-label="Close toolbar"
      >
        ×
      </button>
    </div>
  )
}

export default FloatingToolbar