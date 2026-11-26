
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const $ = (id) => document.getElementById(id);

  // ── 요소 ──
  const svg = $("candleClockSvg");
  const starsLayer = $("clockStarsLayer");
  const treeLayer = $("treeCandleLayer");
  const meltClipPath = $("meltClipPath");
  const candleWick = $("candleWick");
  const flameHalo = $("flameHalo");
  const flameGroup = $("flameGroup");

  const panel = $("controlPanel");
  const hourSlider = $("hourSlider");
  const minuteSlider = $("minuteSlider");
  const syncNowBtn = $("syncNowBtn");
  const fastForwardBtn = $("fastForwardBtn");

  const CENTER_X = 800;
  const CLOCK_CENTER_Y = 455;  
  const STAR_RING_RADIUS = 375; 

  const TREE_TOP_Y = 212;       
  const TREE_BASE_Y = 692;     
  const TREE_HEIGHT = TREE_BASE_Y - TREE_TOP_Y;
  const TIER_COUNT = 6;
  const TIER_STEP = TREE_HEIGHT / TIER_COUNT; 
  const LINE_STROKE = 9;

  const TREE_COLOR = "#70BA83";
  const WHITE_LINE_COLOR = "#FFFFFF";
  const PINK_LINE_COLOR = "#EB4D6C";
  const FAST_FORWARD_SPEED = 8; 

  let mode = "realtime"; 
  let simHour = 12;      
  let simMinute = 0;   
  let lastFrameTime = 0;
  let renderedHour = null;
  let renderedMinute = null;

  function svgEl(tag, attrs) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    return el;
  }

  function createRoundedStarPath(cx, cy, outerR, innerR) {
    const total = 10;
    const points = Array.from({ length: total }, (_, i) => {
      const angle = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 === 0 ? outerR : innerR;
      return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle) };
    });

    let d = "";
    points.forEach((curr, i) => {
      const prev = points[(i - 1 + total) % total];
      const next = points[(i + 1) % total];
      if (i === 0) d += `M ${((prev.x + curr.x) / 2).toFixed(2)} ${((prev.y + curr.y) / 2).toFixed(2)} `;
      d += `Q ${curr.x.toFixed(2)} ${curr.y.toFixed(2)} ${((curr.x + next.x) / 2).toFixed(2)} ${((curr.y + next.y) / 2).toFixed(2)} `;
    });
    return d + "Z";
  }

  const stars = [];
  function createStars() {
    for (let hour = 1; hour <= 12; hour++) {
      const angle = ((hour * 30 - 90) * Math.PI) / 180;
      const x = CENTER_X + STAR_RING_RADIUS * Math.cos(angle);
      const y = CLOCK_CENTER_Y + STAR_RING_RADIUS * Math.sin(angle);

      const g = svgEl("g", { class: "star-item inactive" });
      g.style.animationDelay = `${(hour % 4) * 0.45}s`;
      g.appendChild(svgEl("path", { d: createRoundedStarPath(x, y, 24, 12.5), fill: "#ffffff" }));
      starsLayer.appendChild(g);
      stars.push({ hour, element: g });
    }
  }

  function updateStars(currentHour) {
    stars.forEach(({ hour, element }) => {
      element.classList.toggle("active", hour <= currentHour);
      element.classList.toggle("inactive", hour > currentHour);
    });
  }

  const TIERS = Array.from({ length: TIER_COUNT }, (_, tier) => {
    const pinkLineY = TREE_TOP_Y + (tier + 1) * TIER_STEP;
    const overlap = tier === 0 ? 0 : 22;
    return {
      tier,
      tierTopY: TREE_TOP_Y + tier * TIER_STEP - overlap,
      tierBottomY: pinkLineY,
      topHalfWidth: tier === 0 ? 0 : 21 + (tier - 1) * 23,
      bottomHalfWidth: 58 + tier * 30,
      whiteLineY: pinkLineY - TIER_STEP * 0.5,
      pinkLineY,
    };
  });

  function tickLine(y, halfWidth, color) {
    return svgEl("line", {
      x1: (CENTER_X - halfWidth).toFixed(2),
      y1: y.toFixed(2),
      x2: (CENTER_X + halfWidth).toFixed(2),
      y2: y.toFixed(2),
      stroke: color,
      "stroke-width": LINE_STROKE,
      "stroke-linecap": "round",
    });
  }

  function createTree() {
    // 1단계: 초록색 단 본체
    TIERS.forEach(({ tier, tierTopY, tierBottomY, topHalfWidth, bottomHalfWidth }) => {
      const points = tier === 0
        ? [[CENTER_X, tierTopY], [CENTER_X - bottomHalfWidth, tierBottomY], [CENTER_X + bottomHalfWidth, tierBottomY]]
        : [[CENTER_X - topHalfWidth, tierTopY], [CENTER_X + topHalfWidth, tierTopY],
           [CENTER_X + bottomHalfWidth, tierBottomY], [CENTER_X - bottomHalfWidth, tierBottomY]];
      treeLayer.appendChild(svgEl("polygon", {
        points: points.map((p) => p.join(",")).join(" "),
        fill: TREE_COLOR,
        stroke: TREE_COLOR,
        "stroke-width": 3,
        "stroke-linejoin": "round",
      }));
    });

    TIERS.forEach(({ tierTopY, tierBottomY, topHalfWidth, bottomHalfWidth, whiteLineY, pinkLineY }) => {
      const progress = (whiteLineY - tierTopY) / (tierBottomY - tierTopY);
      const whiteHalfWidth = Math.max(
        4,
        topHalfWidth + (bottomHalfWidth - topHalfWidth) * progress - LINE_STROKE * 0.35
      );
      treeLayer.appendChild(tickLine(whiteLineY, whiteHalfWidth, WHITE_LINE_COLOR));
      treeLayer.appendChild(tickLine(pinkLineY, bottomHalfWidth * 1.005, PINK_LINE_COLOR));
    });
  }

  function getEdgeMetricsAtY(y) {
    for (const t of TIERS) {
      if (y <= t.pinkLineY + LINE_STROKE * 0.5) {
        const clampedY = Math.max(t.tierTopY, Math.min(t.tierBottomY, y));
        const frac = (clampedY - t.tierTopY) / (t.tierBottomY - t.tierTopY);
        return {
          halfW: t.topHalfWidth + (t.bottomHalfWidth - t.topHalfWidth) * frac,
          slopeX: (t.bottomHalfWidth - t.topHalfWidth) / (t.tierBottomY - t.tierTopY),
          distToTierBottom: Math.max(0, t.pinkLineY - LINE_STROKE * 0.5 - y),
        };
      }
    }
    const last = TIERS[TIERS.length - 1];
    return { halfW: last.bottomHalfWidth, slopeX: 0.45, distToTierBottom: 0 };
  }

  function updateCandleMelt(minutes) {
    const min = Math.max(0, Math.min(60, minutes));
    const lineHalf = LINE_STROKE / 2;
    const startY = TREE_TOP_Y - 4;
    const endY = TREE_BASE_Y + lineHalf + 2;
    const rawSurfaceY = TREE_TOP_Y + (min / 60) * (endY - TREE_TOP_Y);

    const offset = min === 0
      ? 0
      : lineHalf * Math.min(1, min / 2) * (1 - Math.max(0, (min - 55) / 5));
    const surfaceY = min === 0 ? startY : Math.min(endY, rawSurfaceY - offset);

    const bottomClipY = TREE_BASE_Y + 25;
    if (min <= 0.15) {
      meltClipPath.setAttribute("d", `M 400 ${bottomClipY} L 400 ${startY} L 1200 ${startY} L 1200 ${bottomClipY} Z`);
    } else {
      const { halfW, slopeX, distToTierBottom } = getEdgeMetricsAtY(surfaceY);
      const edgeHalfW = halfW + 1.8;
      const leftEdgeX = CENTER_X - edgeHalfW;
      const rightEdgeX = CENTER_X + edgeHalfW;

      const cornerDY = Math.max(0, Math.min(13, edgeHalfW * 0.35, distToTierBottom));
      const cornerDX = cornerDY * 1.15;
      const leftSlantX = leftEdgeX - slopeX * cornerDY;
      const rightSlantX = rightEdgeX + slopeX * cornerDY;
      const curveEndY = surfaceY + cornerDY;

      const flareSpan = Math.max(0, bottomClipY - curveEndY);
      const leftBottomX = leftSlantX - flareSpan * 2.8;
      const rightBottomX = rightSlantX + flareSpan * 2.8;

      meltClipPath.setAttribute("d", [
        `M ${leftBottomX.toFixed(2)} ${bottomClipY}`,
        `L ${leftSlantX.toFixed(2)} ${curveEndY.toFixed(2)}`,
        `Q ${leftEdgeX.toFixed(2)} ${surfaceY.toFixed(2)} ${(leftEdgeX + cornerDX).toFixed(2)} ${surfaceY.toFixed(2)}`,
        `L ${(rightEdgeX - cornerDX).toFixed(2)} ${surfaceY.toFixed(2)}`,
        `Q ${rightEdgeX.toFixed(2)} ${surfaceY.toFixed(2)} ${rightSlantX.toFixed(2)} ${curveEndY.toFixed(2)}`,
        `L ${rightBottomX.toFixed(2)} ${bottomClipY}`,
        "Z",
      ].join(" "));
    }
    const anchorY = min === 0 ? TREE_TOP_Y : surfaceY;
    const endBurn = Math.max(0, (min - 58.5) / 1.5);
    const wickTopY = anchorY - (16 - 9 * endBurn);
    const maxWickBottomY = TREE_BASE_Y + lineHalf - 0.5;
    const wickBottomY = Math.max(wickTopY + 4, Math.min(anchorY + 12, maxWickBottomY));

    candleWick.setAttribute("y", wickTopY.toFixed(2));
    candleWick.setAttribute("height", (wickBottomY - wickTopY).toFixed(2));
    flameGroup.setAttribute("transform", `translate(${CENTER_X}, ${(wickTopY + 1).toFixed(2)})`);
    flameHalo.setAttribute("cy", (wickTopY - 23).toFixed(2));
  }

  function render() {
    if (simHour !== renderedHour) {
      updateStars(simHour);
      renderedHour = simHour;
    }
    if (simMinute !== renderedMinute) {
      updateCandleMelt(simMinute);
      svg.setAttribute("aria-label", `${simHour}시 ${Math.floor(simMinute)}분`);
      renderedMinute = simMinute;
    }
    updateControls();
  }

  function updateControls() {
    if (panel.hidden || mode === "manual") return;
    hourSlider.value = simHour;
    minuteSlider.value = simMinute.toFixed(1);
  }

  function tick(now) {
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;

    if (mode === "realtime") {
      const date = new Date();
      simHour = date.getHours() % 12 || 12;
      simMinute = date.getMinutes() + date.getSeconds() / 60;
    } else if (mode === "fastforward") {
      simMinute += dt * FAST_FORWARD_SPEED;
      if (simMinute >= 60) {
        simMinute %= 60;
        simHour = simHour >= 12 ? 1 : simHour + 1;
      }
    }

    render();
    requestAnimationFrame(tick);
  }

  function setMode(next) {
    mode = next;
    fastForwardBtn.textContent = mode === "fastforward" ? "멈춰!!" : "빨리 녹아라~";
  }

  hourSlider.addEventListener("input", (e) => {
    setMode("manual");
    simHour = parseInt(e.target.value, 10);
  });

  minuteSlider.addEventListener("input", (e) => {
    setMode("manual");
    simMinute = parseFloat(e.target.value);
  });

  syncNowBtn.addEventListener("click", () => setMode("realtime"));

  fastForwardBtn.addEventListener("click", () => {
    setMode(mode === "fastforward" ? "manual" : "fastforward");
  });

    /* ───────────── 패널 드래그 ───────────── */

  const stage = panel.parentElement;
  let drag = null;

  // 패널이 화면(스테이지) 밖으로 나가지 않게 위치를 제한
  function movePanel(left, top) {
    const maxLeft = Math.max(0, stage.clientWidth - panel.offsetWidth);
    const maxTop = Math.max(0, stage.clientHeight - panel.offsetHeight);
    panel.style.left = `${Math.min(maxLeft, Math.max(0, left))}px`;
    panel.style.top = `${Math.min(maxTop, Math.max(0, top))}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  panel.addEventListener("pointerdown", (e) => {
    if (e.target.closest("input, button")) return; // 슬라이더·버튼은 원래대로 동작
    drag = { x: e.clientX, y: e.clientY, left: panel.offsetLeft, top: panel.offsetTop };
    panel.setPointerCapture(e.pointerId);
    panel.classList.add("is-dragging");
  });

  panel.addEventListener("pointermove", (e) => {
    if (drag) movePanel(drag.left + e.clientX - drag.x, drag.top + e.clientY - drag.y);
  });

  const endDrag = () => {
    drag = null;
    panel.classList.remove("is-dragging");
  };
  panel.addEventListener("pointerup", endDrag);
  panel.addEventListener("pointercancel", endDrag);

  // 창 크기가 바뀌면 옮겨 둔 패널이 밖으로 밀려나지 않게 다시 맞춤
  window.addEventListener("resize", () => {
    if (panel.style.left && !panel.hidden) movePanel(panel.offsetLeft, panel.offsetTop);
  });
  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && (e.key === "0" || e.code === "Digit0")) {
      e.preventDefault();
      panel.hidden = !panel.hidden;
    }
  });

  createStars();
  createTree();
  lastFrameTime = performance.now();
  requestAnimationFrame(tick);
})();
