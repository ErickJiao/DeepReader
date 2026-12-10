import AIAnswer from './AIAnswer'
import { useState } from 'react'
import SemanticXray from './SemanticXray'

const kinds = {explain:'Explanation', paraphrase:'Paraphrase', xray:'Semantic X-ray'}
const languages = {en:'English', 'zh-CN':'简体中文', 'zh-TW':'繁體中文', ja:'日本語', unknown:'Unspecified (legacy)'}

function Answer({note}) {
  return note.kind==='xray' && note.analysis ? <SemanticXray analysis={note.analysis}/> : <div className="note-explanation"><span className="eyebrow">{kinds[note.kind] || 'Explanation'}</span><AIAnswer text={note.explanation}/></div>
}

export default function NotesPanel({setShowNotes, search, setSearch, notesLoading, notesError, notes, allNotes, deletingId, handleDeleteNote, formatDate}) {
  const [kind,setKind]=useState('all'), [language,setLanguage]=useState('all'), [article,setArticle]=useState('all')
  const visible=notes.filter(n=>(kind==='all'||(n.kind||'explain')===kind)&&(language==='all'||(n.language||'unknown')===language)&&(article==='all'||n.article_title===article))
  return <div className="modal-overlay"><div className="notes-modal smart-notebook" role="dialog" aria-modal="true" aria-label="Smart Notebook">
    <div className="notes-header"><div><h2>Smart Notebook</h2><p>Browse saved explanations, paraphrases and X-ray analyses.</p></div><button className="close-button" onClick={()=>setShowNotes(false)} aria-label="Close notes">×</button></div>
      <div className="notes-search"><input type="search" placeholder="Search words, articles, or explanations..." value={search} onChange={e=>setSearch(e.target.value)} autoFocus/></div>
      <div className="notebook-controls">
        <label>Type <select value={kind} onChange={e=>setKind(e.target.value)}><option value="all">All types</option>{Object.entries(kinds).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Language <select value={language} onChange={e=>setLanguage(e.target.value)}><option value="all">All languages</option>{Object.entries(languages).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
        <label>Article <select value={article} onChange={e=>setArticle(e.target.value)}><option value="all">All articles</option>{[...new Set(allNotes.map(n=>n.article_title))].sort().map(t=><option key={t} value={t}>{t||'(Untitled)'}</option>)}</select></label>
      </div>
      <div className="notes-summary">{notesLoading?'Loading notes...':`${visible.length} notes`}</div>
      {notesError&&<div className="error-message" role="alert">{notesError}</div>}
      <div className="notes-list">{!notesLoading&&!notesError&&!visible.length&&<div className="notes-empty"><h3>No matching notes</h3><p>Save a result while reading or change the filters.</p></div>}
      {visible.map(note=><div className="note-item" key={note.id}>
        <div className="note-top"><div><h3>{note.selected_text}</h3><p className="note-article">{note.article_title}</p><small>{kinds[note.kind]||'Explanation'} · {languages[note.language]||languages.unknown}</small></div><button className="delete-button" onClick={()=>handleDeleteNote(note.id)} disabled={deletingId!==null}>{deletingId===note.id?'Deleting…':'Delete'}</button></div>
        <div className="note-context"><span className="eyebrow">ORIGINAL CONTEXT</span><p>{note.sentence}</p></div><Answer note={note}/>
        {note.paragraph&&note.paragraph!==note.sentence&&<details className="note-paragraph"><summary>View full paragraph</summary><p>{note.paragraph}</p></details>}
        <div className="note-date">Saved {formatDate(note.created_at)}</div>
      </div>)}</div>
  </div></div>
}
