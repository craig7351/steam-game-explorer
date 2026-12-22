import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import library


class LibraryTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.enterContext(patch.object(library, 'ENV', root/'.env'))
        self.enterContext(patch.object(library, 'OUT', root/'results'))
        self.get = self.enterContext(patch.object(library.httpx,'get'))
        self.get.return_value.status_code = 200
        self.creds = ('1'*17, 'a'*32)

    def reply(self, games, count):
        self.get.return_value.json.return_value = dict(response=dict(games=games, game_count=count))

    def test_full(self):
        games = [dict(appid=i+1, name='game',playtime_forever=i) for i in range(1200)]
        games.append(dict(appid=1201))
        self.reply(games,1201)
        stats,rows = library.audit(*self.creds,True)
        self.assertEqual(len(rows),1201)
        for k in ('zero_minutes','missing_minutes','missing_names'):
            self.assertEqual(stats[k],1)
        self.assertEqual(library.config(),self.creds)
        for p in library.OUT.iterdir():
            text = p.read_text('utf8')
            if p.suffix == '.json':
                json.loads(text)
            for v in self.creds:
                self.assertNotIn(v,text)
        self.assertNotIn(self.creds[1],str(self.get.call_args.kwargs['params']))

    def test_invalid(self):
        for games,n in [([],1),([dict(appid=1)]*2,2),([dict(appid=1)],2)]:
            self.reply(games,n)
            with self.assertRaises(library.Problem):
                library.audit(*self.creds,True)
        self.assertFalse(library.ENV.exists())

    def test_once(self):
        self.reply([dict(appid=1)],1)
        library.audit(*self.creds)
        self.assertFalse(library.ENV.exists())

    def test_family(self):
        library.OUT.mkdir()
        snapshot = dict(account=library.hashlib.sha256(self.creds[0].encode()).hexdigest(),
                        included=2, date='2026-12-22', rows=[dict(app=1,name='A'),dict(app=2,name='B')])
        library.write(library.OUT/'family.json',json.dumps(snapshot))
        self.reply([dict(appid=1,name='A',playtime_forever=0)],1)
        stats,_ = library.audit(*self.creds)
        self.assertEqual((stats['combined'],stats['overlap'],stats['family_only']),(2,1,1))
        data=json.loads((library.OUT/'combined.json').read_text())
        self.assertEqual([r['minutes'] for r in data['rows']],[0,None])
        other,_ = library.audit('2'*17,self.creds[1])
        self.assertEqual(other['combined'],1)
