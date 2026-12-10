import AISettings from './components/AISettings'
import { getAISettings } from './api'
import UsagePanel from './components/UsagePanel'
import NotesPanel from './components/NotesPanel'
import ImportModal from './components/ImportModal'
import ReadingAssistant from './components/ReadingAssistant'

import FloatingToolbar from './components/FloatingToolbar'
import PDFWorkspace from './components/PDFWorkspace'
import ReadingWorkspace from './components/ReadingWorkspace'
import { useSelection } from './hooks/useSelection'
import { useState, useEffect, useMemo, useRef } from 'react'
import { cacheArticle, prepareArticle, saveArticle, getArticle, savePDF } from './api'
import ArticleLibrary from './components/ArticleLibrary'
import { useAI } from './hooks/useAI'
import { useNotes } from './hooks/useNotes'
import { useXrayFind } from './hooks/useXrayFind'

import { buildContext } from './contextUtils'
import { locateNotes, readAnchors } from './highlights'
import './App.css'

const sampleText = `In sociology, the concept of agency refers to the capacity of individuals to act independently and make their own choices.

Social structures, on the other hand, shape and constrain individual behavior through institutions, norms, and social relationships.

The relationship between structure and agency remains a central debate in social theory.

Understanding this relationship requires examining how individuals navigate social expectations while maintaining their ability to make meaningful decisions.`

