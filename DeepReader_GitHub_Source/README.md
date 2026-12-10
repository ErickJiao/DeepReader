# DeepReader

A context-aware AI reading companion for academic readers and language learners. Developed as an individual CSC 211 Human–Computer Interaction project at the University of Rochester.

## Features

- Read imported PDF documents in their original layout and import text articles.
- Select words, phrases or sentences for contextual explanations and paraphrasing.
- Fast structured responses and Deep Thinking streamed responses with Markdown formatting.
- Semantic X-ray with source evidence, document-wide word-form highlighting and an expandable window.
- Smart Notebook for saving, searching and revisiting explanations.
- English, Simplified Chinese, Traditional Chinese and Japanese AI output.
- Local Ollama or user-provided cloud API credentials (including Groq, OpenAI, Anthropic and Gemini).

## Windows desktop build

Build prerequisites: 64-bit Windows, Python 3, Node.js 22.12+ and npm, and an internet connection to install dependencies. The lightweight application uses Microsoft Edge WebView2.

From the repository root in Command Prompt:

```cmd
Build-DeepReader-Lightweight.cmd -SingleFile -Launch
```

The resulting executable is `desktop/release-lightweight/DeepReader_Lightweight.exe`. End users of the bundled executable do not need Python or Node.js installed. WebView2 is required. For local inference, install Ollama separately and download a compatible model; cloud inference requires a supported provider account and API key.

## Architecture

React/Vite and PDF.js provide the reading interface. A Python/FastAPI backend manages contextual analysis, provider adapters, streaming and persistence. SQLite stores local data. PyWebView and PyInstaller provide the Windows desktop distribution. An alternative Electron build is retained in the source.

## Privacy

Cloud inference sends selected text and relevant context to the configured provider and may incur charges. Local inference uses a separately installed Ollama service. API keys should never be committed to the repository. Desktop user data is kept separately from the executable.

## Status

Windows release candidate; the portable binary is built locally. A formal installer and clean-machine distribution testing are not yet complete.
