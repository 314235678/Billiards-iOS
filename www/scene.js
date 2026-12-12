/* =========================================================================
 * 3D 台球 · 渲染层（three.js）
 * 所有贴图都用 canvas 程序化生成，零外部资源，可离线运行。
 * ========================================================================= */
(function (root) {
  'use strict';
  var P = root.BL.Physics;
  var R = P.R, A = P.A, B = P.B;

  var RAIL_H = 0.042;        // 库边高度
  var RAIL_W = 0.082;        // 库边宽度（木框）
  var APRON_H = 0.055;       // 台面侧板高度

  /* ---------------- 程序化贴图 ---------------- */
  function canvas2d(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function clothTexture() {
    var c = canvas2d(512, 512), x = c.getContext('2d');
    x.fillStyle = '#17583f';
    x.fillRect(0, 0, 512, 512);
    // 细密织纹
    for (var i = 0; i < 512; i += 2) {
      x.fillStyle = 'rgba(255,255,255,' + (0.012 + Math.random() * 0.02) + ')';
      x.fillRect(i, 0, 1, 512);
    }
    for (var k = 0; k < 512; k += 3) {
      x.fillStyle = 'rgba(0,0,0,' + (0.015 + Math.random() * 0.03) + ')';
      x.fillRect(0, k, 512, 1);
    }
    // 随机绒感
    for (var n = 0; n < 9000; n++) {
      x.fillStyle = 'rgba(0,0,0,' + (Math.random() * 0.05) + ')';
      x.fillRect(Math.random() * 512, Math.random() * 512, 1, 1);
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(5, 2.5);
    t.anisotropy = 8;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  function woodTexture() {
    var c = canvas2d(512, 256), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#452a15');
    g.addColorStop(0.34, '#6b3d1e');
    g.addColorStop(0.62, '#51301a');
    g.addColorStop(1, '#26140a');
    x.fillStyle = g; x.fillRect(0, 0, 512, 256);
    for (var i = 0; i < 200; i++) {
      x.strokeStyle = 'rgba(0,0,0,' + (0.04 + Math.random() * 0.12) + ')';
      x.lineWidth = 0.5 + Math.random() * 2.5;
      x.beginPath();
      var y0 = Math.random() * 256;
      x.moveTo(0, y0);
      for (var xx = 0; xx < 512; xx += 32) {
        x.lineTo(xx, y0 + Math.sin((xx + i) * 0.02) * 6 + (Math.random() - 0.5) * 3);
      }
      x.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // 球杆：从杆头浅色枫木渐变到后把深色，中间一圈缠线
  function cueTexture() {
    var W = 64, H = 512;
    var c = canvas2d(W, H), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0.00, '#f0dcb8');
    g.addColorStop(0.30, '#e2c496');
    g.addColorStop(0.70, '#cfa971');
    g.addColorStop(0.78, '#b98f57');
    g.addColorStop(0.84, '#2c1b10');   // 缠线
    g.addColorStop(0.90, '#2c1b10');
    g.addColorStop(0.92, '#3d2415');
    g.addColorStop(1.00, '#241207');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (var i = 0; i < 90; i++) {
      x.strokeStyle = 'rgba(120,80,35,' + (0.04 + Math.random() * 0.10) + ')';
      x.lineWidth = 0.4 + Math.random() * 1.1;
      var y0 = Math.random() * H;
      x.beginPath();
      x.moveTo(0, y0);
      x.bezierCurveTo(W * 0.3, y0 + (Math.random() - 0.5) * 5, W * 0.7, y0 + (Math.random() - 0.5) * 5, W, y0);
      x.stroke();
    }
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  function ballTexture(num, colorHex, striped) {
    var W = 512, H = 256;
    var c = canvas2d(W, H), x = c.getContext('2d');
    var hex = '#' + colorHex.toString(16).padStart(6, '0');
    x.fillStyle = hex; x.fillRect(0, 0, W, H);
    if (striped) {
      // 上下白色球冠 + 中间色带
      var grd = x.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0.00, '#f7f5ee');
      grd.addColorStop(0.15, '#f7f5ee');
      grd.addColorStop(0.24, hex);
      grd.addColorStop(0.76, hex);
      grd.addColorStop(0.85, '#f7f5ee');
      grd.addColorStop(1.00, '#f7f5ee');
      x.fillStyle = grd; x.fillRect(0, 0, W, H);
    }
    if (num === 0) {
      // 白球：极浅的象牙白 + 一点细腻纹理
      x.fillStyle = '#f6f4ea'; x.fillRect(0, 0, W, H);
      for (var i = 0; i < 600; i++) {
        x.fillStyle = 'rgba(190,185,170,' + Math.random() * 0.12 + ')';
        x.beginPath();
        x.arc(Math.random() * W, Math.random() * H, Math.random() * 3, 0, 6.283);
        x.fill();
      }
      // 小红点（练习球常见标记，方便看旋转）
      x.fillStyle = 'rgba(200,60,50,0.55)';
      x.beginPath(); x.arc(W * 0.5, H * 0.5, 5, 0, 6.283); x.fill();
      var t0 = new THREE.CanvasTexture(c);
      t0.colorSpace = THREE.SRGBColorSpace;
      return t0;
    }
    // 号码白圈（贴图两侧各一个）
    [0.25, 0.75].forEach(function (u) {
      var cx = W * u, cy = H * 0.5;
      var rg = x.createRadialGradient(cx, cy, 4, cx, cy, 40);
      rg.addColorStop(0, 'rgba(255,255,255,1)');
      rg.addColorStop(0.9, 'rgba(250,250,248,1)');
      rg.addColorStop(1, 'rgba(230,228,220,1)');
      x.fillStyle = rg;
      x.beginPath(); x.arc(cx, cy, 38, 0, 6.283); x.fill();
      x.fillStyle = '#1a1a1a';
      x.font = 'bold 46px "Helvetica Neue", Arial, sans-serif';
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(num), cx, cy + 2);
    });
    var t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }

  // 环境贴图：一个昏暗台球厅（几盏灯 + 暖色墙面），让球面有反射高光
  function envTexture(renderer) {
    var c = canvas2d(1024, 512), x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#0d1013');
    g.addColorStop(0.42, '#1b1e24');
    g.addColorStop(0.52, '#2a2622');
    g.addColorStop(0.75, '#14100d');
    g.addColorStop(1, '#08090b');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    // 顶灯
    for (var i = 0; i < 3; i++) {
      var cx = 180 + i * 340, cy = 120;
      var rg = x.createRadialGradient(cx, cy, 4, cx, cy, 170);
      rg.addColorStop(0, 'rgba(255,246,225,1)');
      rg.addColorStop(0.25, 'rgba(255,236,190,0.55)');
      rg.addColorStop(1, 'rgba(255,220,160,0)');
      x.fillStyle = rg; x.fillRect(cx - 170, cy - 170, 340, 340);
      x.fillStyle = 'rgba(255,252,240,0.95)';
      x.fillRect(cx - 52, cy - 9, 104, 18);
    }
    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    var pmrem = new THREE.PMREMGenerator(renderer);
    var env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose(); tex.dispose();
    return env;
  }

  /* ---------------- 工厂 ---------------- */
  function create(canvas) {
    var renderer = new THREE.WebGLRenderer({
      canvas: canvas, antialias: true, alpha: false, powerPreference: 'high-performance'
    });
    // ?lowfx=1：关阴影、降分辨率（给无头测试/低端机用）
    var LOWFX = /(\?|&)lowfx=1/.test(location.search);
    renderer.setPixelRatio(LOWFX ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !LOWFX;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;

    var scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0c0f);
    scene.fog = new THREE.Fog(0x0a0c0f, 5.2, 11);
    scene.environment = envTexture(renderer);

    var camera = new THREE.PerspectiveCamera(38, 2, 0.02, 40);
    camera.position.set(0, 2.28, 1.98);
    camera.lookAt(0, 0, 0);

    /* ---------- 灯光 ---------- */
    var hemi = new THREE.HemisphereLight(0xfff0dc, 0x40331f, 0.85);
    scene.add(hemi);

    var key = new THREE.DirectionalLight(0xfff3dd, 2.05);
    key.position.set(0.85, 3.6, 1.15);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -1.9;
    key.shadow.camera.right = 1.9;
    key.shadow.camera.top = 1.4;
    key.shadow.camera.bottom = -1.4;
    key.shadow.camera.near = 0.5;
    key.shadow.camera.far = 7;
    key.shadow.bias = -0.0009;
    key.shadow.normalBias = 0.012;
    scene.add(key);

    // 台面上方三盏暖光灯（营造台球厅氛围）
    [-0.85, 0, 0.85].forEach(function (px) {
      var s = new THREE.PointLight(0xffe0b0, 2.4, 4.4, 1.7);
      s.position.set(px, 1.55, 0.05);
      scene.add(s);
    });
    var fill = new THREE.DirectionalLight(0xffe6c4, 0.30);
    fill.position.set(-1.5, 1.8, -1.8);
    scene.add(fill);

    /* ---------- 台面 ---------- */
    var clothMat = new THREE.MeshStandardMaterial({
      map: clothTexture(), roughness: 0.985, metalness: 0.0,
      color: 0xffffff, envMapIntensity: 0.22
    });
    var clothEdgeMat = new THREE.MeshStandardMaterial({ color: 0x0a2c20, roughness: 0.95 });

    // 台呢带 6 个真孔（否则袋口会被台呢盖住，漏斗就看不见了）。
    // 关键：外框必须比台面大一圈（CLOTH_EXT），否则袋口圆孔会压在矩形边界上，
    // earcut 三角化会把孔洞丢掉（踩过这个坑）。
    var CLOTH_EXT = 0.135;
    // 台呢开孔半径 = 真实袋口 × 这个系数。原来取 1.62，孔比库边缺口还大，
    // 袋口周围一圈全黑，看着像「糊了一块黑饼」。1.04 刚好让袋口贴着缺口边。
    var POCKET_HOLE = 1.04;
    function clothShapeWithHoles(scale) {
      var ex = CLOTH_EXT;
      var sh = new THREE.Shape();
      sh.moveTo(-A - ex, -B - ex);
      sh.lineTo(A + ex, -B - ex);
      sh.lineTo(A + ex, B + ex);
      sh.lineTo(-A - ex, B + ex);
      sh.lineTo(-A - ex, -B - ex);
      P.POCKETS.forEach(function (p) {
        var path = new THREE.Path();
        path.absarc(p.x, p.z, p.r * scale, 0, Math.PI * 2, true);
        sh.holes.push(path);
      });
      return sh;
    }
    function normalizeUV(geo, w, h) {
      var pos = geo.attributes.position, uv = geo.attributes.uv;
      for (var i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
      }
      uv.needsUpdate = true;
    }

    var clothGeo = new THREE.ExtrudeGeometry(clothShapeWithHoles(POCKET_HOLE), {
      depth: 0.02, bevelEnabled: false, steps: 1, curveSegments: 8
    });
    normalizeUV(clothGeo, A * 2, B * 2);
    var cloth = new THREE.Mesh(clothGeo, [clothMat, clothEdgeMat]);
    cloth.rotation.x = -Math.PI / 2;
    cloth.position.y = -0.02;
    cloth.receiveShadow = true;
    scene.add(cloth);

    // 台面下的石板
    // 石板（台呢下面的台床）随后面同一个「带孔形状」生成，否则会挡住袋口
    var slateMat = new THREE.MeshStandardMaterial({ color: 0x16241d, roughness: 0.96 });
    var slate = null;   // 等 clothShapeWithHoles 定义后再建（见下）

    /* ---------- 库边 + 木框 ---------- */
    var woodMat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.38, metalness: 0.12 });
    var cushMat = new THREE.MeshStandardMaterial({ color: 0x0f4b36, roughness: 0.95, metalness: 0.0 });

    function addBox(w, h, d, x, y, z, mat, shadow) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      if (shadow !== false) { m.castShadow = true; m.receiveShadow = true; }
      scene.add(m);
      return m;
    }

    // 库边横截面：真台子的「鼻子」形状 —— 鼻尖在最外，上下都往回收
    // 坐标系：u = 从鼻尖往外的距离，v = 高度
    var cushShape = new THREE.Shape();
    cushShape.moveTo(0.0000, 0.0255);   // 鼻尖
    cushShape.lineTo(0.0130, 0.0000);   // 下沿后退
    cushShape.lineTo(0.0130, 0.0420);   // 上沿
    cushShape.lineTo(0.0022, 0.0420);
    cushShape.lineTo(0.0000, 0.0255);

    var cushGeoCache = {};
    function cushionGeo(len) {
      var key = len.toFixed(4);
      if (cushGeoCache[key]) return cushGeoCache[key];
      var g = new THREE.ExtrudeGeometry(cushShape, {
        depth: len, bevelEnabled: false, steps: 1, curveSegments: 1
      });
      cushGeoCache[key] = g;
      return g;
    }

    P.CUSHIONS.forEach(function (c) {
      var len = c.to - c.from;
      var mesh = new THREE.Mesh(cushionGeo(len), cushMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (c.axis === 'z') {
        mesh.rotation.y = c.side > 0 ? -Math.PI / 2 : Math.PI / 2;
        mesh.position.set(c.side > 0 ? c.to : c.from, 0, c.side > 0 ? B : -B);
      } else {
        mesh.rotation.y = c.side > 0 ? 0 : Math.PI;
        mesh.position.set(c.side > 0 ? A : -A, 0, c.side > 0 ? c.from : c.to);
      }
      scene.add(mesh);

      // 木框（库边外侧）
      var off = 0.0132;
      if (c.axis === 'z') {
        addBox(len, RAIL_H, RAIL_W, (c.from + c.to) / 2, RAIL_H / 2 - 0.002,
          c.side > 0 ? B + off + RAIL_W / 2 : -B - off - RAIL_W / 2, woodMat);
      } else {
        addBox(RAIL_W, RAIL_H, len, c.side > 0 ? A + off + RAIL_W / 2 : -A - off - RAIL_W / 2,
          RAIL_H / 2 - 0.002, (c.from + c.to) / 2, woodMat);
      }
    });

    // 木框顶面压条：必须跟着库边分段，否则会盖住袋口（袋口会被压条封掉一半）
    var capMat = woodMat.clone();
    capMat.color.setHex(0xb59b85);        // 顶面正对灯光会发白，压暗一点
    capMat.roughness = 0.42;
    var capW = 0.008;
    P.CUSHIONS.forEach(function (c) {
      var len = c.to - c.from;
      var mid = (c.from + c.to) / 2;
      if (c.axis === 'z') {
        addBox(len, 0.010, RAIL_W + capW, mid, RAIL_H + 0.002,
          c.side > 0 ? B + 0.0132 + RAIL_W / 2 : -B - 0.0132 - RAIL_W / 2, capMat);
      } else {
        addBox(RAIL_W + capW, 0.010, len,
          c.side > 0 ? A + 0.0132 + RAIL_W / 2 : -A - 0.0132 - RAIL_W / 2,
          RAIL_H + 0.002, mid, capMat);
      }
    });

    // 库边上的象牙「瞄点」（菱形），台球桌最标志性的细节
    var sightMat = new THREE.MeshStandardMaterial({
      color: 0xf3ead6, roughness: 0.35, metalness: 0.05,
      emissive: 0x2a2418, emissiveIntensity: 0.5
    });
    var sightGeo = new THREE.PlaneGeometry(0.0092, 0.0092);
    var sightY = RAIL_H + 0.0072;
    [-0.875, -0.625, -0.375, -0.125, 0.125, 0.375, 0.625, 0.875].forEach(function (f) {
      [1, -1].forEach(function (sz) {
        var m = new THREE.Mesh(sightGeo, sightMat);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = Math.PI / 4;
        m.position.set(A * f, sightY, sz * (B + 0.0132 + RAIL_W / 2));
        scene.add(m);
      });
    });
    [-0.5, 0, 0.5].forEach(function (f) {
      [1, -1].forEach(function (sx) {
        var m = new THREE.Mesh(sightGeo, sightMat);
        m.rotation.x = -Math.PI / 2;
        m.rotation.z = Math.PI / 4;
        m.position.set(sx * (A + 0.0132 + RAIL_W / 2), sightY, B * f);
        scene.add(m);
      });
    });

    // 台身侧板（把台面包起来，避免看到「悬浮的板」）
    var apronW = 0.088;
    addBox(A * 2 + (RAIL_W + 0.0132) * 2 + 0.01, APRON_H, apronW,
      0, -APRON_H / 2 - 0.008, B + 0.0132 + RAIL_W + apronW / 2 - 0.004, woodMat);
    addBox(A * 2 + (RAIL_W + 0.0132) * 2 + 0.01, APRON_H, apronW,
      0, -APRON_H / 2 - 0.008, -(B + 0.0132 + RAIL_W + apronW / 2 - 0.004), woodMat);
    addBox(apronW, APRON_H, B * 2 + 0.02,
      A + 0.0132 + RAIL_W + apronW / 2 - 0.004, -APRON_H / 2 - 0.008, 0, woodMat);
    addBox(apronW, APRON_H, B * 2 + 0.02,
      -(A + 0.0132 + RAIL_W + apronW / 2 - 0.004), -APRON_H / 2 - 0.008, 0, woodMat);

    /* ---------- 袋口 ---------- */
    // 参考真台子：袋口是「墨绿皮革袋 + 圆润的皮革袋嘴」，不是一个挖在木头上的黑洞。
    var leatherMat = new THREE.MeshStandardMaterial({ color: 0x20160d, roughness: 0.78, metalness: 0.10 });
    var pocketMat = new THREE.MeshStandardMaterial({ color: 0x0c231a, roughness: 0.92, metalness: 0.05 });
    var pocketDS = new THREE.MeshStandardMaterial({
      color: 0x0a1d15, roughness: 0.86, metalness: 0.08, side: THREE.DoubleSide
    });
    var funnelMat = new THREE.MeshStandardMaterial({
      color: 0x08140f, roughness: 0.95, metalness: 0.05, side: THREE.BackSide
    });

    // 台呢上的暗角：靠库边和袋口自然变暗，画面立刻「沉」下去
    var aoCanvas = canvas2d(512, 256);
    (function () {
      var x = aoCanvas.getContext('2d');
      x.clearRect(0, 0, 512, 256);
      var band = 46;
      function edge(x0, y0, x1, y1) {
        var g = x.createLinearGradient(x0, y0, x1, y1);
        g.addColorStop(0, 'rgba(0,0,0,0.42)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(0, 0, 512, 256);
      }
      edge(0, 0, 0, band);
      edge(0, 256, 0, 256 - band);
      edge(0, 0, band * 1.4, 0);
      edge(512, 0, 512 - band * 1.4, 0);
      // 袋口周围的阴影
      [[0, 0], [0, 256], [512, 0], [512, 256], [256, 0], [256, 256]].forEach(function (q) {
        var g = x.createRadialGradient(q[0], q[1], 2, q[0], q[1], 46);
        g.addColorStop(0, 'rgba(0,0,0,0.55)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = g;
        x.fillRect(q[0] - 60, q[1] - 60, 120, 120);
      });
    })();
    var aoTex = new THREE.CanvasTexture(aoCanvas);
    aoTex.colorSpace = THREE.SRGBColorSpace;
    // 台床（带孔，深度 0.06，藏在台呢下面）
    var slateGeo = new THREE.ExtrudeGeometry(clothShapeWithHoles(POCKET_HOLE), {
      depth: 0.06, bevelEnabled: false, steps: 1, curveSegments: 8
    });
    slate = new THREE.Mesh(slateGeo, slateMat);
    slate.rotation.x = -Math.PI / 2;
    slate.position.y = -0.11;
    slate.receiveShadow = true;
    scene.add(slate);

    var aoGeo = new THREE.ShapeGeometry(clothShapeWithHoles(POCKET_HOLE), 8);
    normalizeUV(aoGeo, A * 2, B * 2);
    var aoPlane = new THREE.Mesh(
      aoGeo,
      new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.95, depthWrite: false })
    );
    aoPlane.rotation.x = -Math.PI / 2;
    aoPlane.position.y = 0.0013;
    scene.add(aoPlane);

    P.POCKETS.forEach(function (p) {
      var mouth = p.r * 1.02;          // 袋口半径：和台呢开孔、库边缺口对齐
      var corner = p.kind === 'corner';

      // 漏斗内壁：从台呢高度往下收
      var funnel = new THREE.Mesh(
        new THREE.CylinderGeometry(mouth * 0.99, p.r * 0.46, 0.20, 32, 1, true),
        funnelMat
      );
      funnel.position.set(p.x, -0.098, p.z);
      scene.add(funnel);

      // 袋底（暗到发黑，才有「深」的感觉）
      var bottom = new THREE.Mesh(
        new THREE.CircleGeometry(p.r * 0.46, 20),
        new THREE.MeshBasicMaterial({ color: 0x000000 })
      );
      bottom.rotation.x = -Math.PI / 2;
      bottom.position.set(p.x, -0.196, p.z);
      scene.add(bottom);

      if (corner) {
        // 角袋：喇叭形的皮革袋嘴（下窄上宽），把袋口和库边自然接起来
        var housing = new THREE.Mesh(
          new THREE.CylinderGeometry(mouth + 0.016, mouth * 0.97, 0.026, 40, 1, true),
          pocketDS
        );
        housing.position.set(p.x, 0.013, p.z);
        housing.castShadow = true;
        housing.receiveShadow = true;
        scene.add(housing);
      } else {
        // 中袋：矮一点的同款袋嘴
        var lip = new THREE.Mesh(
          new THREE.CylinderGeometry(mouth + 0.010, mouth * 0.97, 0.018, 36, 1, true),
          pocketDS
        );
        lip.position.set(p.x, 0.009, p.z);
        lip.castShadow = true;
        scene.add(lip);
      }
    });

    /* ---------- 桌腿 + 地面 ---------- */
    var legMat = new THREE.MeshStandardMaterial({ color: 0x1d0f07, roughness: 0.62 });
    [[-A * 0.72, -B * 0.72], [A * 0.72, -B * 0.72], [-A * 0.72, B * 0.72], [A * 0.72, B * 0.72]].forEach(function (p) {
      var leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.1), legMat);
      leg.position.set(p[0], -0.36 - APRON_H, p[1]);
      leg.castShadow = true;
      scene.add(leg);
    });
    var floorMat = new THREE.MeshStandardMaterial({ color: 0x171310, roughness: 0.9 });
    var floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.72 - APRON_H;
    floor.receiveShadow = true;
    scene.add(floor);

    /* ---------- 球厅背景（免得俯视时四周一片纯黑） ---------- */
    (function backdrop() {
      var c = canvas2d(64, 512);
      var x = c.getContext('2d');
      var g = x.createLinearGradient(0, 0, 0, 512);
      g.addColorStop(0.00, '#0c1118');   // 天花板
      g.addColorStop(0.22, '#0b1017');
      g.addColorStop(0.38, '#0d1219');
      g.addColorStop(0.50, '#131a22');   // 墙面（受灯带照亮）
      g.addColorStop(0.58, '#171d25');
      g.addColorStop(0.70, '#0f141a');
      g.addColorStop(0.84, '#0a0d11');
      g.addColorStop(1.00, '#06080b');   // 地面方向
      x.fillStyle = g; x.fillRect(0, 0, 64, 512);
      // 远处灯带的暖光
      var gl = x.createRadialGradient(32, 268, 6, 32, 268, 190);
      gl.addColorStop(0, 'rgba(255,206,150,0.30)');
      gl.addColorStop(0.45, 'rgba(255,186,120,0.09)');
      gl.addColorStop(1, 'rgba(255,186,120,0)');
      x.fillStyle = gl; x.fillRect(0, 60, 64, 380);
      var tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      var sky = new THREE.Mesh(
        new THREE.SphereGeometry(11, 32, 20),
        new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false })
      );
      sky.position.y = 0.2;
      scene.add(sky);
    })();

    /* ---------- 球 ---------- */
    // 接触阴影：球下面一片柔和的黑色椭圆，3D 立体感几乎全靠它
    var shadowCanvas = canvas2d(128, 128);
    (function () {
      var x = shadowCanvas.getContext('2d');
      var g = x.createRadialGradient(64, 64, 2, 64, 64, 62);
      g.addColorStop(0, 'rgba(0,0,0,0.62)');
      g.addColorStop(0.45, 'rgba(0,0,0,0.34)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    })();
    var shadowTex = new THREE.CanvasTexture(shadowCanvas);
    var shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex, transparent: true, opacity: 0.85, depthWrite: false
    });
    var shadowGeo = new THREE.PlaneGeometry(R * 3.0, R * 3.0);

    var ballGeo = new THREE.SphereGeometry(R, 32, 24);
    var ballMeshes = {};
    var ballMats = {};
    var ballShadows = {};

    function ballMaterial(num) {
      if (ballMats[num]) return ballMats[num];
      var striped = num >= 9;
      var m = new THREE.MeshPhysicalMaterial({
        map: ballTexture(num, num === 0 ? 0xf6f4ea : P.COLORS[num], striped),
        roughness: num === 0 ? 0.16 : 0.22,
        metalness: 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
        envMapIntensity: 1.25
      });
      ballMats[num] = m;
      return m;
    }

    function ensureBall(num) {
      if (ballMeshes[num]) return ballMeshes[num];
      var mesh = new THREE.Mesh(ballGeo, ballMaterial(num));
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.userData.spin = new THREE.Quaternion();
      // 阴影单独放在场景里（不能挂在球上，否则会跟着球一起自转）
      var sh = new THREE.Mesh(shadowGeo, shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.set(0, 0.0024, 0);
      sh.renderOrder = 1;
      scene.add(sh);
      ballShadows[num] = sh;
      scene.add(mesh);
      ballMeshes[num] = mesh;
      return mesh;
    }

    /* ---------- 球杆 ---------- */
    var cueGroup = new THREE.Group();
    var shaftMat = new THREE.MeshStandardMaterial({ map: cueTexture(), roughness: 0.34, metalness: 0.05 });
    var buttMat = new THREE.MeshStandardMaterial({ color: 0x241209, roughness: 0.5 });
    var ferruleMat = new THREE.MeshStandardMaterial({ color: 0xf1efe6, roughness: 0.35 });
    var tipMat = new THREE.MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.7 });

    var shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0096, 0.0047, 1.30, 16), shaftMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.68;
    shaft.castShadow = true;
    cueGroup.add(shaft);

    var butt = new THREE.Mesh(new THREE.CylinderGeometry(0.0107, 0.0099, 0.24, 16), buttMat);
    butt.rotation.x = Math.PI / 2;
    butt.position.z = 1.46;
    butt.castShadow = true;
    cueGroup.add(butt);

    var ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.0047, 0.0048, 0.024, 12), ferruleMat);
    ferrule.rotation.x = Math.PI / 2;
    ferrule.position.z = 0.014;
    cueGroup.add(ferrule);

    var tip = new THREE.Mesh(new THREE.CylinderGeometry(0.0044, 0.0047, 0.010, 12), tipMat);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = -0.006;
    cueGroup.add(tip);

    cueGroup.visible = false;
    // 真球杆 1.45m，但手机竖屏视角里会甩到台外一大截，看着像根浮空的棍子。
    // 按 0.62 缩短，既保留木杆的观感，又不至于把画面劈成两半。
    cueGroup.scale.set(1.45, 1.45, 0.62);
    scene.add(cueGroup);

    /* ---------- 辅助线（虚线用实例化小方块绘制） ---------- */
    var DASH_MAX = 520;
    var dashGeo = new THREE.BoxGeometry(1, 0.0016, 0.011);
    function makeDash(color, opacity) {
      var mat = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity, depthWrite: false });
      var m = new THREE.InstancedMesh(dashGeo, mat, DASH_MAX);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.count = DASH_MAX;
      var zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (var i = 0; i < DASH_MAX; i++) m.setMatrixAt(i, zero);
      m.instanceMatrix.needsUpdate = true;
      scene.add(m);
      return m;
    }
    var dashCue = makeDash(0xffffff, 0.75);
    var dashObj = makeDash(0xffd24a, 0.8);
    var dashTangent = makeDash(0x6fd8ff, 0.6);

    // 幽灵球 / 目标环
    var ghostMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false });
    var ghostBall = new THREE.Mesh(new THREE.SphereGeometry(R * 1.0, 20, 14), ghostMat);
    ghostBall.visible = false;
    scene.add(ghostBall);

    var ringMat2 = new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
    var potRing = new THREE.Mesh(new THREE.RingGeometry(R * 1.8, R * 2.1, 32), ringMat2);
    potRing.rotation.x = -Math.PI / 2;
    potRing.visible = false;
    scene.add(potRing);

    var ghostCue = new THREE.Mesh(new THREE.SphereGeometry(R, 24, 18), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 }));
    ghostCue.visible = false;
    scene.add(ghostCue);

    /* 选中目标球的锁定环（点击球后高亮，呼吸动画） */
    var focusRing = new THREE.Mesh(
      new THREE.RingGeometry(R * 1.42, R * 1.72, 40),
      new THREE.MeshBasicMaterial({ color: 0x62e6ff, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })
    );
    focusRing.rotation.x = -Math.PI / 2;
    focusRing.visible = false;
    scene.add(focusRing);
    var focusOn = false, focusT = 0;

    /* ---------- 临时变量 ---------- */
    var _m4 = new THREE.Matrix4();
    var _q = new THREE.Quaternion();
    var _v3 = new THREE.Vector3();
    var _scale = new THREE.Vector3();
    var _up = new THREE.Vector3(0, 1, 0);

    function setDashes(mesh, polylines, dashLen, gapLen, y) {
      var count = 0;
      var m = _m4;
      for (var s = 0; s < polylines.length && count < DASH_MAX; s++) {
        var pl = polylines[s];
        for (var i = 0; i < pl.length - 1 && count < DASH_MAX; i++) {
          var x1 = pl[i][0], z1 = pl[i][1], x2 = pl[i + 1][0], z2 = pl[i + 1][1];
          var dx = x2 - x1, dz = z2 - z1;
          var len = Math.hypot(dx, dz);
          if (len < 1e-4) continue;
          var ux = dx / len, uz = dz / len;
          var ang = Math.atan2(ux, uz);
          for (var t = 0; t < len; t += dashLen + gapLen) {
            if (count >= DASH_MAX) break;
            var seg = Math.min(dashLen, len - t);
            var cx = x1 + ux * (t + seg / 2);
            var cz = z1 + uz * (t + seg / 2);
            _q.setFromAxisAngle(_up, ang);
            _v3.set(cx, y, cz);
            _scale.set(seg, 1, 1);
            m.compose(_v3, _q, _scale);
            mesh.setMatrixAt(count, m);
            count++;
          }
        }
      }
      for (var k = count; k < DASH_MAX; k++) {
        m.makeScale(0, 0, 0);
        mesh.setMatrixAt(k, m);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }

    /* ---------------- 摄像机控制 ---------------- */
    // table：整桌视角（竖屏下长边竖着，「从开球这头看过去」）
    // aim  ：过肩击球视角，从白球后方沿瞄准方向看
    // top  ：垂直俯视
    // free ：两指旋转的自由视角
    var HEAD_AZIM = -Math.PI / 2;      // 相机在 -X 那头（开球端），长边朝屏幕里延伸
    var cam = {
      mode: 'table',
      pos: new THREE.Vector3(0, 1.9, 0),
      target: new THREE.Vector3(0, 0, 0),
      desPos: new THREE.Vector3(0, 1.9, 0),
      desTarget: new THREE.Vector3(0, 0, 0),
      dist: 3.05,
      azim: HEAD_AZIM,
      elev: 0.62,
      fov: 42,
      smooth: 7.0,
      zoomMul: 1,
      baseDist: 3.05,
      fitElev: null,
      fitAzim: null
    };

    function sphericalFrom(dist, azim, elev) {
      return new THREE.Vector3(
        Math.sin(azim) * Math.cos(elev) * dist,
        Math.sin(elev) * dist,
        Math.cos(azim) * Math.cos(elev) * dist
      );
    }

    // 球台外框 8 个角点，用来算「刚好装下」的相机距离
    var FIT_PTS = (function () {
      var hx = A + 0.04 + RAIL_W, hz = B + 0.04 + RAIL_W;
      var pts = [];
      [-1, 1].forEach(function (sx) {
        [-1, 1].forEach(function (sz) {
          pts.push(new THREE.Vector3(sx * hx, 0.03, sz * hz));
          pts.push(new THREE.Vector3(sx * hx, -0.12, sz * hz));
        });
      });
      return pts;
    })();

    // 在给定仰角/方位角下，二分出「球台刚好占满画面」的距离
    var _fp = new THREE.Vector3();
    function fitFor(elev, azim) {
      var lo = 0.9, hi = 9.0, best = hi;
      for (var it = 0; it < 18; it++) {
        var mid = (lo + hi) * 0.5;
        var p = sphericalFrom(mid, azim, elev);
        camera.position.copy(p);
        camera.lookAt(0, 0.02, 0);
        camera.updateMatrixWorld(true);
        var mx = 0, my = 0;
        for (var i = 0; i < FIT_PTS.length; i++) {
          _fp.copy(FIT_PTS[i]).project(camera);
          if (Math.abs(_fp.x) > mx) mx = Math.abs(_fp.x);
          if (Math.abs(_fp.y) > my) my = Math.abs(_fp.y);
        }
        if (mx > 0.96 || my > 0.92) lo = mid;      // 装不下 → 拉远
        else { hi = mid; best = mid; }
      }
      return best;
    }

    // 竖屏靠得很近才装得下台面，必须放宽 FOV；横屏不需要这么夸张
    function applyFov() {
      var a = camera.aspect || 1;
      cam.fov = a < 0.80 ? 64 : (a < 1.30 ? 52 : 44);
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
    }
    // 竖屏要抬高视角，台面在画面里才够「长」；横屏可以压低一点，更有临场感
    function baseElev() {
      var a = camera.aspect || 1;
      return a < 0.80 ? 0.86 : 0.62;
    }
    // 竖屏时画面顶部大半是空的，把视线落点压低一点，台面整体往上挪，
    // 中间那块死区就没了（横屏不需要）
    function viewShiftY() {
      var a = camera.aspect || 1;
      return a < 0.80 ? -0.13 : 0.0;
    }

    // 距离按「当前方位」实时适配：颜色、比例都稳，同时不会在斜着看的时候把四角切掉。
    // 方位变化超过 0.12rad 才重算一次，避免瞄球拖动时一推一拉地抖。
    function angDiff(a, b) {
      var d = a - b;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    }
    function currentFit(azim) {
      if (cam.fitElev === null || Math.abs(cam.fitElev - cam.elev) > 0.02 ||
          cam.fitAzim === null || Math.abs(angDiff(cam.fitAzim, azim)) > 0.12) {
        cam.fitAzim = azim;
        cam.fitElev = cam.elev;
        cam.baseDist = fitFor(cam.elev, azim);
      }
      return cam.baseDist;
    }
    function fitMul() {
      var a = camera.aspect || 1;
      if (cam.mode === 'top') return 1.02;
      return a < 0.80 ? 0.96 : 0.98;     // 竖屏稍微收一点，保证近端库边和袋口都看得见
    }

    // 兼容旧调用：距离由适配算出，这里只作为倍率
    function setAimDistance(d) {
      cam.zoomMul = Math.max(0.6, Math.min(1.8, (d || 1.8) / 1.8));
    }

    function setMode(mode, cueBall, dirX, dirZ) {
      cam.mode = mode;
      if (mode === 'table') {
        cam.azim = HEAD_AZIM; cam.elev = baseElev(); cam.smooth = 7.0;
      } else if (mode === 'top') {
        cam.azim = HEAD_AZIM; cam.elev = 1.50; cam.smooth = 7.0;
      } else if (mode === 'aim') {
        cam.elev = baseElev(); cam.smooth = 6.0;
      } else if (mode === 'free') {
        cam.smooth = 9.0;
      }
      // 先落地 FOV 再算适配距离，否则 fitFor 用的是上一个模式的投影矩阵 → 画面被裁
      applyFov();
      cam.fitElev = null; cam.fitAzim = null;
      updateDesired(cueBall, dirX, dirZ);
    }

    function updateDesired(cueBall, dirX, dirZ) {
      var ty = 0.02 + viewShiftY();
      if (cam.mode === 'aim') {
        // 整桌可见 + 方位跟着瞄准方向走：
        // 相机永远站在「出杆方向的反面」看整张台子，球就被「转到正前方」
        var ax = dirX || 1, az = dirZ || 0;
        var l = Math.hypot(ax, az) || 1;
        ax /= l; az /= l;
        cam.azim = Math.atan2(-ax, -az);
      }
      var d = currentFit(cam.azim) * fitMul() * (cam.zoomMul || 1);
      cam.dist = d;

      if (cam.mode === 'table' || cam.mode === 'top' || cam.mode === 'free') {
        cam.desTarget.set(0, ty, 0);
        cam.desPos.copy(sphericalFrom(d, cam.azim, cam.elev));
        cam.desPos.y += ty;
        if (cam.mode === 'top' && cam.desPos.z > 0) cam.desPos.z = 0.001;
      } else if (cam.mode === 'aim') {
        cam.desTarget.set(0, ty, 0);
        cam.desPos.copy(sphericalFrom(d, cam.azim, cam.elev));
        cam.desPos.y += ty;
      }
    }

    function orbit(dx, dy) {
      cam.mode = 'free';
      cam.azim -= dx * 0.006;
      cam.elev = Math.max(0.10, Math.min(1.552, cam.elev + dy * 0.005));
      cam.fitElev = null; cam.fitAzim = null;
      updateDesired();
    }

    function zoom(f) {
      cam.zoomMul = Math.max(0.55, Math.min(2.4, (cam.zoomMul || 1) * f));
      updateDesired();
    }

    function resize(w, h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      applyFov();
      cam.fitElev = null; cam.fitAzim = null;
      updateDesired();
    }

    function updateCamera(dt, cueBall, dirX, dirZ) {
      updateDesired(cueBall, dirX, dirZ);
      var k = 1 - Math.exp(-cam.smooth * dt);
      cam.pos.lerp(cam.desPos, Math.min(1, k));
      cam.target.lerp(cam.desTarget, Math.min(1, k));
      camera.position.copy(cam.pos);
      camera.lookAt(cam.target);
      if (Math.abs(camera.fov - cam.fov) > 0.01) {
        camera.fov = cam.fov;
        camera.updateProjectionMatrix();
      }
      if (focusOn) {
        focusT += dt;
        var s = 1 + Math.sin(focusT * 4.6) * 0.10;
        focusRing.scale.set(s, s, 1);
        focusRing.material.opacity = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(focusT * 4.6));
      }
    }

    /* ---------------- 对外接口 ---------------- */
    var api = {
      renderer: renderer, scene: scene, camera: camera, cam: cam,
      setMode: setMode, orbit: orbit, zoom: zoom, resize: resize, updateCamera: updateCamera,
      setAimDistance: setAimDistance,

      /* 点击选中的目标球高亮（呼吸锁定环） */
      setFocusBall: function (x, z) {
        if (x == null || x === undefined) {
          focusOn = false; focusRing.visible = false; return;
        }
        if (!focusRing.visible || Math.abs(focusRing.position.x - x) > 1e-4 ||
            Math.abs(focusRing.position.z - z) > 1e-4) focusT = 0;
        focusRing.visible = true;
        focusRing.position.set(x, 0.0034, z);
        focusRing.scale.set(1, 1, 1);
        focusOn = true;
      },

      /* 球的位置/旋转同步 */
      syncBalls: function (balls, dt) {
        var visible = {};
        for (var i = 0; i < balls.length; i++) {
          var b = balls[i];
          var mesh = ensureBall(b.number);
          var sh = ballShadows[b.number];
          visible[b.number] = true;
          if (sh) {
            sh.visible = b.active;
            sh.position.set(b.x, 0.0024, b.z);
            var sc = b.active ? 1 : 0;
            sh.scale.set(sc, sc, sc);
            sh.material.opacity = 0.85;
          }
          if (b.active) {
            mesh.visible = true;
            mesh.position.set(b.x, R, b.z);
            // 依据角速度旋转球体，让号码真的转起来
            var w = Math.hypot(b.wx, b.wy, b.wz);
            if (w > 1e-3 && dt > 0) {
              _v3.set(b.wx / w, b.wy / w, b.wz / w);
              _q.setFromAxisAngle(_v3, w * dt);
              mesh.userData.spin.premultiply(_q);
              mesh.quaternion.copy(mesh.userData.spin);
            }
            mesh.scale.setScalar(1);
          } else if (b.pocketed) {
            // 落袋动画
            b.sink = Math.min(1, b.sink + dt * 2.6);
            var s = 1 - b.sink;
            var pk = b.sinkPocket;
            if (pk) {
              mesh.position.set(
                b.x + (pk.x - b.x) * Math.min(1, b.sink * 1.6),
                R - b.sink * 0.09,
                b.z + (pk.z - b.z) * Math.min(1, b.sink * 1.6)
              );
            }
            mesh.scale.setScalar(Math.max(0.001, s));
            mesh.visible = b.sink < 1;
          } else {
            mesh.visible = false;
          }
        }
        for (var num in ballMeshes) {
          if (!visible[num]) ballMeshes[num].visible = false;
        }
      },

      hideBalls: function () {
        for (var num in ballMeshes) ballMeshes[num].visible = false;
      },

      /* 球杆 */
      setCue: function (show, cueBall, dirX, dirZ, pull) {
        if (!show || !cueBall) { cueGroup.visible = false; return; }
        cueGroup.visible = true;
        var d = R + 0.004 + (pull || 0);
        var ry = Math.atan2(-dirX, -dirZ);
        cueGroup.rotation.y = ry;
        cueGroup.position.set(
          cueBall.x + Math.sin(ry) * d,
          R * 0.98,
          cueBall.z + Math.cos(ry) * d
        );
      },

      /* 辅助线 */
      drawAim: function (pred) {
        if (!pred) {
          setDashes(dashCue, [], 0.02, 0.014, 0.0032);
          setDashes(dashObj, [], 0.02, 0.014, 0.0034);
          setDashes(dashTangent, [], 0.02, 0.014, 0.0030);
          ghostBall.visible = false; potRing.visible = false;
          return;
        }
        setDashes(dashCue, pred.cbPath ? [pred.cbPath] : [], 0.022, 0.016, 0.0032);
        setDashes(dashObj, pred.obPath ? [pred.obPath] : [], 0.022, 0.016, 0.0034);
        setDashes(dashTangent, pred.tangentPath ? [pred.tangentPath] : [], 0.018, 0.02, 0.0030);

        if (pred.ghost) {
          ghostBall.visible = true;
          ghostBall.position.set(pred.ghost.x, R + 0.004, pred.ghost.z);
        } else ghostBall.visible = false;

        if (pred.potPocket) {
          potRing.visible = true;
          potRing.position.set(pred.potPocket.x, 0.0026, pred.potPocket.z);
        } else potRing.visible = false;
      },

      /* 摆球预览 */
      showGhostCue: function (x, z, valid) {
        if (x == null) { ghostCue.visible = false; return; }
        ghostCue.visible = true;
        ghostCue.position.set(x, R, z);
        ghostCue.material.color.setHex(valid === false ? 0xff4d4d : 0xffffff);
        ghostCue.material.opacity = valid === false ? 0.32 : 0.5;
      },

      /* 屏幕坐标 → 台面坐标 */
      pickCloth: function (clientX, clientY, rect) {
        var ndc = new THREE.Vector2(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        var rc = new THREE.Raycaster();
        rc.setFromCamera(ndc, camera);
        var plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
        var hit = new THREE.Vector3();
        if (rc.ray.intersectPlane(plane, hit)) return { x: hit.x, z: hit.z };
        return null;
      },

      /* 屏幕坐标 → 台球（用于点击选球） */
      pickBall: function (clientX, clientY, rect, balls) {
        var ndc = new THREE.Vector2(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        var rc = new THREE.Raycaster();
        rc.setFromCamera(ndc, camera);
        var best = null, bd = Infinity;
        for (var i = 0; i < balls.length; i++) {
          var b = balls[i];
          if (!b.active) continue;
          _v3.set(b.x, R, b.z);
          var d = rc.ray.distanceToPoint(_v3);
          if (d < R * 1.6 && d < bd) { bd = d; best = b; }
        }
        return best;
      },

      /* 自动降画质（老旧设备掉帧时关阴影、降分辨率） */
      setQuality: function (low) {
        if (low === this._low) return;
        this._low = low;
        renderer.setPixelRatio(low ? 1 : (LOWFX ? 1 : Math.min(window.devicePixelRatio || 1, 2)));
        renderer.shadowMap.enabled = LOWFX ? false : !low;
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        if (!low) {
          // 恢复时重新算一次适配距离（画质切换会改变投影）
          camera.updateProjectionMatrix();
        }
      },
      _low: false,

      render: function () { renderer.render(scene, camera); }
    };

    return api;
  }

  root.BL = root.BL || {};
  root.BL.View = { create: create };
})(typeof globalThis !== 'undefined' ? globalThis : this);
