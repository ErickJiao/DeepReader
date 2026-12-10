const KEY = 'deep-reader-anchors-v1'
export function readAnchors() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch { return {} }
}
export function writeAnchor(id, anchor) {
  try { const all = readAnchors(); if (anchor) all[id] = anchor; else delete all[id]; localStorage.setItem(KEY, JSON.stringify(all)) } catch { /* notes remain saved on server */ }
}
export function locateNotes(notes, title, article, anchors) {
  const paragraphs = [title, ...article.split(/\n\s*\n/)]
  return notes.flatMap(note => {
    if (note.article_title !== title || !note.selected_text) return []
    const a = anchors[note.id]
    if (a) {
      if (a.article !== article || a.title !== title) return []
      const endIndex = a.endIndex ?? a.index
      const end = a.end ?? a.start + note.selected_text.length
      if (!Number.isInteger(a.index) || !Number.isInteger(endIndex) || a.index < -1 || endIndex < a.index || endIndex >= paragraphs.length-1 || (a.index === -1 && endIndex !== -1)) return []
      const parts = paragraphs.slice(a.index+1,endIndex+2)
      if (!Number.isInteger(a.start) || !Number.isInteger(end) || a.start < 0 || end < 0 || a.start > parts[0].length || end > parts.at(-1).length) return []
      const ranges = parts.map((p,i)=>({note,index:a.index+i,start:i===0?a.start:0,end:i===parts.length-1?end:p.length,anchor:{index:a.index,start:a.start,endIndex,end}}))
      if (ranges.some(r=>r.end<r.start) || ranges.map((r,i)=>parts[i].slice(r.start,r.end)).join('\n\n') !== note.selected_text) return []
      return ranges.filter(r=>r.end>r.start)
    }
    const matches = []
    paragraphs.forEach((p,i) => {
      if (p !== note.paragraph) return
      for (let start = p.indexOf(note.selected_text); start !== -1; start = p.indexOf(note.selected_text,start+1))
        matches.push({note,index:i-1,start,end:start+note.selected_text.length})
    })
    return matches.length === 1 ? matches : []
  })
}
export function splitHighlights(text, ranges) {
  const points = [...new Set([0,text.length,...ranges.flatMap(r=>[r.start,r.end])])].sort((a,b)=>a-b)
  return points.slice(0,-1).map((start,i)=>({start,text:text.slice(start,points[i+1]), ranges:ranges.filter(r=>r.start<=start && r.end>=points[i+1])}))
}
