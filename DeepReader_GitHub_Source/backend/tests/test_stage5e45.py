import asyncio, json, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import ai_service as ai
import lexical

class Tests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        ai.ANSWERS.clear(); ai.LOCK=asyncio.Lock()
        self.ctx={'selectedText':'power','sentence':'Statistical power measures detection probability.','mode':'deep'}
    async def test_language_keys(self):
        self.assertEqual(len({ai.deep_prompt('explain',dict(self.ctx,language=lang))[2] for lang in ai.LANGUAGES}),4)
    async def test_fast_expansion_and_language(self):
        calls=[]
        async def model(system,user,*args,**kwargs):
            calls.append((system,user,kwargs)); return {'done_reason':'stop','message':{'content':json.dumps({'definition':'检验发现真实效应的概率。','context_match':len(calls)>1,'needs_more_context':len(calls)==1})}}
        with patch.object(ai,'call_model',model), patch.object(ai,'learn') as learn:
            ctx=dict(self.ctx,mode='fast',language='zh-CN',paragraph='Additional relevant context.')
            self.assertEqual(await ai.answer('explain',ctx),'检验发现真实效应的概率。'); self.assertEqual(len(calls),2)
            self.assertEqual(calls[0][2]['structured'],'verify'); self.assertIn('Simplified Chinese',calls[0][0]); learn.assert_called_once_with('power','检验发现真实效应的概率。','zh-CN')
            await ai.answer('explain',ctx); self.assertEqual(len(calls),2)
    async def test_english_lexicon(self):
        with tempfile.TemporaryDirectory() as d, patch.object(lexical,'DB',Path(d)/'lex.db'):
            lexical.learn('power','English candidate'); lexical.learn('power','中文候选','zh-CN')
            self.assertIn('power (previous AI candidate): English candidate',lexical.lookup('power','power')); self.assertEqual(lexical.lookup('power','power','zh-CN'),[])
            with lexical.connect() as db: self.assertEqual(db.execute('select definition from candidates').fetchall(),[('English candidate',)])
    async def test_stream_and_cache(self):
        class Response:
            def raise_for_status(self): pass
            async def aiter_lines(self):
                for msg in [{'message':{'thinking':'hidden'}},{'message':{'content':'<thi'}},{'message':{'content':'nk>hidden</think>检'}},{'message':{'content':'验'}},{'done':True,'done_reason':'stop'}]: yield json.dumps(msg)
            async def __aenter__(self): return self
            async def __aexit__(self,*a): pass
        class Client(Response):
            def __init__(self,**kw): pass
            def stream(self,*a,**kw): return Response()
        ctx=dict(self.ctx,language='zh-CN')
        with patch.object(ai.httpx,'AsyncClient',Client):
            events=[json.loads(x) async for x in ai.stream_answer('explain',ctx)]
        self.assertEqual(events[-1],{'type':'done','answer':'检验'}); self.assertNotIn('hidden',str(events)); self.assertTrue(any(e['type']=='partial' for e in events))
        cached=[json.loads(x) async for x in ai.stream_answer('explain',ctx)]; self.assertEqual(cached,[events[-1]])
    async def test_incomplete_stream(self):
        class Client:
            def __init__(self,**kw): pass
            async def __aenter__(self): return self
            async def __aexit__(self,*a): pass
            def stream(self,*a,**kw): return self
            def raise_for_status(self): pass
            async def aiter_lines(self): yield json.dumps({'message':{'content':'Partial'}})
        with patch.object(ai.httpx,'AsyncClient',Client):
            events=[json.loads(x) async for x in ai.stream_answer('explain',self.ctx)]
        self.assertEqual(events[-1]['type'],'error'); self.assertFalse(ai.ANSWERS)
if __name__=='__main__': unittest.main()
