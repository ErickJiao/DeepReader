export default function XrayFind({query,setQuery,family,setFamily,find,onClose}) {
  return <section className="xray-find" aria-label="Find in article">
    <strong>Find in article</strong>
    <div className="xray-find-row">
      <input aria-label="Find word or phrase" placeholder="Word or phrase" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();find.move(e.shiftKey?-1:1)}}}/>
      <button type="button" title="Previous match" aria-label="Previous match" disabled={!find.count} onClick={()=>find.move(-1)}>↑</button>
      <button type="button" title="Next match" aria-label="Next match" disabled={!find.count} onClick={()=>find.move(1)}>↓</button>
      <button type="button" aria-label="Close search" title="Close search" onClick={onClose}>×</button>
    </div>
    <div className="xray-find-row xray-find-meta">
      <label><input type="checkbox" checked={family} onChange={e=>setFamily(e.target.checked)}/> Word forms (English)</label>
      <span role="status">{query.trim() ? `${find.index<0?'–':find.index+1} / ${find.count} matches` : 'Enter a term'}</span>
    </div>
    {!find.supported && <small>Highlighting is unavailable in this browser; match navigation still works.</small>}
  </section>
}
