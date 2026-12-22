import unittest
import sqlite3
import sync


class CatalogTest(unittest.TestCase):
    def test_urls(self):
        d = dict(assets=dict(asset_url_format='steam/apps/1/${FILENAME}?t=2',header='header.jpg'),
                 screenshots=dict(all_ages_screenshots=[dict(filename='a.jpg')],
                                  mature_content_screenshots=[dict(filename='b.jpg')]),
                 trailers=dict(highlights=[dict(adaptive_trailers=[dict(encoding='hls_h264',cdn_path='1/main.m3u8')])]))
        self.assertEqual(list(sync.assets(d)),[
            ('header',0,sync.CDN+'steam/apps/1/header.jpg?t=2'),
            ('shot',0,sync.CDN+'a.jpg'),('shot',1,sync.CDN+'b.jpg'),
            ('hls',0,sync.VIDEO+'1/main.m3u8')])

    def test_resume(self):
        db = sqlite3.connect(':memory:')
        db.executescript("""
            create table games(app integer,active integer);
            create table sync_tasks(app integer,task text,status text,updated integer);
            insert into games values(1,1),(2,1),(3,0),(4,1);
        """)
        sync.task(db,1,'store','ok')
        sync.task(db,2,'store','Timeout')
        self.assertEqual(sync.pending(db,'store',7),[2,4])
        self.assertEqual(sync.pending(db,'reviews',7),[1,2,4])
        db.close()
