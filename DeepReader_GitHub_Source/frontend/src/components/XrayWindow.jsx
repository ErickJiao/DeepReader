import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import SemanticXray from './SemanticXray'
import XrayFind from './XrayFind'

export default function XrayWindow({view,setView,selectedText,analysis,findOpen,openFind,findProps,saveAction,saveError}) {
  const [position,setPosition] = useState(null)
  const [zoom,setZoom] = useState(100)
  const box = useRef(null), drag = useRef(null)
  const maximized = view === 'maximized'
  useEffect(()=>{
    const escape=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();setView(maximized?'window':'sidebar')}}
    const resize=()=>setPosition(null)
    window.addEventListener('keydown',escape,true);window.addEventListener('resize',resize)
    return()=>{window.removeEventListener('keydown',escape,true);window.removeEventListener('resize',resize)}
  },[maximized,setView])
  function start(e){
    if(maximized || e.button!==0 || e.target.closest('button'))return
    const r=box.current.getBoundingClientRect();drag.current={x:e.clientX-r.left,y:e.clientY-r.top};e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e){
    if(!drag.current || maximized)return
    const r=box.current.getBoundingClientRect()
    setPosition({left:Math.max(0,Math.min(window.innerWidth-r.width,e.clientX-drag.current.x)),top:Math.max(0,Math.min(window.innerHeight-r.height,e.clientY-drag.current.y))})
  }
  function jump(delta){ if(maximized)setView('window'); findProps.find.move(delta) }
  return createPortal(<section ref={box} role="dialog" aria-label="Semantic X-ray window" className={`xray-window ${maximized?'xray-maximized':''}`} style={!maximized&&position?{...position,right:'auto',bottom:'auto'}:undefined}>
    <header className="xray-window-header" onPointerDown={start} onPointerMove={move} onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}} onLostPointerCapture={()=>{drag.current=null}}>
      <strong>Semantic X-ray</strong>
      <div className="xray-window-actions">
        <button type="button" onClick={()=>setZoom(z=>Math.max(80,z-10))} disabled={zoom<=80} aria-label="Decrease text size">A−</button>
        <span>{zoom}%</span>
        <button type="button" onClick={()=>setZoom(z=>Math.min(180,z+10))} disabled={zoom>=180} aria-label="Increase text size">A+</button>
        <button type="button" onClick={()=>setView(maximized?'window':'maximized')}>{maximized?'Restore':'Maximize'}</button>
        <button type="button" onClick={()=>setView('sidebar')} title="Return to sidebar">×</button>
      </div>
    </header>
    <div className="xray-window-body" style={{'--xray-zoom':zoom/100}}>
      <div className="xray-window-selection"><small>SELECTED TEXT</small><p>{selectedText}</p></div>
      {findOpen ? <XrayFind {...findProps} find={{...findProps.find,move:jump}}/> : <button onClick={openFind}>Find word forms in article</button>}
      {saveError && <p role="alert">{saveError}</p>}
      <SemanticXray analysis={analysis} saveAction={saveAction}/>
    </div>
  </section>,document.body)
}
