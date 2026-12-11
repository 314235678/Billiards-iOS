#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""下载指定 run（或最新一次）的 IPA 产物并解压到项目根目录。
用法：python tools/dl_artifact.py --token ghp_xxx [--run 12345]
注意：产物下载 302 跳到 Azure，跨域必须摘掉 Authorization，否则 401。
"""
import argparse, io, json, os, sys, urllib.error, urllib.parse, urllib.request, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://api.github.com'
OWNER, REPO = '314235678', 'Billiards-iOS'


class NoAuthOnCrossHost(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        new = super().redirect_request(req, fp, code, msg, headers, newurl)
        if new is not None:
            if urllib.parse.urlparse(req.full_url).hostname != urllib.parse.urlparse(newurl).hostname:
                new.headers.pop('Authorization', None)
        return new


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--token', required=True)
    ap.add_argument('--run', type=int)
    ap.add_argument('--proxy', default='http://127.0.0.1:7897')
    a = ap.parse_args()
    op = urllib.request.build_opener(NoAuthOnCrossHost(),
                                     urllib.request.ProxyHandler({'http': a.proxy, 'https': a.proxy}))

    def api(path):
        req = urllib.request.Request(API + path)
        req.add_header('Authorization', 'token ' + a.token)
        req.add_header('Accept', 'application/vnd.github+json')
        req.add_header('User-Agent', 'wb')
        with op.open(req, timeout=60) as r:
            return json.load(r)

    run = a.run
    if not run:
        runs = api('/repos/%s/%s/actions/runs?per_page=1' % (OWNER, REPO))
        run = runs['workflow_runs'][0]['id']
    info = api('/repos/%s/%s/actions/runs/%d' % (OWNER, REPO, run))
    print('run %d  %s / %s  %s' % (run, info['status'], info['conclusion'], info['head_sha'][:8]))
    arts = api('/repos/%s/%s/actions/runs/%d/artifacts' % (OWNER, REPO, run))
    if not arts.get('artifacts'):
        print('这次 run 没有产物'); sys.exit(1)
    art = arts['artifacts'][0]
    print('artifact:', art['name'], art['size_in_bytes'] // 1024, 'KB')
    req = urllib.request.Request(art['archive_download_url'])
    req.add_header('Authorization', 'token ' + a.token)
    req.add_header('User-Agent', 'wb')
    zp = os.path.join(ROOT, 'Billiards-artifact.zip')
    with op.open(req, timeout=600) as r, open(zp, 'wb') as f:
        f.write(r.read())
    with zipfile.ZipFile(zp) as z:
        names = z.namelist()
        z.extractall(ROOT)
    ipas = [n for n in names if n.endswith('.ipa')]
    for n in ipas:
        p = os.path.join(ROOT, n)
        print('IPA ->', p, os.path.getsize(p) // 1024, 'KB')


if __name__ == '__main__':
    main()
