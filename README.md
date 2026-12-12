# 8 号球 · 3D 台球（iOS 单机版）

一个完全离线的 3D 台球游戏：8 球对打（有 AI 对手）+ 自由练习，
可以控制击打白球的不同位置（高低杆、左右塞）和力度，可选辅助线、可切换 3D 视角。

- 网页版：`www/index.html`（单文件，双击即玩，不联网）
- iOS 版：`ios/`（WKWebView 外壳 + GitHub Actions 出未签名 IPA）

---

## 一、怎么玩

> v1.1.0 起改成**竖屏 + 点球瞄准**的手机操作（对着参考视频重做的界面），
> 交互核心一句话：**拖屏幕只改方向，绝不自动出杆；只有右侧球杆下拉松手才出杆。**

| 操作 | 说明 |
|---|---|
| **点一下目标球** | 视角和瞄准自动切到那颗球（球下面出现蓝色锁定环），不会出杆 |
| 左右拖动屏幕 | 只改瞄准方向（1px ≈ 0.15°），**松手什么都不做** |
| 底部「微调」条 | 左右滑动做精细角度修正，松手自动回中 |
| 右侧球杆下拉 | 越往下拉力度越大，**松手出杆**（唯一的出杆方式） |
| 右下杆法盘 | 拖动圆点选择击球点：上=高杆、下=低杆、左右=加塞 |
| 左下功能卡 | 走位（分离角线开关）/ 悔球（撤销上一杆）/ 显隐（沉浸模式） |
| 顶栏 | 移球（拖动任意球摆位，练球用）/ 瞄准线开关 / 重置 / 球型练习（循环切换 5 个预设球型）/ 3D·俯视 切换 |
| 双指拖动 / 捏合 | 自由转视角 / 缩放 |

**辅助线分级**

- `完整`：白球走向线 + 幽灵球（接触位置）+ 目标球走向线 + 分离角（青色短线）+ 可能进袋的袋口提示 + 最多 2 次库边反弹
- `基础`：只有白球走向线和目标球走向线
- `关闭`：完全靠自己看

**8 球规则（简化版，和真人球房一致）**

- 开球后第一颗合法进球决定你的球组：全色 1-7 或 花色 9-15
- 打完自己那组，再打 8 号球即获胜
- 犯规：白球落袋 / 空杆没碰到球 / 先碰到对方的球 / 该打 8 号却先碰别的球 → 对手获得**自由球**（可任意摆放白球）
- 8 号球提前进袋 = 直接输

---

## 二、物理引擎

没有用 cannon-es / box2d 这类通用刚体引擎 —— 台球需要的是**滑动→滚动的过渡**、
**高低杆的走位**、**加塞在库边的角度变化**，通用引擎做不出来。所以物理是自研的，
参考的是公开文献里的模型（代码独立实现）：

| 模型 | 用在哪 |
|---|---|
| Han (2005) 球动力学 + Kiefl 修正 | 滑动摩擦/滚动摩擦、接触点相对速度、母球走位 |
| Dr. Dave Alciatore 碰撞冲量 | 球-球法向冲量、切球 throw、加塞传递 |
| Mathavan (2010) 库边模型 | 库边法向恢复 + 切向摩擦（决定加塞后反弹角变化） |

关键实现点：

- 球：r = 28.575mm，m = 170g，9 号球标准尺寸；台面用 7 尺吧台 2.032m × 1.016m（手机上球看起来更大）
- 每 1/480 秒一个子步，60fps 下每帧 8 步
- 击球冲量：`ω = 2.5·v·offset/R`，即打在球心上方 0.4R 处正好是自然滚动 —— 这条公式让
  中杆、高杆、低杆、定杆的表现和真球一致，而不是靠"硬编码动画"
