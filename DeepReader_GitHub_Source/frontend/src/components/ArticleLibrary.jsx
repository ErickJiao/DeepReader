import {useEffect,useState} from 'react'
import {listArticles,getArticle,renameArticle,deleteArticle} from '../api'
export default function ArticleLibrary({onClose,onOpen,onDelete}) {
 const [items,setItems]=useState([]),[query,setQuery]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(true)
 async function run(fn){setBusy(true);setError('');try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}}
 const refresh=async()=>setItems(await listArticles())
 useEffect(()=>{run(refresh)},[])
 return <div className="modal-overlay"><div className="modal" role="dialog" aria-modal="true" aria-label="Article library"><h2>Article Library</h2><input placeholder="Search articles" value={query} onChange={e=>setQuery(e.target.value)}/>{error&&<p role="alert">{error}</p>}{busy&&<p>Loading...</p>}<div style={{maxHeight:'50vh',overflowY:'auto'}}>{items.filter(a=>a.label.toLowerCase().includes(query.toLowerCase())).map(a=><div key={a.id} style={{borderBottom:'1px solid #ddd',padding:'12px 0'}}><strong>{a.label}</strong><div className="modal-actions"><button disabled={busy} onClick={()=>run(async()=>onOpen(await getArticle(a.id)))}>Open</button><button disabled={busy} onClick={()=>{const name=window.prompt('Library name',a.label);if(name?.trim())run(async()=>{await renameArticle(a.id,name.trim());await refresh()})}}>Rename</button><button disabled={busy} onClick={()=>{if(window.confirm('Delete article? Saved notes will remain.'))run(async()=>{await deleteArticle(a.id);onDelete(a.id);await refresh()})}}>Delete</button></div></div>)}</div>{!busy&&!items.length&&<p>No saved articles.</p>}<div className="modal-actions"><button onClick={onClose}>Close</button></div></div></div>
}
