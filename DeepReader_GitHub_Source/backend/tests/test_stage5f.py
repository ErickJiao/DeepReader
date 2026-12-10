import asyncio
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import ai_service as ai
import semantic_xray as sx

class SemanticXrayTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        ai.ANSWERS.clear(); ai.ARTICLES.clear(); ai.LOCK=asyncio.Lock()
        self.ctx={'selectedText':'agency','sentence':'Agency permits independent action.', 'paragraph':'Agency permits independent action. Institutions constrain choices.', 'mode':'deep','language':'en'}
        self.answer={'meaning':'Capacity to act.', 'role':'Definition', 'connections':'Contrast with institutions.', 'uncertainty':'', 'evidence':[{'quote':'Institutions constrain choices.', 'interpretation':'Describes a constraint.'}]}
    def response(self, obj=None, reason='stop'):
        return {'done_reason':reason,'message':{'content':json.dumps(self.answer if obj is None else obj)}}
    async def test_cache_language_and_lexical_isolation(self):
        calls=[]
        async def model(*args, **kwargs):
            calls.append((args,kwargs)); return self.response()
        with patch.object(ai,'call_model',model), patch.object(ai,'learn') as learn, patch.object(ai,'lookup') as lookup:
            result=await sx.analyze(self.ctx)
            self.assertEqual(result['evidence'][0]['source'],'Containing paragraph')
            self.assertEqual(await sx.analyze(self.ctx),result)
            self.assertEqual(len(calls),1)
            for language in ['zh-CN','zh-TW','ja']:
                await sx.analyze(dict(self.ctx,language=language))
            self.assertEqual(len(calls),4)
            self.assertEqual(calls[0][1]['structured'],sx.SCHEMA)
            self.assertIn('Japanese',calls[-1][0][0])
            learn.assert_not_called(); lookup.assert_not_called()
    async def test_unsupported_and_duplicate_quotes(self):
        _,_,sources,_=sx.build_prompt(self.ctx)
        item=self.answer['evidence'][0]
        result=sx.validate(self.response(dict(self.answer,evidence=[item,item,{'quote':'Invented quote','interpretation':'Unsupported'}])),sources)
        self.assertEqual(len(result['evidence']),1); self.assertEqual(result['omittedEvidence'],2)
    async def test_malformed_and_truncated_not_cached(self):
        for data in [self.response(reason='length'), self.response({'meaning':'Incomplete'})]:
            with patch.object(ai,'call_model',return_value=data):
                with self.assertRaises(ValueError): await sx.analyze(self.ctx)
                self.assertFalse(ai.ANSWERS)
    async def test_expired_article(self):
        with self.assertRaises(KeyError): await sx.analyze(dict(self.ctx,articleId='expired'))
    async def test_prompt_budget_and_original_language(self):
        ctx=dict(self.ctx,paragraph='日本語の文章。'*400,previousParagraph='x'*5000,language='ja')
        system,user,sources,key=sx.build_prompt(ctx)
        self.assertLessEqual(len((system+user).encode()),3900)
        self.assertEqual(sources[0]['text'],'agency')
        self.assertIn('Japanese',system)
        with self.assertRaises(ValueError): sx.build_prompt(dict(ctx,selectedText='語'*1000))
    async def test_schema_passed_to_ollama(self):
        payloads=[]
        outer=self
        class Client:
            def __init__(self,**kwargs): pass
            async def __aenter__(self): return self
            async def __aexit__(self,*args): pass
            async def post(self,url,json): payloads.append(json); return self
            def raise_for_status(self): pass
            def json(self): return outer.response()
        with patch.object(ai.httpx,'AsyncClient',Client):
            await sx.analyze(self.ctx)
            await ai.call_model('test','test',structured='verify')
        self.assertEqual(payloads[0]['format'],sx.SCHEMA)
        self.assertFalse(payloads[0]['think']); self.assertFalse(payloads[0]['stream'])
        self.assertIn('context_match',payloads[1]['format']['properties'])

if __name__=='__main__': unittest.main()