function App() {
  const [settingsOpen,setSettingsOpen]=useState(false)
  const [provider,setProvider]=useState(null)
  const [firstSetup,setFirstSetup]=useState(false)
  const needsSetup=!provider?.configured || (provider.provider!=='ollama'&&!provider.has_key)
  function openSettings(){setFirstSetup(needsSetup);setSettingsOpen(true)}
  useEffect(()=>{let active=true;getAISettings().then(v=>{if(active){setProvider(v);if(!v.configured && localStorage.getItem('dr-ai-setup-skipped')!=='1'){setFirstSetup(true);setSettingsOpen(true)}}}).catch(()=>{});return()=>{active=false}},[])
  const cloud=provider&&provider.provider!=='ollama'
  function appliedProvider(v){setProvider(v);setSettingsOpen(false);setFirstSetup(false);localStorage.removeItem('dr-ai-setup-skipped');resetAI();resetNoteSelection();setPreparation(null);setXrayView('sidebar')}
  // Article state

  const [articleTitle, setArticleTitle] = useState(
    'Agency and Social Structure'
  )

  const [article, setArticle] = useState(sampleText)
  const [libraryOpen,setLibraryOpen]=useState(false)
  const [activeId,setActiveId]=useState(null)
  const [isPDF,setIsPDF]=useState(false)
  const [pdfText,setPDFText]=useState('')
  const [pdfPosition,setPDFPosition]=useState(null)
  const [libraryError,setLibraryError]=useState('')
  const [importBusy,setImportBusy]=useState(false)
  const articleOpened = useRef(false)
  useEffect(()=>{let cancelled=false;const id=localStorage.getItem('dr-active-article');if(id)getArticle(id).then(a=>{if(!cancelled&&!articleOpened.current)openArticle(a)}).catch(e=>{if(!cancelled)setLibraryError(e.message)});return()=>{cancelled=true}},[])
  useEffect(()=>{if(!activeId)return;const key='dr-scroll-'+activeId;const y=Number(localStorage.getItem(key)||0);const frame=requestAnimationFrame(()=>window.scrollTo(0,y));const save=()=>localStorage.setItem(key,String(window.scrollY));window.addEventListener('scroll',save,{passive:true});return()=>{cancelAnimationFrame(frame);window.removeEventListener('scroll',save)}},[activeId])
  function openArticle(a){articleOpened.current=true;clearSelection();setPDFText('');setArticleTitle(a.title);setArticle(a.text);setIsPDF(Boolean(a.is_pdf));setActiveId(a.id);localStorage.setItem('dr-active-article',a.id);setLibraryOpen(false)}
  function removeArticle(id){if(id===activeId){articleOpened.current=true;clearSelection();setActiveId(null);setIsPDF(false);localStorage.removeItem('dr-active-article');setArticleTitle('Agency and Social Structure');setArticle(sampleText);window.scrollTo(0,0)}}

  const articleSession = useMemo(() => ({title: articleTitle, text: isPDF ? pdfText : article, promise: null}), [articleTitle, article, isPDF, pdfText])
  const [preparation, setPreparation] = useState(null)
  const prep = preparation?.session === articleSession ? preparation : null
  const preparing = preparation?.status === 'preparing'
  async function prepareAI() {
    if (needsSetup){openSettings();return}
    if (!articleSession.text.trim() || preparing || loading) return
    setPreparation({session:articleSession,status:'preparing'})
    try {
      const result = await prepareArticle(articleSession.title, articleSession.text)
      articleSession.promise = Promise.resolve(result)
      setPreparation({session:articleSession,status:'prepared',mode:result.mode})
    } catch (err) {
      setPreparation({session:articleSession,status:'failed',error:err.message})
    }
  }

  // Selection state

  const [selectedText, setSelectedText] = useState('')
  const [context, setContext] = useState(null)
  const [findOpen,setFindOpen] = useState(false)
  const [findQuery,setFindQuery] = useState('')
  const [findFamily,setFindFamily] = useState(true)
  const [xrayView,setXrayView] = useState('sidebar')
  const xrayFind = useXrayFind({query:findOpen?findQuery:'',family:findFamily,isPDF,articleKey:activeId,text:articleSession.text})
  function resetXrayFind(){setFindOpen(false);setFindQuery('');setXrayView('sidebar')}
  function openXrayFind(){setFindQuery(selectedText.trim());setFindOpen(true)}
  const [mode, setMode] = useState('fast')
  const [language, setLanguage] = useState(() => { try { const value = localStorage.getItem('dr-ai-language'); return ['en','zh-CN','zh-TW','ja'].includes(value) ? value : 'en' } catch { return 'en' } })
  function changeLanguage(value) { resetAI(); setXrayView('sidebar'); resetNoteSelection(); setLanguage(value); try { localStorage.setItem('dr-ai-language',value) } catch { /* storage unavailable */ } }

  // Import state

  const [showImport, setShowImport] = useState(false)
  const [draftTitle, setDraftTitle] = useState('')
  const [draftText, setDraftText] = useState('')

  const { setXray, setParaphrase, setExplanation, explanation, paraphrase, xray, loading, streamPhase, error, setError, resetAI, cancelAI, handleAI: runAI } = useAI()
  const { savedIds, allNotes, highlightError, setSavedId, showNotes, setShowNotes, notes, search, setSearch, notesLoading, notesError, saving, saved, deletingId, resetSaved, resetNoteSelection, handleSaveNote: saveCurrentNote, openNotes: showNotesModal, handleDeleteNote, formatDate } = useNotes()

  const { position: textPosition, handleSelection, hideToolbar: hideTextToolbar, clearSelection: clearNativeSelection } = useSelection({
    article, articleTitle,
    onSelectionChange: (result) => {
      resetAI()
      resetXrayFind()
      resetNoteSelection()
      setSelectedText(result.selectedText)
      setContext(result)
    },
  })

  const position = isPDF ? pdfPosition : textPosition
  function hideToolbar(){hideTextToolbar();setPDFPosition(null)}
  useEffect(()=>{const hide=()=>setPDFPosition(null);window.addEventListener('scroll',hide,true);window.addEventListener('resize',hide);return()=>{window.removeEventListener('scroll',hide,true);window.removeEventListener('resize',hide)}},[])
  function clearSelection() {
    setPDFPosition(null)
    resetXrayFind()
    resetAI()
    resetNoteSelection()
    clearNativeSelection()
    setSelectedText('')
    setContext(null)
  }

  useEffect(()=>{
    if(!isPDF)return
    const escape=e=>{if(e.key==='Escape')clearSelection()}
    window.addEventListener('keydown',escape)
    return()=>window.removeEventListener('keydown',escape)
  },[isPDF])
  useEffect(()=>{
    if(isPDF && saved)globalThis.CSS?.highlights?.delete('deep-reader-selection')
  },[isPDF,saved])

  function handleAI(action) { if (preparing || settingsOpen) return; if(needsSetup){hideToolbar();openSettings();return;} if(action==='xray' && context && !loading && !saving) openXrayFind(); return runAI(action, context ? {...context, mode, language} : null, saving, hideToolbar, resetSaved, articleSession) }
  function handleSaveNote(kind = 'explain') {
    if (loading || preparing) return
    const content = kind === 'xray' ? xray?.meaning : kind === 'paraphrase' ? paraphrase : explanation
    return saveCurrentNote(context, content, setError, isPDF ? pdfText : article, kind, language, kind === 'xray' ? xray : null)
  }
  function restoreNote(note) {
    if (note.kind === 'xray' && note.analysis) setXray(note.analysis)
    else if (note.kind === 'paraphrase') setParaphrase(note.explanation)
    else setExplanation(note.explanation)
    setSavedId(note.id, note.kind || 'explain')
  }
  function openNotes() { hideToolbar(); showNotesModal() }

  const highlights = locateNotes(allNotes, articleTitle, article, readAnchors())
  function openHighlight(range) {
    const { note, index, start } = range
    clearSelection()
    setSelectedText(note.selected_text)
    const paragraphs = article.split(/\n\s*\n/)
    const anchor = range.anchor || {index,start,endIndex:index,end:range.end}
    setContext(buildContext(paragraphs,articleTitle,anchor.index,anchor.start,anchor.endIndex,anchor.end))
    restoreNote(note)
  }

  // Import article

  async function importArticle(pdfFile) {
    if ((!pdfFile && !draftText.trim()) || importBusy) return
    setImportBusy(true);setLibraryError('')
    try {const a=pdfFile ? await savePDF(pdfFile,draftTitle.trim()||pdfFile.name) : await saveArticle(draftTitle.trim()||'Untitled Article',draftText.trim());openArticle(a);setShowImport(false);setDraftTitle('');setDraftText('')}
    catch(e){setLibraryError(e.message)}finally{setImportBusy(false)}
  }

  return (
    <div className="app">

      {/* Navigation */}

      <header className="navbar">

        <div className="brand">
          Deep Reader
        </div>

        <div className="nav-actions">
          <span role="status" title={prep?.error || 'Article indexed locally. Model warm-up is shared; residency may expire after inactivity.'}>
            {needsSetup ? 'AI setup required' : cloud ? 'Cloud API · No warm-up needed' : preparing ? 'Preparing AI…' : prep?.status === 'prepared' ? 'Model warm-up completed' : prep?.status === 'failed' ? 'Preparation failed' : 'AI not prepared'}
          </span>
          <button disabled={(!needsSetup && cloud) || preparing || !!loading || !articleSession.text.trim()} onClick={prepareAI}>
            {needsSetup ? 'Set up AI' : prep?.status === 'prepared' ? 'Prepare Again' : prep?.status === 'failed' ? 'Retry Prepare AI' : 'Prepare AI'}
          </button>

          <button
            onClick={() => { hideToolbar(); setShowImport(true) }}
          >
            Import Article
          </button>

          <button onClick={()=>{hideToolbar();setLibraryOpen(true)}}>Library</button>
          <button disabled={preparing || !!loading || saving} onClick={()=>{hideToolbar();openSettings()}}>AI Settings</button>
          <UsagePanel />
          <button onClick={openNotes}>
            My Notes
          </button>

        </div>
      </header>

      {/* Reading Workspace */}

      {libraryError&&<p role="alert">{libraryError}</p>}
      {libraryOpen&&<ArticleLibrary onClose={()=>setLibraryOpen(false)} onOpen={openArticle} onDelete={removeArticle}/>}
      <main className="workspace">

        {isPDF ? <PDFWorkspace key={activeId} id={activeId} title={articleTitle} notes={allNotes} onText={setPDFText} onClear={clearSelection} onSelection={(result,pos)=>{resetAI();resetXrayFind();resetNoteSelection();setSelectedText(result.selectedText);setContext(result);setPDFPosition(pos)}} onHighlight={(note,result)=>{clearSelection();setSelectedText(note.selected_text);setContext(result);restoreNote(note)}}/> : <ReadingWorkspace articleTitle={articleTitle} article={article} onSelection={handleSelection} highlights={highlights} onHighlight={openHighlight} highlightError={highlightError} />}

        {/* Reading Assistant */}

        {<ReadingAssistant provider={needsSetup?null:provider} language={language} setLanguage={changeLanguage} streamPhase={streamPhase} mode={mode} setMode={setMode} selectedText={selectedText} context={context} loading={preparing ? 'preparing' : loading} saving={saving} saved={saved} savedIds={savedIds} error={error} explanation={explanation} paraphrase={paraphrase} xray={xray} xrayView={xrayView} setXrayView={setXrayView} findOpen={findOpen} openFind={openXrayFind} findProps={{query:findQuery,setQuery:setFindQuery,family:findFamily,setFamily:setFindFamily,find:xrayFind,onClose:()=>setFindOpen(false)}} handleAI={handleAI} cancelAI={cancelAI} handleSaveNote={handleSaveNote} clearSelection={clearSelection} />}
      </main>

      {settingsOpen&&<AISettings firstSetup={firstSetup} onClose={()=>{if(firstSetup)localStorage.setItem('dr-ai-setup-skipped','1');setSettingsOpen(false)}} onSave={appliedProvider}/>}
      {/* Import Modal */}

      {showImport && (

        <ImportModal draftTitle={draftTitle} setDraftTitle={setDraftTitle} draftText={draftText} setDraftText={setDraftText} setShowImport={setShowImport} importArticle={importArticle} importBusy={importBusy} />
      )}

      {/* Notes Modal */}

      {showNotes && (

        <NotesPanel setShowNotes={setShowNotes} search={search} setSearch={setSearch} notesLoading={notesLoading} notesError={notesError} notes={notes} deletingId={deletingId} handleDeleteNote={handleDeleteNote} formatDate={formatDate} allNotes={allNotes} />
      )}

      {position && selectedText && !showImport && !showNotes && !libraryOpen && !settingsOpen && (
        <FloatingToolbar position={position} loading={preparing || loading || saving}
          onExplain={() => handleAI('explain')}
          onParaphrase={() => handleAI('paraphrase')}
          onXray={() => handleAI('xray')}
          onClose={hideToolbar} />
      )}
    </div>
  )
}

export default App
