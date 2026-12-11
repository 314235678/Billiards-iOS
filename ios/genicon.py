#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
纯 Python（无第三方库）生成 iOS AppIcon 全套尺寸。
画一张「8 号球落在绿色台呢上」的图标：深绿背景 + 黑球 + 白色号码圈 + 8。
用法：python genicon.py
"""
import io
import json
import math
import os
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'Billiards', 'Assets.xcassets', 'AppIcon.appiconset')

SIZE = 1024


def smoothstep(a, b, x):
    if a == b:
        return 1.0 if x >= b else 0.0
    t = (x - a) / (b - a)
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def mix(c1, c2, t):
    return (c1[0] + (c2[0] - c1[0]) * t,
            c1[1] + (c2[1] - c1[1]) * t,
            c1[2] + (c2[2] - c1[2]) * t)


def render(size=SIZE):
    cx = cy = size / 2.0
    ball_r = size * 0.335
    # 号码圈
    disc_r = ball_r * 0.52
    # 8 字：两个环
    g1 = (cx, cy - disc_r * 0.40)
    g2 = (cx, cy + disc_r * 0.40)
    ring_r = disc_r * 0.30
    thick = disc_r * 0.115

    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            px, py = x + 0.5, y + 0.5

            # 背景：从左上角光照的深绿台呢
            d = math.hypot(px - size * 0.32, py - size * 0.28) / (size * 0.95)
            base = mix((0.12, 0.42, 0.30), (0.035, 0.16, 0.12), min(1.0, d))
            # 细织纹
            weave = 0.012 if ((x // 3 + y // 3) % 2 == 0) else -0.012
            base = (base[0] + weave, base[1] + weave, base[2] + weave)

            r, g, b = base

            # 球体投影
            sd = math.hypot(px - cx - ball_r * 0.06, py - cy - ball_r * 0.22) / (ball_r * 1.16)
            sh = (1.0 - smoothstep(0.55, 1.0, sd)) * 0.55
            r, g, b = (r * (1 - sh), g * (1 - sh), b * (1 - sh))

            # 球体
            dist = math.hypot(px - cx, py - cy)
            cov = 1.0 - smoothstep(ball_r - 1.4, ball_r + 0.8, dist)
            if cov > 0:
                # 球面漫反射：光在左上
                nx = (px - cx) / ball_r
                ny = (py - cy) / ball_r
                nz2 = max(0.0, 1.0 - nx * nx - ny * ny)
                nz = math.sqrt(nz2)
                lam = max(0.0, 0.42 * nz - 0.30 * nx - 0.34 * ny + 0.28)
                ball = mix((0.03, 0.03, 0.035), (0.16, 0.16, 0.18), lam)
                spec = max(0.0, (-nx * 0.55 - ny * 0.55 + nz * 0.62)) ** 22
                ball = (ball[0] + spec, ball[1] + spec, ball[2] + spec)

                # 白色号码圈
                dic = 1.0 - smoothstep(disc_r - 1.6, disc_r + 0.8, dist)
                if dic > 0:
                    ball = mix(ball, (0.97, 0.96, 0.92), dic)

                    # 黑色的 8
                    ink = 0.0
                    for (gx, gy) in (g1, g2):
                        gd = math.hypot(px - gx, py - gy)
                        ink = max(ink, 1.0 - smoothstep(ring_r + thick * 0.5, ring_r + thick * 0.5 + 1.2, gd)
                                  if gd > ring_r - thick * 0.5 else 1.0)
                        if gd < ring_r - thick * 0.5:
                            ink = 1.0
                    if ink > 0:
                        ball = mix(ball, (0.06, 0.05, 0.05), ink)

                r = r * (1 - cov) + ball[0] * cov
                g = g * (1 - cov) + ball[1] * cov
                b = b * (1 - cov) + ball[2] * cov

            row += bytes((
                max(0, min(255, int(r * 255))),
                max(0, min(255, int(g * 255))),
                max(0, min(255, int(b * 255))),
                255
            ))
        rows.append(bytes(row))
    return rows


def write_png(path, rows, size):
    raw = b''.join(b'\x00' + r for r in rows)
    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    ihdr = struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)
    png = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) +
           chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))
    with open(path, 'wb') as f:
        f.write(png)


def main():
    if not os.path.isdir(OUT):
        os.makedirs(OUT)
    rows = render(SIZE)
    master = os.path.join(OUT, 'icon-1024.png')
    write_png(master, rows, SIZE)
    print('master:', master)

    # 简单降采样（整数倍）生成其它尺寸
    def down(rows, size, target):
        step = size // target
        out = []
        for y in range(target):
            line = bytearray()
            for x in range(target):
                rs = gs = bs = 0
                for dy in range(step):
                    src = rows[y * step + dy]
                    for dx in range(step):
                        i = (x * step + dx) * 4
                        rs += src[i]; gs += src[i + 1]; bs += src[i + 2]
                n = step * step
                line += bytes((rs // n, gs // n, bs // n, 255))
            out.append(bytes(line))
        return out

    SPECS = [
        ('icon-20@2x.png', 40, 'iphone', '2x', '20x20'),
        ('icon-20@3x.png', 60, 'iphone', '3x', '20x20'),
        ('icon-29@2x.png', 58, 'iphone', '2x', '29x29'),
        ('icon-29@3x.png', 87, 'iphone', '3x', '29x29'),
        ('icon-40@2x.png', 80, 'iphone', '2x', '40x40'),
        ('icon-40@3x.png', 120, 'iphone', '3x', '40x40'),
        ('icon-60@2x.png', 120, 'iphone', '2x', '60x60'),
        ('icon-60@3x.png', 180, 'iphone', '3x', '60x60'),
        ('icon-76.png', 76, 'ipad', '1x', '76x76'),
        ('icon-76@2x.png', 152, 'ipad', '2x', '76x76'),
        ('icon-83.5@2x.png', 167, 'ipad', '2x', '83.5x83.5'),
        ('icon-1024.png', 1024, 'ios-marketing', '1x', '1024x1024'),
    ]
    images = []
    for name, px, idiom, scale, pt in SPECS:
        if px == SIZE:
            pass
        else:
            write_png(os.path.join(OUT, name), down(rows, SIZE, px), px)
        images.append({'filename': name, 'idiom': idiom, 'scale': scale, 'size': pt})
    with io.open(os.path.join(OUT, 'Contents.json'), 'w', encoding='utf-8') as f:
        f.write(json.dumps({'images': images, 'info': {'version': 1, 'author': 'xcode'}},
                           indent=2, ensure_ascii=False))
    print('done:', len(images), 'icons')


if __name__ == '__main__':
    main()
