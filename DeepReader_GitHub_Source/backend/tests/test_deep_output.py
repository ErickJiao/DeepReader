import sys, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import ai_service as ai

class DeepOutputTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.ctx={'selectedText':'Problem','sentence':'Problem Set 6: Final Exam Practice','paragraphIndex':0,'language':'zh-CN','mode':'deep'}
    def test_language_and_length_in_system_with_article(self):
        key,_=ai.register_article('Exam practice','Problem Set 6: Final Exam Practice')
        system,user,_=ai.deep_prompt('explain',dict(self.ctx,articleId=key))
        self.assertIn('Write the final answer in Simplified Chinese',system)
        self.assertIn('1–3 sentences',system)
        self.assertIn('Article reference:',system)
        self.assertLessEqual(len((system+user).encode()),3900)
    def test_paraphrase_instruction(self):
        system,_,_=ai.deep_prompt('paraphrase',self.ctx)
        self.assertIn('Do not add a commentary or explanation',system)
    def test_language_guard(self):
        with self.assertRaisesRegex(ValueError,'selected AI language'):
            ai.validate_deep_language('The word refers to an exercise that requires a solution.',self.ctx)
        self.assertEqual(ai.validate_deep_language('Problem Set 指习题集。',self.ctx),'Problem Set 指习题集。')
    async def test_wrong_language_not_cached(self):
        ai.ANSWERS.clear()
        with patch.object(ai,'generate_response',return_value='The word refers to an exercise that requires a solution.'):
            with self.assertRaisesRegex(ValueError,'selected AI language'):
                await ai.answer('explain',self.ctx)
        self.assertFalse(ai.ANSWERS)
