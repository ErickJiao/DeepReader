import { useEffect, useRef, useState } from 'react'
import { splitHighlights } from '../highlights'

function ReadingWorkspace({ articleTitle, article, onSelection, highlights, onHighlight, highlightError }) {
  const articleRef = useRef(null)
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    const update = () => {
      const rect = articleRef.current?.getBoundingClientRect()
      if (!rect) return
      setProgress(Math.round(100 * Math.max(0, Math.min(1, (window.innerHeight - rect.top) / Math.max(1, rect.height)))))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    if (articleRef.current) observer?.observe(articleRef.current)
    return () => { window.removeEventListener('scroll', update); window.removeEventListener('resize', update); observer?.disconnect() }
  }, [article, articleTitle])
  function renderText(text, index) {
    return splitHighlights(text, highlights.filter(r => r.index === index)).map(part => part.ranges.length ? (
      <mark key={part.start} className="saved-highlight" tabIndex={0} role="button" title="View saved explanation"
        onClick={() => { if (window.getSelection()?.isCollapsed !== false) onHighlight(part.ranges[0]) }}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onHighlight(part.ranges[0]) } }}>
        {part.text}
      </mark>
    ) : <span key={part.start}>{part.text}</span>)
  }
  return (
    <section className="reading-panel" onMouseUp={onSelection} onDoubleClick={onSelection} onKeyUp={onSelection}>
      <div className="reading-progress">
        <div className="progress-label"><span>Reading progress</span><span>{progress}%</span></div>
        <progress max={100} value={progress} aria-label="Reading progress" />
      </div>
      <div className="article-header">
        <span className="eyebrow">READING WORKSPACE</span>
        <h1>{renderText(articleTitle, -1)}</h1>
        <p className="instruction">Select any word, phrase, or sentence to explore its meaning. Click a saved highlight to revisit its explanation.</p>
        {highlightError && <p role="status" className="instruction">{highlightError}</p>}
      </div>
      <article ref={articleRef} className="article-content">
        {article.split(/\n\s*\n/).map((paragraph, index) => <p key={index}>{renderText(paragraph,index)}</p>)}
      </article>
    </section>
  )
}
export default ReadingWorkspace
