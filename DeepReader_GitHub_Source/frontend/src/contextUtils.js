export function buildContext(paragraphs, articleTitle, index, start, endIndex, end) {
  const texts = index === -1 ? [articleTitle] : paragraphs.slice(index, endIndex + 1)
  if (!texts.length || (index === -1 && endIndex !== -1)) return null
  const selectedText = texts.map((p,i) => p.slice(i === 0 ? start : 0, i === texts.length-1 ? end : p.length)).join('\n\n')
  if (!selectedText.trim()) return null
  const sentence = texts.map((p,i) => {
    const a = i === 0 ? start : 0, b = i === texts.length-1 ? end : p.length
    if (index === -1) return p
    const segments = typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(undefined,{granularity:'sentence'}).segment(p.replace(/[\r\n]/g, ' '))] : [{index:0,segment:p}]
    return segments.filter(s => s.index < b && s.index+s.segment.length > a).map(s=>p.slice(s.index,s.index+s.segment.length)).join('').trim()
  }).join('\n\n')
  return {selectedText, articleTitle, sentence, paragraph:texts.join('\n\n'), paragraphIndex:index, endParagraphIndex:endIndex, startOffset:start, endOffset:end, previousParagraph:index > 0 ? paragraphs[index-1] : '', nextParagraph:paragraphs[endIndex+1] || ''}
}
export function extractContext(selection, article, articleTitle) {
  if (!selection?.rangeCount || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  const panel = document.querySelector('.reading-panel')
  if (!panel) return null
  const elements = [...panel.querySelectorAll('.article-content p')]
  const title = panel.querySelector('.article-header h1')
  function endpoint(node, offset) {
    const el = (node.nodeType === 1 ? node : node.parentElement)?.closest('.article-content p, .article-header h1')
    const index = el === title ? -1 : elements.indexOf(el)
    if (!el || (el !== title && index < 0)) return null
    const prefix = document.createRange(); prefix.selectNodeContents(el); prefix.setEnd(node,offset)
    return {index, offset:prefix.toString().length}
  }
  const a = endpoint(range.startContainer,range.startOffset), b = endpoint(range.endContainer,range.endOffset)
  if (!a || !b || (a.index === -1 && b.index !== -1)) return null
  const paragraphs = article.split(/\n\s*\n/)
  const text = i => i === -1 ? articleTitle : paragraphs[i]
  while (a.index < b.index && !text(a.index).slice(a.offset).trim()) { a.index++; a.offset=0 }
  while (b.index > a.index && !text(b.index).slice(0,b.offset).trim()) { b.index--; b.offset=text(b.index).length }
  while (a.offset < text(a.index).length && /\s/.test(text(a.index)[a.offset])) a.offset++
  while (b.offset > 0 && /\s/.test(text(b.index)[b.offset-1])) b.offset--
  if (a.index === b.index && a.offset >= b.offset) return null
  return buildContext(paragraphs,articleTitle,a.index,a.offset,b.index,b.offset)
}
