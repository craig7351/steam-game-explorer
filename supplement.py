import sync
from sync import connect, client, json, time, task, assets


def run(ids=None):
    db=connect()
    if ids is None:
        for r in db.execute('select app,details from store').fetchall():
            if ids is not None and r['app'] not in ids:
                continue
            db.executemany('insert or ignore into media values(?,?,?,?,null)',
                           [(r['app'],k,i,url) for k,i,url in assets(json.loads(r['details'])) if k=='shot'])
    db.commit()
    rows=db.execute("""select app from games left join store using(app)
        where active and (coalesce(description,'')='' or app not in (select app from media where kind='shot'))""").fetchall()
    if ids is not None:
        rows=[r for r in rows if r[0] in ids]
    else:
        print('fallback',len(rows),flush=True)
    for row in rows:
        sync.checkpoint()
        app=row[0]
        try:
            res=client.get('https://store.steampowered.com/api/appdetails',params={'appids':app,'l':'tchinese'})
            if res.status_code==429:
                sync.delay(max(60,int(res.headers.get('retry-after','60'))))
            res.raise_for_status()
            d=res.json()[str(app)].get('data') or {}
            if d and d.get('steam_appid')==app:
                with db:
                    db.execute('insert or ignore into store values(?,?,?,?,?)',
                               (app,d.get('name'),'',json.dumps(d,ensure_ascii=False),int(time.time())))
                    db.execute("""update store set description=?,details=json_set(details,'$.fallback','appdetails')
                       where app=? and coalesce(description,'')=''""",(d.get('short_description',''),app))
                    if not db.execute("select 1 from media where app=? and kind='shot'",(app,)).fetchone():
                        for i,s in enumerate(d.get('screenshots',[])):
                            url=s['path_full'].replace('shared.akamai.', 'shared.fastly.')
                            db.execute("insert or ignore into media values(?,'shot',?,?,null)",(app,i,url))
            with db:
                task(db,app,'fallback','ok' if d else 'unavailable')
        except sync.Interrupted:
            db.close()
            raise
        except Exception as e:
            with db:
                task(db,app,'fallback',type(e).__name__)
        time.sleep(1.55)
    db.close()


if __name__=='__main__':
    run()
