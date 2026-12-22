"""Private local annotations, independent of Steam metadata updates."""
from contextlib import closing
from pathlib import Path
import sqlite3
from typing import Literal
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, ConfigDict

ROOT=Path(__file__).resolve().parent/'data'
DB=ROOT/'personal.db'
router=APIRouter(prefix='/api/personal')
Status=Literal['','待玩','遊玩中','已擱置','已破關','全成就','已棄坑','長期遊玩','沒興趣']


def connect():
    db=sqlite3.connect(DB,timeout=10)
    db.row_factory=sqlite3.Row
    db.execute('pragma foreign_keys=on')
    db.executescript("""
      create table if not exists records(
        app integer primary key, favorite integer not null default 0,
        status text not null default '', rating real check(rating between 1 and 10),
        note text not null default '');
      create table if not exists collections(
        id integer primary key autoincrement, name text not null unique collate nocase);
      create table if not exists members(
        collection integer references collections on delete cascade,
        app integer not null, primary key(collection,app));
    """)
    return db


def snapshot(db):
    return dict(records={r['app']:dict(r) for r in db.execute('select * from records')},
                groups=[dict(id=i,name=n,apps=[row[0] for row in db.execute(
                    'select app from members where collection=?',(i,))])
                    for i,n in db.execute('select * from collections order by id')])


@router.get('')
def read(response:Response):
    response.headers['Cache-Control']='no-store'
    with closing(connect()) as db,db:
        db.execute('begin')
        return snapshot(db)


class Edit(BaseModel):
    model_config=ConfigDict(extra='forbid',strict=True)
    ids:list[int]=Field(default_factory=list,max_length=10000)
    favorite:bool|None=None
    status:Status|None=None
    rating:float|None=Field(default=None,ge=1,le=10,multiple_of=0.5)
    note:str|None=Field(default=None,max_length=5000)
    add:list[int]=Field(default_factory=list,max_length=1000)
    remove:list[int]=Field(default_factory=list,max_length=1000)
    create:str|None=Field(default=None,max_length=60)
    rename:int|None=None
    delete:int|None=None


@router.post('')
def update(edit:Edit,request:Request,response:Response):
    if request.headers.get('x-game-explorer')!='1':
        raise HTTPException(403)
    response.headers['Cache-Control']='no-store'
    ids=set(edit.ids)
    fields={k:getattr(edit,k) for k in ('favorite','status','rating','note')
            if k in edit.model_fields_set and (getattr(edit,k) is not None or k=='rating')}
    if ('note' in fields and len(ids)!=1) or set(edit.add)&set(edit.remove):
        raise HTTPException(422,'請確認編輯範圍')
    if ids:
        with closing(sqlite3.connect((ROOT/'game_explorer.db').as_uri()+'?mode=ro',uri=True)) as catalog:
            if ids-{a for a, in catalog.execute('select app from games')}:
                raise HTTPException(422,'遊戲不在資料庫中，請重新整理')
    try:
        with closing(connect()) as db,db:
            db.execute('begin immediate')
            groups={i for i, in db.execute('select id from collections')}
            selected=set(edit.add+edit.remove)|{x for x in (edit.delete,edit.rename) if x is not None}
            if selected-groups:
                raise HTTPException(409,'收藏集已變更，請重新整理')
            add=set(edit.add)
            if edit.delete is not None:
                db.execute('delete from collections where id=?',(edit.delete,))
            if edit.create is not None:
                name=edit.create.strip()
                if not name:
                    raise HTTPException(422,'請填寫收藏集名稱')
                if edit.rename is not None:
                    db.execute('update collections set name=? where id=?',(name,edit.rename))
                else:
                    add.add(db.execute('insert into collections(name) values(?)',(name,)).lastrowid)
            if fields:
                db.executemany('insert or ignore into records(app) values(?)',[(a,) for a in ids])
                changes=','.join(k+'=?' for k in fields)
                db.executemany('update records set '+changes+' where app=?',
                               [(*fields.values(),a) for a in ids])
            db.executemany('insert or ignore into members values(?,?)',
                           [(c,a) for c in add for a in ids])
            db.executemany('delete from members where collection=? and app=?',
                           [(c,a) for c in edit.remove for a in ids])
            return snapshot(db)
    except sqlite3.IntegrityError:
        raise HTTPException(409,'收藏集名稱已使用')