- 滚动阻力 0.0115、滑动摩擦 0.2、球球恢复系数 0.945、库边恢复 0.76、库边摩擦 0.19
- 落袋：球心进入袋口半径即落袋；飞出界兜底也算落袋
- 静止判定带"休眠"：线速度和表面自转都低于 1.2cm/s 才判停，否则球堆会互相顶出
  几毫米/秒的抖动永远静不下来；但低杆回缩时自转很大，不会误判停

自检（`node tools/test-physics.js`，全部通过）：

```
PASS 开球后全部静止 / 无穿模重叠 / 不出界 / 有球散开
PASS 中杆定杆（母球停住 vx=0.06）
PASS 低杆回缩（母球向后 vx=-0.27）
PASS 高杆跟进（母球向前 vx=0.50）
PASS 无塞 45° 反弹接近 45°；左右塞改变反弹角
PASS 直角袋进球
PASS 极端加塞不产生 NaN
单次完整开球推演约 3ms
```

---

## 三、AI 对手

不是写死的"随机乱打"，而是**用同一个物理引擎推演**：

1. 枚举所有合法目标球 × 6 个袋口，算幽灵球位置、切角、白球路径是否被挡
2. 按几何质量粗排，取前若干个候选
3. 每个候选换 2~4 档力度/加塞，用 `simulateShot` 真跑一遍物理，按结果打分：
   进目标球 +130、进自己的球 +42、帮对手进球 -38、白球落袋 -620、
   提前进 8 号 -1200、空杆/先碰错球 也扣分、白球停袋口附近按距离扣分
4. 取最高分，按难度叠加瞄准/力度误差；没有进球机会时打**安全球**
   （用射线检测保证第一颗碰到的就是合法球）

难度：简单（误差 2.2°）/ 普通（0.62°）/ 困难（0.20°，会考虑加塞）。

无头自测（`node tools/test-ai.js 6 normal`）：6 局 AI 对 AI 全部正常打完，
平均 20 杆/局，犯规率 ~11%，双方 3:3，单次决策约 5ms。

---

## 四、目录结构

```
billiards/
├── src/                 # 源码（多文件，方便改）
│   ├── physics.js       # 台球物理引擎（纯计算，可 node 跑）
│   ├── predict.js       # 辅助线几何预测
│   ├── game.js          # 8 球规则与状态机
│   ├── ai.js            # AI 对手
│   ├── scene.js         # three.js 场景/相机/贴图（贴图全部 canvas 生成，零图片资源）
│   ├── audio.js         # WebAudio 合成音效（无音频文件）
│   ├── ui.js            # HUD / 菜单
│   ├── app.js           # 手势、主循环、AI 排程
│   ├── style.css
│   └── index.html
├── build.py             # 打包成单文件 www/index.html（CSS/JS 全内联）
├── www/index.html       # ★ 交付用的单文件网页版（约 770KB）
├── ios/
│   ├── project.yml              # XcodeGen 描述
│   ├── Billiards/*.swift        # WKWebView 外壳
│   ├── genicon.py               # 纯 Python 生成 App 图标
│   └── build_unsigned_ipa.sh    # Mac 上编译未签名 IPA
├── .github/workflows/build-ipa.yml  # GitHub Actions 自动出 IPA
└── tools/               # 自测脚本（物理/AI/端到端）
```

改代码流程：改 `src/` → `python build.py` → `www/index.html` 更新 → 跑 `bash ios/build_unsigned_ipa.sh`（或 push 触发 CI）。

---

## 五、构建 iOS 安装包

```bash
# 1) 打包网页（改了 src 之后必须跑）
python build.py

# 2) 推到 GitHub，Actions 会自动编译（macos-14 + xcodegen）
git add -A && git commit -m "..." && git push

# 3) 在仓库 Actions 页面下载产物 Billiards-unsigned-ipa → Billiards.ipa
# 4) 用 AltStore / Sideloadly / esign / TrollStore 自签装到 iPhone
```

也可以在 Mac 上直接出包：`cd ios && bash build_unsigned_ipa.sh`。

---

## 六、开源参考

