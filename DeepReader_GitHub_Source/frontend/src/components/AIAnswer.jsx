// Render a small, safe Markdown subset as React text nodes (no HTML injection).
import { Fragment } from 'react'

function inline(text) {
  const parts = text.split(/(\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\*[^*\n]+\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2,-2)}</strong>
    if (part.startsWith('__') && part.endsWith('__') && part.length > 4) return <strong key={i}>{part.slice(2,-2)}</strong>
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code key={i}>{part.slice(1,-1)}</code>
    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) return <em key={i}>{part.slice(1,-1)}</em>
    return <Fragment key={i}>{part}</Fragment>
  })
}

export default function AIAnswer({ text }) {
  const lines=String(text ?? '').replace(/\r\n?/g,'\n').split('\n')
  const blocks=[]
  let list=null, paragraph=[]
  function flushParagraph(){ if(paragraph.length) {blocks.push({type:'p',text:paragraph.join('\n')});paragraph=[]} }
  function flushList(){ if(list) {blocks.push(list);list=null} }
  for (const line of lines) {
    if (!line.trim()) {flushParagraph();flushList();continue}
    const heading=line.match(/^\s*#{1,6}\s+(.+)$/)
    const item=line.match(/^\s*(?:(\d+)[.)]|[-*+])\s+(.+)$/)
    if(heading){flushParagraph();flushList();blocks.push({type:'heading',text:heading[1]});continue}
    if(item){
      flushParagraph();const type=item[1]?'ol':'ul'
      if(list?.type!==type){flushList();list={type,items:[],start:item[1]?Number(item[1]):undefined}}
      list.items.push(item[2]);continue
    }
    flushList();paragraph.push(line)
  }
  flushParagraph();flushList()
  return <div className="ai-answer">{blocks.map((b,i)=>{
    if(b.type==='heading')return <div className="ai-answer-heading" key={i}>{inline(b.text)}</div>
    if(b.type==='ol'||b.type==='ul'){const Tag=b.type;return <Tag key={i} start={b.start}>{b.items.map((item,j)=><li key={j}>{inline(item)}</li>)}</Tag>}
    return <p key={i}>{inline(b.text)}</p>
  })}</div>
}
