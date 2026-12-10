"""Standalone benchmark; run with backend idle. Does not alter app settings."""
import asyncio,json,time,random
from pathlib import Path
import httpx
from ai_service import SYSTEM, MODEL_NAME, OLLAMA_URL

async def main():
    word=input('Selected word [significant]: ').strip() or 'significant'
    sentence=input('Containing sentence [The difference is statistically significant.]: ').strip() or 'The difference is statistically significant.'
    context=input('Additional context (paste one paragraph): ').strip() or sentence
    cases=[('A',context,True),('B',sentence,True),('C',sentence,False),('D','',False),('E',context,False)]
    rows=[]
    async with httpx.AsyncClient(timeout=180) as c:
        for repeat in range(3):
            order=cases.copy();random.Random(42+repeat).shuffle(order)
            for label,ctx,think in order:
                payload=dict(model=MODEL_NAME,messages=[dict(role='system',content=SYSTEM),dict(role='user',content=f'Action: explain\nExact selection:\n{word}\nContext:\n{ctx}')],stream=False,think=think,keep_alive='15m',options=dict(temperature=.6,num_predict=4096,num_ctx=8192))
                start=time.monotonic()
                try:
                    r=await c.post(OLLAMA_URL,json=payload);r.raise_for_status();d=r.json();m=d.get('message',{});row=dict(case=label,repeat=repeat+1,think=think,wall_seconds=round(time.monotonic()-start,3),answer=m.get('content'),thinking_chars=len(m.get('thinking') or ''),**{k:d.get(k) for k in ('load_duration','prompt_eval_duration','eval_duration','total_duration','prompt_eval_count','eval_count','done_reason')})
                except Exception as e: row=dict(case=label,repeat=repeat+1,error=str(e),wall_seconds=round(time.monotonic()-start,3))
                rows.append(row);print(json.dumps(row,ensure_ascii=False),flush=True);Path('benchmark_results.json').write_text(json.dumps(rows,ensure_ascii=False,indent=2),encoding='utf-8')
if __name__=='__main__': asyncio.run(main())
