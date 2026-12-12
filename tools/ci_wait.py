#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""等某次 commit 的 Actions 跑完，然后下载 IPA 产物。
用法：python tools/ci_wait.py --token ghp_xxx --sha 49d75ca [--timeout 1200]
"""
import argparse, json, os, sys, time, urllib.parse, urllib.request, zipfile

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
    ap.add_argument('--sha', default='')
    ap.add_argument('--timeout', type=int, default=1200)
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

    run = None
    for _ in range(20):
        runs = api('/repos/%s/%s/actions/runs?per_page=10' % (OWNER, REPO))
        for w in runs.get('workflow_runs', []):
            if not a.sha or w['head_sha'].startswith(a.sha):
                run = w
                break
        if run:
            break
        time.sleep(6)
    if not run:
        print('没找到对应提交的 workflow run'); sys.exit(1)
    rid = run['id']
    print('run %d  %s  %s' % (rid, run['head_sha'][:8], run['status']))

    t0 = time.time()
    while True:
        info = api('/repos/%s/%s/actions/runs/%d' % (OWNER, REPO, rid))
        st, cc = info['status'], info.get('conclusion')
        print('  %3ds  %s / %s' % (int(time.time() - t0), st, cc))
        if st == 'completed':
            if cc != 'success':
                print('构建失败：https://github.com/%s/%s/actions/runs/%d' % (OWNER, REPO, rid))
                sys.exit(1)
            break
        if time.time() - t0 > a.timeout:
            print('等待超时'); sys.exit(1)
        time.sleep(15)

    arts = api('/repos/%s/%s/actions/runs/%d/artifacts' % (OWNER, REPO, rid))
    if not arts.get('artifacts'):
        print('没有产物'); sys.exit(1)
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
    for n in names:
        if n.endswith('.ipa'):
            p = os.path.join(ROOT, n)
            print('IPA ->', p, os.path.getsize(p) // 1024, 'KB')


if __name__ == '__main__':
    main()
