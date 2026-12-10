import {useState} from 'react'
export default function ImportModal({ draftTitle, setDraftTitle, draftText, setDraftText, setShowImport, importArticle, importBusy }) {
  const [busy,setBusy]=useState(false),[error,setError]=useState('')
  const [pdfFile,setPDFFile]=useState(null)
  async function readFile(file){if(!file)return;setBusy(true);setError('');setPDFFile(null);try{if(file.name.toLowerCase().endsWith('.pdf')){if(file.size>20*1024*1024)throw new Error('PDF exceeds 20 MB');setPDFFile(file);setDraftText('')}else{const text=await file.text();if(!text.trim())throw new Error('Empty file');if(text.length>1000000)throw new Error('Article too long');setDraftText(text)}setDraftTitle(file.name.replace(/\.[^.]+$/,''))}catch(e){setError(e.message)}finally{setBusy(false)}}
  return (
<div className="modal-overlay">

          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-label="Import Article"
          >

            <h2>Import Article</h2>
            <input type="file" accept=".pdf,.txt" disabled={busy || importBusy} onChange={e=>readFile(e.target.files[0])}/>{busy&&<p>Extracting text...</p>}{error&&<p role="alert">{error}</p>}

            <input
              placeholder="Article title"
              value={draftTitle}
              onChange={(e) =>
                setDraftTitle(e.target.value)
              }
            />

            {pdfFile ? <p>Original PDF will be saved without converting its layout.</p> : <textarea
              placeholder="Paste your reading material here..."
              value={draftText}
              onChange={(e) =>
                setDraftText(e.target.value)
              }
            />}

            <div className="modal-actions">

              <button
                onClick={() => setShowImport(false)}
              >
                Cancel
              </button>

              <button
                className="primary-button"
                onClick={()=>importArticle(pdfFile)}
                disabled={busy || importBusy || (!pdfFile && !draftText.trim())}
              >
                Import
              </button>

            </div>

          </div>

        </div>
  )
}
