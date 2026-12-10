import {
  useState,
  useRef,
  useEffect,
  useCallback,
} from 'react'

import { extractContext } from '../contextUtils'

export function useSelection({
  article,
  articleTitle,
  onSelectionChange,
}) {
  const [position, setPosition] = useState(null)

  const selectionTimer = useRef(null)
  const contextRef = useRef(null)

  function handleSelection() {
    clearTimeout(selectionTimer.current)

    selectionTimer.current = setTimeout(() => {
      const selection = window.getSelection()

      if (
        !selection ||
        selection.rangeCount === 0 ||
        selection.isCollapsed
      ) {
        setPosition(null)
        return
      }

      const result = extractContext(
        selection,
        article,
        articleTitle
      )

      if (!result) {
        setPosition(null)
        return
      }

      const range = selection.getRangeAt(0)

      const rect = range.getBoundingClientRect()
      if (globalThis.CSS?.highlights && typeof Highlight !== 'undefined') {
        CSS.highlights.set('deep-reader-selection', new Highlight(range.cloneRange()))
      }

      if (rect.width === 0 && rect.height === 0) {
        return
      }

      setPosition({
        x: rect.left + rect.width / 2,
        top: rect.top,
        bottom: rect.bottom,
      })

      const isSameSelection =
        JSON.stringify(result) ===
        JSON.stringify(contextRef.current)

      if (!isSameSelection) {
        contextRef.current = result
        onSelectionChange(result)
      }
    }, 50)
  }

  const hideToolbar = useCallback(() => {
    setPosition(null)
  }, [])

  function clearSelection() {
    clearTimeout(selectionTimer.current)

    contextRef.current = null
    globalThis.CSS?.highlights?.delete('deep-reader-selection')

    setPosition(null)

    window.getSelection()?.removeAllRanges()
  }

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        hideToolbar()
      }
    }

    window.addEventListener(
      'keydown',
      handleKeyDown
    )

    window.addEventListener(
      'scroll',
      hideToolbar,
      true
    )

    window.addEventListener(
      'resize',
      hideToolbar
    )

    return () => {
      clearTimeout(selectionTimer.current)
      globalThis.CSS?.highlights?.delete('deep-reader-selection')

      window.removeEventListener(
        'keydown',
        handleKeyDown
      )

      window.removeEventListener(
        'scroll',
        hideToolbar,
        true
      )

      window.removeEventListener(
        'resize',
        hideToolbar
      )
    }
  }, [hideToolbar])

  return {
    position,
    handleSelection,
    hideToolbar,
    clearSelection,
  }
}