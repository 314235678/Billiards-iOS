#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 src/ 下的多文件工程打包成单文件 www/index.html。
- 所有 CSS / JS 内联，零外部依赖，file:// 直接能跑，也方便塞进 iOS App。
- 单文件 = 唯一交付物，避免「网页改了但 App 里还是旧的」这类问题。

用法：python build.py
"""
import io
import os
import re
import shutil

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'src')
OUT_DIR = os.path.join(ROOT, 'www')
OUT = os.path.join(OUT_DIR, 'index.html')

ORDER = ['three.min.js', 'physics.js', 'predict.js', 'game.js', 'ai.js',
         'audio.js', 'scene.js', 'ui.js', 'app.js']


def read(name):
    with io.open(os.path.join(SRC, name), 'r', encoding='utf-8') as f:
        return f.read()


def safe(js):
    """防止内联脚本里出现 </script 提前闭合"""
    return js.replace('</script', '<\\/script')


def main():
    html = read('index.html')

    css = read('style.css')
    html = html.replace('<link rel="stylesheet" href="style.css">',
                        '<style>\n' + css + '\n</style>')

    for name in ORDER:
        tag = '<script src="%s"></script>' % name
        if tag not in html:
            raise SystemExit('index.html 中找不到引用：' + tag)
        html = html.replace(tag, '<script>\n/* ==== %s ==== */\n%s\n</script>' % (name, safe(read(name))))

    # 压缩空白行（不影响 three.min.js 的单行内容）
    html = re.sub(r'\n{3,}', '\n\n', html)

    if not os.path.isdir(OUT_DIR):
        os.makedirs(OUT_DIR)
    with io.open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        f.write(html)

    size = os.path.getsize(OUT) / 1024.0
    print('OK  %s  (%.1f KB)' % (OUT, size))

    # 顺带把独立资源也复制一份，便于本地 HTTP 调试
    # 注意：绝对不能把 src/index.html 复制过去 —— 那会覆盖掉上面刚写好的
    # 单文件成品，导致交付物变成「需要一堆外部 js」的版本。
    for name in ORDER + ['style.css']:
        shutil.copyfile(os.path.join(SRC, name), os.path.join(OUT_DIR, name))


if __name__ == '__main__':
    main()
