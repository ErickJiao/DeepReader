import {useEffect,useRef,useState} from 'react'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import 'pdfjs-dist/web/pdf_viewer.css'
import {pdfURL,desktopHeaders,isLightweight,downloadOriginalPDF} from '../api'
import {buildContext} from '../contextUtils'
import {readAnchors} from '../highlights'
pdfjs.GlobalWorkerOptions.workerSrc=workerUrl

export default function PDFWorkspace({id,title,onText,onSelection,onHighlight,onClear,notes}) {
  const root=useRef(null), pages=useRef([]), callbacks=useRef({onText,onSelection,onHighlight,onClear}), selectedOnRelease=useRef(false)
  callbacks.current={onText,onSelection,onHighlight,onClear}
  const [doc,setDoc]=useState(null),[scale,setScale]=useState(1.2),[ready,setReady]=useState(false),[error,setError]=useState('')
  useEffect(()=>{
    let cancelled=false; const task=pdfjs.getDocument({url:pdfURL(id),httpHeaders:desktopHeaders(),cMapUrl:undefined})
    task.promise.then(d=>{if(!cancelled)setDoc(d)}).catch(e=>{if(!cancelled)setError(e.message)})
    return()=>{cancelled=true;task.destroy().catch(()=>{})}
  },[id])
  useEffect(()=>{
    if(!doc)return
    let cancelled=false; const jobs=[]; const host=root.current; host.replaceChildren(); pages.current=[];setReady(false);setError('')
    async function render(){
      for(let n=1;n<=doc.numPages;n++){
        const page=await doc.getPage(n); if(cancelled)return
        const viewport=page.getViewport({scale}); const shell=document.createElement('div');shell.className='dr-pdf-page';shell.style.width=viewport.width+'px';shell.style.height=viewport.height+'px';shell.style.setProperty('--scale-factor',scale);shell.style.setProperty('--total-scale-factor',scale);shell.style.setProperty('--user-unit','1');
        const canvas=document.createElement('canvas');const ratio=window.devicePixelRatio||1;canvas.width=Math.ceil(viewport.width*ratio);canvas.height=Math.ceil(viewport.height*ratio);canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';shell.append(canvas)
        const layer=document.createElement('div');layer.className='textLayer';shell.append(layer);host.append(shell)
        const renderTask=page.render({canvas,canvasContext:canvas.getContext('2d'),viewport,transform:ratio===1?null:[ratio,0,0,ratio,0,0]});jobs.push(renderTask)
        const content=await page.getTextContent();if(cancelled)return
        const textLayer=new pdfjs.TextLayer({textContentSource:content,container:layer,viewport});jobs.push(textLayer)
        await Promise.all([renderTask.promise,textLayer.render()]);if(cancelled)return
        let text='';const spans=[]
        for(const el of textLayer.textDivs){const value=el.textContent||'';if(!value.trim()||!el.isConnected)continue;if(text)text+=' ';const start=text.length;text+=value;spans.push({el,start,end:text.length})}
        pages.current.push({text:text||'[No selectable text on this page]',spans,shell,layer})
      }
      if(!cancelled){callbacks.current.onText(pages.current.map(p=>p.text).join('\n\n'));setReady(true)}
    }
    render().catch(e=>{if(!cancelled)setError(e.message)})
    return()=>{cancelled=true;for(const j of jobs)j.cancel?.();host.replaceChildren()}
  },[doc,scale])
  function endpoint(node,offset){
    for(let index=0;index<pages.current.length;index++)for(const s of pages.current[index].spans){if(s.el===node||s.el.contains(node)){const r=document.createRange();r.selectNodeContents(s.el);r.setEnd(node,offset);return {index,offset:s.start+r.toString().length}}}return null
  }
  function beginSelection(){
    selectedOnRelease.current=false
    callbacks.current.onClear()
  }
  function select(){
    if(!ready)return;const sel=window.getSelection();if(!sel?.rangeCount||sel.isCollapsed)return;const range=sel.getRangeAt(0);const a=endpoint(range.startContainer,range.startOffset),b=endpoint(range.endContainer,range.endOffset);if(!a||!b)return
    const context=buildContext(pages.current.map(p=>p.text),title,a.index,a.offset,b.index,b.offset);if(!context)return
    const rect=range.getBoundingClientRect();if(!rect.width&&!rect.height)return
    selectedOnRelease.current=true
    if(globalThis.CSS?.highlights&&typeof Highlight!=='undefined'){
      CSS.highlights.set('deep-reader-selection',new Highlight(range.cloneRange()))
      sel.removeAllRanges()
    }
    callbacks.current.onSelection({...context,pdfId:id},{x:rect.left+rect.width/2,top:rect.top,bottom:rect.bottom})
  }
  function rangesFor(anchor){
    const result=[];for(let i=anchor.index;i<=anchor.endIndex;i++){const p=pages.current[i];if(!p)continue;const a=i===anchor.index?anchor.start:0,b=i===anchor.endIndex?anchor.end:p.text.length;for(const s of p.spans){const lo=Math.max(a,s.start),hi=Math.min(b,s.end);if(lo>=hi)continue;const node=s.el.firstChild;if(!node||node.nodeType!==3)continue;const r=document.createRange();r.setStart(node,lo-s.start);r.setEnd(node,hi-s.start);result.push(r)}}return result
  }
  function savedRanges(){const anchors=readAnchors();return notes.flatMap(note=>{const a=anchors[note.id];if(a?.pdfId!==id)return [];const context=buildContext(pages.current.map(p=>p.text),title,a.index,a.start,a.endIndex,a.end);if(context?.selectedText!==note.selected_text)return [];return [{note,context:{...context,pdfId:id},ranges:rangesFor(a)}]})}
  useEffect(()=>{if(!ready||!globalThis.CSS?.highlights||typeof Highlight==='undefined')return;CSS.highlights.set('dr-pdf-saved',new Highlight(...savedRanges().flatMap(x=>x.ranges)));return()=>CSS.highlights.delete('dr-pdf-saved')},[ready,notes,id,scale,title])
  function click(e){if(selectedOnRelease.current){selectedOnRelease.current=false;return}if(!ready||!window.getSelection()?.isCollapsed)return;for(const entry of savedRanges())if(entry.ranges.some(r=>[...r.getClientRects()].some(b=>e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom))){callbacks.current.onHighlight(entry.note,entry.context);break}}
  return <section className="pdf-workspace"><header><h2>{title}</h2><div><button onClick={()=>{callbacks.current.onClear();setScale(s=>Math.max(.6,s-.2))}} disabled={!ready}>−</button> <span>{Math.round(scale*100)}%</span> <button onClick={()=>{callbacks.current.onClear();setScale(s=>Math.min(2.4,s+.2))}} disabled={!ready}>+</button> {isLightweight?<button onClick={()=>downloadOriginalPDF(id,title).catch(e=>setError(e.message))}>Save original PDF</button>:<a href={pdfURL(id)} target="_blank" rel="noreferrer">Open original</a>}</div></header>{error?<p role="alert">PDF rendering failed: {error}</p>:!ready?<p role="status">Preparing PDF pages and text…</p>:<p>Select text on any page to use Reading Assistant.</p>}<div className="dr-pdf-pages" ref={root} onMouseDown={beginSelection} onMouseUp={select} onKeyUp={select} onClick={click}/></section>
}