物理模型来自公开论文；3D 台球的工程做法参考了这些开源项目（仅参考思路，代码未拷贝）：

- [three.js](https://github.com/mrdoob/three.js) — MIT，渲染
- [jaks6/WebGL-Billiards](https://github.com/jaks6/WebGL-Billiards) — three.js + cannon 的 8 球
- [jzitelli/poolvr](https://github.com/jzitelli/poolvr) — 参数化球台 + WebVR
- [pxlmvr/three-pool](https://github.com/pxlmvr/three-pool) — 碰撞分类与音效路由
- [elijah-atkins/Billiards](https://github.com/elijah-atkins/Billiards) — 手机端击球交互
- 以及 tailuge 的开源台球模拟器（Han/Alciatore/Mathavan 模型的具体落地方式）

---

## 七、怎么给助手一个 GitHub PAT（用于自动出 IPA）

GitHub 没有「免令牌」的推送方式，必须用一个**个人访问令牌（PAT）**代替密码。

### 1. 生成令牌（30 秒）

1. 浏览器打开 `https://github.com/settings/tokens`
2. 切到 **Tokens (classic)** → 点 **Generate new token (classic)**
   （别用 Fine-grained：它默认没有「创建仓库」的权限）
3. 填写三项：
   - Note：`workbuddy-8ball`
   - Expiration：`7 days`（用完就过期，最省心）
   - Scopes：勾 `repo`（整个大类）和 `workflow`
4. 拉到底点 **Generate token**，复制出来的 `ghp_` 开头的 40 位字符串（只显示这一次）

### 2. 两种给法

**A. 令牌不出本机（推荐）** —— 自己跑一键脚本：

```bash
cd E:/workbuddy/2026-12-11-16-59-28/billiards
python tools/ci.py --token ghp_你的令牌
```

脚本自动：建私有仓库 → 推送 → 等 Actions 编译 → 把 `Billiards.ipa` 下到项目根目录。

**B. 直接发给助手** —— 对话里把令牌发过来，我跑同一套流程，跑完把 `.ipa` 交给你。
建议过期时间设 7 天，拿到包后去 `https://github.com/settings/tokens` 点 **Delete** 撤销即可。

### 3. 手动路线（不想给令牌、也不想跑脚本）

```bash
git remote add origin https://github.com/<你的账号>/Billiards-iOS.git
git push -u origin main
```

推上去后 Actions 自动编译，在仓库 **Actions → Build Unsigned IPA → 最新一次 run → Artifacts**
下载 `Billiards-unsigned-ipa.zip`，解压得到 `Billiards.ipa`，用 AltStore / Sideloadly / esign 自签安装。

---

## 版本记录

- **v1.1.0（竖屏重做）**
  - 界面按参考视频重排：顶部工具条（移球 / 瞄准线 / 重置 / 球型练习 / 3D）、
    左上玩家状态、左下功能卡（走位 / 悔球 / 显隐）、右侧拉杆蓄力条（球杆下拉）、
    右下杆法盘、底部瞄准微调条；竖屏优先，横屏仍可用。
  - 交互修正：**点目标球 → 自动瞄准并切视角（锁定环高亮），不再出杆**；
    左右拖动屏幕只改角度，**松手绝不自动击球**（旧版会误击球）；
    出杆统一走「右侧球杆下拉 + 松手」。
  - 新增：球型练习 5 个预设摆球、悔球（撤销上一杆）、移球模式、沉浸模式。
  - 相机：整桌可见 + 方位跟随瞄准方向，按当前方位自适应取景，不会再裁掉台角。
  - 美术：袋口改成喇叭形皮革袋嘴（原来是一圈比袋口还大的黑饼，糊在木框上很别扭）；
    台呢开孔收到真实袋口尺寸；补了球厅渐变背景。
- **v1.0.0** 首个可玩版本：自研台球物理 + AI 对手 + 练习模式 + iOS 外壳。
