"""Offline candidate lookup; learned definitions are unverified in new contexts."""
import re
import sqlite3
from contextlib import closing
from pathlib import Path

from runtime_paths import data_file
DB = data_file('lexical_cache.sqlite3')
SEED = {
 'power': ['Ability or capacity to act.', 'Rate of energy transfer.', 'Probability of rejecting a false null hypothesis.'],
 'statistical power': ['Probability of correctly rejecting a false null hypothesis.'],
 'optimize': ['Improve efficiency or effectiveness subject to constraints.'],
 'compensator': ['An adjustable parameter or component used to counteract errors.'],
 'focus compensator': ['An adjustable optical parameter, often image plane position, used to restore focus.'],
 'yield': ['Proportion of manufactured systems meeting specifications.', 'Amount produced.', 'Return on an investment.'],
 'tolerance': ['Permitted deviation from a specified value.', 'Ability to withstand a condition.'],
 'sensitivity': ['Degree to which an output changes when an input changes.', 'True positive rate in diagnostic testing.'],
 'monte carlo': ['A method using repeated random sampling to estimate outcomes.'],
 'significant': ['Important or substantial.', 'Statistically unlikely under a specified null hypothesis at a chosen threshold.'],
 'statistical significance': ['Evidence against a null hypothesis according to a specified statistical test and threshold.'],
 'variance': ['Expected squared deviation from the mean.'],
 'bias': ['Systematic deviation from a target or true value.', 'A predisposition or preference.'],
 'model': ['A representation of a system or process.', 'A trained computational predictor.'],
 'robust': ['Able to maintain performance under variation or disturbances.'],
 'constraint': ['A restriction or condition limiting possible solutions.'],
 'convergence': ['Approach toward a limit or common value.'],
 'sample': ['A subset of a population.', 'A measurement or specimen.'],
 'mean': ['Arithmetic average.', 'Intend or signify.'],
 'field': ['A domain of study.', 'A region with a physical quantity defined at each point.', 'A location or angle in an optical field.'],
 'resolution': ['Ability to distinguish fine detail.', 'A solution to a problem.'],
 'allocate': ['Assign resources or quantities to a purpose.'],
 'parameter': ['A quantity characterizing a model or system.'],
 'estimate': ['Approximate a value using available information.'],
 'nominal': ['Specified or intended reference value.'],
 'aberration': ['Deviation from ideal optical imaging or wavefront behavior.'],
 'relay': ['An optical system transferring an image or pupil between locations.', 'A device or process transferring a signal.'],
 'standard error': ['Standard deviation of a sampling distribution of a statistic.'],
 'null hypothesis': ['A specified hypothesis tested against an alternative.'],
 'confidence interval': ['An interval constructed by a procedure with a specified long-run coverage probability.'],
}

def norm(s):
    return ' '.join(s.casefold().split())

def forms(s):
    s=norm(s); out=[s]
    if not re.fullmatch(r'[a-z]+',s): return out
    for suffix in ('ies','ing','ed','es','s'):
        if s.endswith(suffix) and len(s)>len(suffix)+2:
            stem=s[:-len(suffix)]
            out.extend([stem,stem+'e'])
            if suffix=='ies': out.append(stem+'y')
            if len(stem)>2 and stem[-1]==stem[-2]: out.append(stem[:-1])
    return list(dict.fromkeys(out))

def connect():
    c=sqlite3.connect(DB,timeout=2)
    c.execute('CREATE TABLE IF NOT EXISTS candidates (term TEXT, definition TEXT, PRIMARY KEY(term,definition))')
    return c

def lookup(selected,sentence,language="en"):
    if language != "en": return []
    keys=forms(selected); sent=norm(sentence)
    phrases=[k for k in SEED if ' ' in k and any(re.search(r'\b'+re.escape(f)+r'\b',k) for f in keys) and re.search(r'\b'+re.escape(k)+r'\b',sent)]
    result=[]
    for k in sorted(phrases,key=len,reverse=True)+keys:
        for d in SEED.get(k,[]): result.append(f'{k}: {d}')
    try:
        with closing(connect()) as c, c:
            for k in keys:
                for (d,) in c.execute('SELECT definition FROM candidates WHERE term=? ORDER BY rowid DESC LIMIT 2',(k,)):
                    result.append(f'{k} (previous AI candidate): {d}')
    except sqlite3.Error as e: print('[Lexical cache]',e,flush=True)
    return list(dict.fromkeys(result))[:5]

def learn(selected,definition,language="en"):
    # Keep the existing English lexicon untouched by multilingual output.
    if language != "en": return
    k=norm(selected)
    if not re.fullmatch(r'[a-z][a-z -]{0,79}',k) or len(k.split())>5 or len(definition)>500: return
    try:
        with closing(connect()) as c, c:
            c.execute('INSERT OR IGNORE INTO candidates VALUES (?,?)',(k,definition))
            c.execute('DELETE FROM candidates WHERE rowid NOT IN (SELECT rowid FROM candidates ORDER BY rowid DESC LIMIT 5000)')
    except sqlite3.Error as e: print('[Lexical cache]',e,flush=True)
