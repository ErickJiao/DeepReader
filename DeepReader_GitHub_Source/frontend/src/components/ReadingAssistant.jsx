import AIAnswer from './AIAnswer'
import SemanticXray from './SemanticXray'
import XrayFind from './XrayFind'
import XrayWindow from './XrayWindow'

export default function ReadingAssistant({ provider, language, setLanguage, streamPhase, mode, setMode, selectedText, context, loading, saving, saved, savedIds, error, explanation, paraphrase, xray, xrayView, setXrayView, findOpen, openFind, findProps, handleAI, cancelAI, handleSaveNote, clearSelection }) {
  const saveAction = kind => <button className="secondary-button" type="button" disabled={saving || Boolean(loading) || savedIds?.[kind]!=null} onClick={()=>handleSaveNote(kind)}>{savedIds?.[kind]!=null?'Saved to Notes':saving?'Saving…':'Save to Notes'}</button>
  return (
<aside className="assistant-panel">

          <div className="assistant-header" style={{position:'sticky',top:0,zIndex:5,background:'#f7f7f7'}}>
            <button type="button" role="switch" aria-checked={mode === 'deep'} aria-label="Deep Thinking" disabled={Boolean(loading) || saving} onClick={() => setMode(mode === 'deep' ? 'fast' : 'deep')} style={{display:'flex',alignItems:'center',gap:8,marginBottom:12,border:0,background:'transparent',cursor:'pointer',padding:0,color:'#333'}}>
              <span>{mode === 'deep' ? 'Deep Thinking' : 'Fast'}</span>
              <span aria-hidden="true" style={{width:44,height:24,borderRadius:12,background:mode === 'deep' ? '#9333ea' : '#999',position:'relative'}}><span style={{position:'absolute',top:3,left:mode === 'deep' ? 23 : 3,width:18,height:18,borderRadius:'50%',background:'#fff'}} /></span>
            </button>

            <h2>Reading Assistant</h2>
            <label style={{display:'flex',alignItems:'center',gap:8,margin:'8px 0',fontSize:13}}>
              AI Language
              <select value={language} onChange={e=>setLanguage(e.target.value)} disabled={Boolean(loading) || saving}>
                <option value="en">English</option><option value="zh-CN">简体中文</option><option value="zh-TW">繁體中文</option><option value="ja">日本語</option>
              </select>
            </label>

            <span className="model-label">
              {provider ? `${provider.provider === 'ollama' ? 'Local AI' : provider.provider} · ${provider.model}` : 'AI · Set up in AI Settings'}
            </span>

          </div>

          {!selectedText ? (

            <div className="empty-state">

              <h3>Explore your reading</h3>

              <p>
                Select a word, phrase, or sentence
                in the article to get a contextual
                explanation.
              </p>

            </div>

          ) : (

            <div className="selection-card">

              <span className="eyebrow">
                SELECTED TEXT
              </span>

              <h3>{selectedText}</h3>

              {context && (

                <div className="context-preview">

                  <span className="eyebrow">
                    ORIGINAL CONTEXT
                  </span>

                  <p>{context.sentence}</p>

                </div>

              )}

              <button
                className="primary-button"
                onClick={() => handleAI('explain')}
                disabled={Boolean(loading) || saving}
              >
                {loading === 'explain'
                  ? 'Generating explanation...'
                  : 'Explain in Context'}
              </button>

              <button
                className="secondary-button"
                onClick={() => handleAI('paraphrase')}
                disabled={Boolean(loading) || saving}
              >
                {loading === 'paraphrase'
                  ? 'Paraphrasing...'
                  : 'Paraphrase'}
              </button>

              <button className="secondary-button" onClick={() => handleAI('xray')} disabled={Boolean(loading) || saving}>
                {loading === 'xray' ? 'Analyzing structure…' : 'Semantic X-ray'}
              </button>

              {findOpen ? <XrayFind {...findProps} /> : <button className="secondary-button" onClick={openFind}>Find word forms in article</button>}

              {loading && (

                <div
                  className="loading-state"
                  role="status"
                >

                  <span className="spinner" />

                  <p>
                    {streamPhase === 'thinking' ? 'Deep Thinking…' : streamPhase === 'writing' ? 'Writing answer…' : 'Analyzing your selected text...'}
                  </p>
                  {loading !== 'preparing' && <button type="button" className="secondary-button" onClick={cancelAI}>Cancel generation</button>}

                </div>

              )}

              {error && (

                <div
                  className="error-message"
                  role="alert"
                >
                  {error}
                </div>

              )}

              {explanation && (

                <div className="ai-result">

                  <span className="eyebrow">
                    CONTEXTUAL EXPLANATION
                  </span>

                  <AIAnswer text={explanation}/>

                  <button
                    className={
                      saved
                        ? 'saved-button'
                        : 'secondary-button'
                    }
                    onClick={()=>handleSaveNote()}
                    disabled={
                      saving ||
                      saved ||
                      Boolean(loading)
                    }
                  >

                    {saving
                      ? 'Saving...'
                      : saved
                        ? 'Saved to Notes'
                        : 'Save to Notes'}

                  </button>

                  {saved && (

                    <p
                      className="save-feedback"
                      role="status"
                    >
                      Your contextual note has been saved.
                    </p>

                  )}

                </div>

              )}

              {paraphrase && (

                <div className="ai-result">

                  <span className="eyebrow">
                    SIMPLIFIED VERSION
                  </span>

                  <AIAnswer text={paraphrase}/>
                  {saveAction("paraphrase")}

                </div>

              )}

              {xray && (xrayView === 'sidebar' ? <SemanticXray analysis={xray} saveAction={saveAction("xray")} onWindow={()=>setXrayView('window')} onMaximize={()=>setXrayView('maximized')} /> : <>
                <button className="secondary-button" onClick={()=>setXrayView('sidebar')}>Return X-ray to sidebar</button>
                <XrayWindow saveAction={saveAction("xray")} saveError={error} view={xrayView} setView={setXrayView} selectedText={selectedText} analysis={xray} findOpen={findOpen} openFind={openFind} findProps={findProps}/>
              </>)}

              <button
                className="clear-button"
                onClick={clearSelection}
              >
                Clear Selection
              </button>

            </div>

          )}

        </aside>
  )
}
