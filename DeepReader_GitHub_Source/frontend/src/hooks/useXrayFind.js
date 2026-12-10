import { useEffect, useRef, useState } from 'react'
import { findOccurrences } from '../xrayFind'

const ALL = 'dr-xray-matches', ACTIVE = 'dr-xray-active'
function collectText(element, pdf) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let text = '', node, previous = null
  const parts = []
  while ((node = walker.nextNode())) {
    if (!node.data) continue
    if (pdf && (!node.parentElement.closest('span') || node.parentElement.closest('.endOfContent'))) continue
    if (pdf && previous && previous.parentElement !== node.parentElement) text += ' '
    const start = text.length
    text += node.data
    parts.push({node,start,end:text.length})
    previous = node
  }
  return {text,parts}
}
function toRange(parts, match) {
  const first = parts.find(p => p.end > match.start)
  const last = parts.find(p => p.end >= match.end)
  if (!first || !last || match.end <= last.start) return null
  const range = document.createRange()
  range.setStart(first.node, Math.max(0,match.start-first.start))
  range.setEnd(last.node,match.end-last.start)
  return range
}
export function useXrayFind({ query, family, isPDF, articleKey, text }) {
  const matches = useRef([]), current = useRef(-1)
  const [count,setCount] = useState(0), [index,setIndex] = useState(-1)
  const supported = typeof globalThis.Highlight === 'function' && !!globalThis.CSS?.highlights
  useEffect(()=>{
    const registry = globalThis.CSS?.highlights
    const root = document.querySelector(isPDF?'.dr-pdf-pages':'.reading-panel')
    let frame = 0
    function update() {
      const ranges = []
      if (query.trim() && root) {
        const blocks = root.querySelectorAll(isPDF?'.textLayer':'.article-header h1, .article-content p')
        for (const block of blocks) {
          const {text,parts} = collectText(block,isPDF)
          for (const match of findOccurrences(text,query,family)) {
            const range = toRange(parts,match)
            if(range) ranges.push(range)
          }
        }
      }
      matches.current = ranges
      current.current = -1; setIndex(-1); setCount(ranges.length)
      if (supported && ranges.length) { const all = new Highlight(...ranges); all.priority=1; registry.set(ALL,all) }
      else registry?.delete(ALL)
      registry?.delete(ACTIVE)
    }
    update()
    const observer = root && query.trim() ? new MutationObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(update)}) : null
    if(observer) {
      const targets=isPDF?[root]:root.querySelectorAll('.article-header h1, .article-content')
      for(const target of targets) observer.observe(target,{subtree:true,childList:true,characterData:true})
    }
    return ()=>{observer?.disconnect();cancelAnimationFrame(frame);registry?.delete(ALL);registry?.delete(ACTIVE);matches.current=[];current.current=-1}
  },[query,family,isPDF,articleKey,text,supported])
  function move(delta) {
    const list = matches.current
    if (!list.length) return
    const next = current.current < 0 ? (delta < 0 ? list.length-1 : 0) : (current.current+delta+list.length)%list.length
    const range = list[next]
    if (!range.startContainer.isConnected) return
    current.current=next;setIndex(next)
    if(supported){const active=new Highlight(range);active.priority=2;CSS.highlights.set(ACTIVE,active)}
    const el=range.startContainer.parentElement
    el?.scrollIntoView({block:'center',inline:'center'})
    const rect=range.getBoundingClientRect()
    if(rect.height) window.scrollBy({top:rect.top+rect.height/2-window.innerHeight/2,behavior:'auto'})
  }
  return {count,index,move,supported}
}
