#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
一键：建仓库 → 推送 → 触发 GitHub Actions → 等编译 → 下载 IPA

用法：
    python tools/ci.py --token ghp_xxx
    python tools/ci.py --token ghp_xxx --repo Billiards-iOS --private

说明：
- 需要一个有 repo + workflow 权限的 GitHub PAT（classic 或 fine-grained 均可）
- 走本地代理（默认 http://127.0.0.1:7897），可用 --proxy 覆盖
- 产物下载会 302 跳到 Azure 对象存储，跨域时必须摘掉 Authorization，否则 401
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = 'https://api.github.com'


def make_opener(proxy):
    handlers = []
    auth = {'Authorization': '', 'Accept': 'application/vnd.github+json',
            'User-Agent': 'workbuddy-ci'}

    class NoAuthOnRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            new = super().redirect_request(req, fp, code, msg, headers, newurl)
            if new is not None:
                host_old = urllib.parse.urlparse(req.full_url).hostname
                host_new = urllib.parse.urlparse(newurl).hostname
                if host_old != host_new:
                    new.headers.pop('Authorization', None)
            return new

    handlers.append(NoAuthOnRedirect())
    if proxy:
        handlers.append(urllib.request.ProxyHandler({'http': proxy, 'https': proxy}))
    return urllib.request.build_opener(*handlers), auth


def api(opener, auth, path, method='GET', body=None, token=None):
    url = path if path.startswith('http') else API + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    for k, v in auth.items():
        if v:
            req.add_header(k, v)
    if token:
        req.add_header('Authorization', 'token ' + token)
    if data:
        req.add_header('Content-Type', 'application/json')
    try:
        with opener.open(req, timeout=60) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if raw else None)
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'ignore')
        return e.code, raw


def run(cmd, **kw):
    print('  $', ' '.join(cmd))
    return subprocess.run(cmd, cwd=ROOT, check=False, **kw)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--token', required=True)
    ap.add_argument('--repo', default='Billiards-iOS')
    ap.add_argument('--public', action='store_true', default=True,
                    help='免费账号的私有仓库不能用 macOS 运行器，默认建成公开仓库')
    ap.add_argument('--proxy', default='http://127.0.0.1:7897')
    args = ap.parse_args()

    opener, auth = make_opener(args.proxy)
    token = args.token.strip()

    print('[1/6] 校验令牌')
    code, me = api(opener, auth, '/user', token=token)
    if code != 200:
        print('    令牌不可用：', code, me)
        sys.exit(1)
    user = me['login']
    print('    账号：', user)

    print('[2/6] 创建仓库（已存在则跳过）')
    code, repo = api(opener, auth, '/user/repos', 'POST',
                     {'name': args.repo, 'private': not bool(args.public),
                      'description': '8 号球 · 3D 台球（iOS 单机版）',
                      'auto_init': False}, token=token)
    if code not in (200, 201):
        print('    创建返回', code, '（可能已存在，继续）')

    print('[3/6] 推送代码')
    url = 'https://%s:%s@github.com/%s/%s.git' % (user, token, user, args.repo)
    run(['git', 'remote', 'remove', 'origin'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    run(['git', 'remote', 'add', 'origin', url])
    run(['git', 'add', '-A'])
    r = run(['git', 'push', '-u', 'origin', 'HEAD:main', '--force'],
            env=dict(os.environ, GIT_TERMINAL_PROMPT='0'))
    if r.returncode != 0:
        print('    推送失败')
        sys.exit(1)

    print('[4/6] 等待 Actions 开始')
    run_id = None
    for _ in range(30):
        code, runs = api(opener, auth, '/repos/%s/%s/actions/runs?per_page=5' % (user, args.repo), token=token)
        if code == 200 and runs.get('workflow_runs'):
            run_id = runs['workflow_runs'][0]['id']
            break
        time.sleep(5)
    if not run_id:
        print('    没等到 workflow run，请到仓库 Actions 页面手动点 Run workflow')
        sys.exit(1)
    print('    run id:', run_id)

    print('[5/6] 等编译完成（macOS 上一般 3-6 分钟）')
    status = ''
    for i in range(90):
        code, info = api(opener, auth, '/repos/%s/%s/actions/runs/%s' % (user, args.repo, run_id), token=token)
        if code == 200:
            status = info.get('status')
            concl = info.get('conclusion')
            print('    %ds  status=%s conclusion=%s' % (i * 10, status, concl))
            if status == 'completed':
                if concl != 'success':
                    print('    构建失败，看日志：https://github.com/%s/%s/actions/runs/%s' % (user, args.repo, run_id))
                    sys.exit(1)
                break
        time.sleep(10)

    print('[6/6] 下载产物')
    code, arts = api(opener, auth, '/repos/%s/%s/actions/runs/%s/artifacts' % (user, args.repo, run_id), token=token)
    if code != 200 or not arts.get('artifacts'):
        print('    没有产物：', code, arts)
        sys.exit(1)
    art = arts['artifacts'][0]
    print('    产物：', art['name'], art['size_in_bytes'] // 1024, 'KB')
    out_zip = os.path.join(ROOT, 'Billiards-artifact.zip')
    req = urllib.request.Request(art['archive_download_url'])
    req.add_header('Authorization', 'token ' + token)
    req.add_header('User-Agent', 'workbuddy-ci')
    with opener.open(req, timeout=300) as r, open(out_zip, 'wb') as f:
        f.write(r.read())
    with zipfile.ZipFile(out_zip) as z:
        z.extractall(ROOT)
        names = [n for n in z.namelist() if n.endswith('.ipa')]
    print('    IPA：', names)
    for n in names:
        print('    ->', os.path.join(ROOT, n), os.path.getsize(os.path.join(ROOT, n)) // 1024, 'KB')


if __name__ == '__main__':
    main()
