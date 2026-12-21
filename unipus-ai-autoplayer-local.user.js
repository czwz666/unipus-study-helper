// ==UserScript==
// @name         U校园AI自动刷时长工具
// @namespace    https://github.com/uxudjs/UnipusAIAutoPlayer
// @version      5.2.21.2
// @description  U校园学习小助手：识别课程目录与任务、按节奏自动播放与等待、实时进度看板并协同 AI 答题。
// @author       uxudjs
// @match        https://ucontent.unipus.cn/*
// @match        https://ipub.unipus.cn/*
// @icon         https://ucontent.unipus.cn/favicon.ico
// @grant        none
// @run-at       document-end
// @homepage     https://github.com/uxudjs/UnipusAIAutoPlayer
// @homepageURL  https://github.com/uxudjs/UnipusAIAutoPlayer
// @supportURL   https://github.com/uxudjs/UnipusAIAutoPlayer/issues
// @license      https://github.com/uxudjs/UnipusAIAutoPlayer/blob/main/LICENSE
// @updateURL    https://cdn.jsdelivr.net/gh/czwz666/unipus-study-helper@main/unipus-ai-autoplayer-local.user.js
// @downloadURL  https://cdn.jsdelivr.net/gh/czwz666/unipus-study-helper@main/unipus-ai-autoplayer-local.user.js
// ==/UserScript==

(function () {
  "use strict";

  const DEFAULT_TOTAL_MINUTES = 60;
  const IS_IFRAME = window.self !== window.top;
  const IS_IPUB = location.hostname.includes("ipub.unipus.cn");

  const VIDEO_PLAYBACK_RATES = [1, 1.25, 1.5, 2, 3, 4];
  const VIDEO_MESSAGE_ORIGINS = [
    "https://ucontent.unipus.cn",
    "https://ipub.unipus.cn",
  ];
  let videoPlaybackRate = 1;
  let videoRateEnabled = false;
  const videoRateTargets = new Set();
  const videoRateObservers = new Map();
  const videoRateFrames = new Set();

  function normalizeVideoPlaybackRate(value) {
    const rate = Number(value);
    return VIDEO_PLAYBACK_RATES.includes(rate) ? rate : 1;
  }

  function applyVideoPlaybackRate(video, rate) {
    try {
      if (video.defaultPlaybackRate !== rate) video.defaultPlaybackRate = rate;
      if (video.playbackRate !== rate) video.playbackRate = rate;
    } catch (e) {}
  }

  function onVideoRateEvent(e) {
    if (!videoRateEnabled || e.target?.tagName !== "VIDEO") return;
    videoRateTargets.add(e.target);
    applyVideoPlaybackRate(e.target, videoPlaybackRate);
  }

  function sendVideoRateToFrames() {
    document.querySelectorAll("iframe").forEach((iframe) => {
      try {
        iframe.contentWindow?.postMessage(
          {
            type: "UAI_CMD",
            cmd: "SET_VIDEO_RATE",
            enabled: videoRateEnabled,
            playbackRate: videoPlaybackRate,
          },
          "*",
        );
      } catch (e) {}
    });
  }

  // 同源页面直接设置倍速，跨域页面通过消息交给 iframe 内的脚本处理
  function refreshVideoPlaybackRate() {
    if (!videoRateEnabled) return;
    const documents = new Set();
    const frames = new Set();
    function scan(doc) {
      if (!doc || !doc.documentElement || documents.has(doc)) return;
      documents.add(doc);
      doc.querySelectorAll("video").forEach((video) => {
        videoRateTargets.add(video);
        applyVideoPlaybackRate(video, videoPlaybackRate);
      });
      doc.querySelectorAll("iframe").forEach((iframe) => {
        frames.add(iframe);
        if (!videoRateFrames.has(iframe)) {
          iframe.addEventListener("load", refreshVideoPlaybackRate);
          videoRateFrames.add(iframe);
        }
        try {
          scan(iframe.contentDocument);
        } catch (e) {}
      });
    }
    scan(document);
    videoRateObservers.forEach((observer, doc) => {
      if (documents.has(doc)) return;
      observer.disconnect();
      ["loadedmetadata", "play", "ratechange"].forEach((type) =>
        doc.removeEventListener(type, onVideoRateEvent, true),
      );
      videoRateObservers.delete(doc);
    });
    documents.forEach((doc) => {
      if (videoRateObservers.has(doc)) return;
      ["loadedmetadata", "play", "ratechange"].forEach((type) =>
        doc.addEventListener(type, onVideoRateEvent, true),
      );
      const observer = new MutationObserver((mutations) => {
        const changed = mutations.some((mutation) =>
          [...mutation.addedNodes, ...mutation.removedNodes].some(
            (node) =>
              node.nodeType === 1 &&
              (node.matches("video, iframe") ||
                node.querySelector("video, iframe")),
          ),
        );
        if (changed) refreshVideoPlaybackRate();
      });
      observer.observe(doc.documentElement, { childList: true, subtree: true });
      videoRateObservers.set(doc, observer);
    });
    videoRateFrames.forEach((iframe) => {
      if (frames.has(iframe)) return;
      iframe.removeEventListener("load", refreshVideoPlaybackRate);
      videoRateFrames.delete(iframe);
    });
    videoRateTargets.forEach((video) => {
      if (!video.isConnected || !documents.has(video.ownerDocument)) {
        videoRateTargets.delete(video);
      }
    });
    sendVideoRateToFrames();
  }

  function setVideoPlaybackRate(enabled, value) {
    videoRateEnabled = enabled === true;
    videoPlaybackRate = normalizeVideoPlaybackRate(value);
    if (videoRateEnabled) {
      refreshVideoPlaybackRate();
      return;
    }
    videoRateObservers.forEach((observer, doc) => {
      observer.disconnect();
      ["loadedmetadata", "play", "ratechange"].forEach((type) =>
        doc.removeEventListener(type, onVideoRateEvent, true),
      );
    });
    videoRateObservers.clear();
    videoRateFrames.forEach((iframe) =>
      iframe.removeEventListener("load", refreshVideoPlaybackRate),
    );
    videoRateFrames.clear();
    videoRateTargets.forEach((video) => applyVideoPlaybackRate(video, 1));
    videoRateTargets.clear();
    sendVideoRateToFrames();
  }

  window.addEventListener("message", (e) => {
    if (!e.data || !VIDEO_MESSAGE_ORIGINS.includes(e.origin)) return;
    if (e.data.type === "UAI_CMD" && e.data.cmd === "SET_VIDEO_RATE") {
      if (!IS_IFRAME || e.source !== window.parent) return;
      setVideoPlaybackRate(e.data.enabled, e.data.playbackRate);
    } else if (e.data.type === "UAI_VIDEO_RATE_READY") {
      const isChild = [...document.querySelectorAll("iframe")].some(
        (iframe) => iframe.contentWindow === e.source,
      );
      if (!isChild) return;
      try {
        e.source.postMessage(
          {
            type: "UAI_CMD",
            cmd: "SET_VIDEO_RATE",
            enabled: videoRateEnabled,
            playbackRate: videoPlaybackRate,
          },
          e.origin,
        );
      } catch (e) {}
    }
  });

  if (IS_IFRAME) {
    try {
      window.parent.postMessage({ type: "UAI_VIDEO_RATE_READY" }, "*");
    } catch (e) {}
  }

  const safeText = (v) =>
    typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";

  const pickName = (el) => {
    return safeText(el?.title || el?.innerText || el?.textContent);
  };

  const pickClickable = (root) => {
    if (!root) return null;
    if (root.classList && root.classList.contains("pc-slider-menu-node")) {
      const s = root.querySelector("span");
      if (s) return s;
    }
    const checks = [
      ".pc-menu-node-name",
      ".ant-tree-node-content-wrapper",
      ".ant-menu-title-content",
    ];
    for (const sel of checks) {
      const el = root.querySelector ? root.querySelector(sel) : null;
      if (el) return el;
    }
    if (root.querySelector) {
      const allBtns = root.querySelectorAll('a[role="button"]');
      for (const btn of allBtns) {
        if (btn.querySelector("span")) return btn;
      }
      const fb = root.querySelector('a[role="button"]');
      if (fb) return fb;
    }
    const d = root.querySelector ? root.querySelector("a") : null;
    if (d) return d;
    const s2 = root.querySelector ? root.querySelector("span") : null;
    if (s2) return s2;
    return root;
  };

  function clickIKnow() {
    const buttons = document.querySelectorAll(
      ".know-box .iKnow,.system-info-cloud-modal .system-info-cloud-ok-button,.ipublish-modal-footer-ok",
    );
    for (const button of buttons) {
      const modal = button.closest(".know-box,.system-info-cloud-modal,[role=dialog],.ipublish-modal");
      if (!modal || button.disabled || button.getAttribute("aria-disabled") === "true" ||
          !button.getClientRects().length ||
          (button.checkVisibility && !button.checkVisibility({ opacityProperty: true, visibilityProperty: true }))) continue;
      const label = safeText(button.innerText).replace(/\s/g, "");
      const message = safeText(modal.innerText);
      const courseInfo = /学习时间|是否必修|过关条件|解锁条件/.test(message);
      if (label === "我知道了" && (courseInfo || button.matches(".know-box .iKnow"))) button.click();
    }
  }

  document.addEventListener("unipus:course-notice", clickIKnow);

  function getMenuList(doc) {
    doc = doc || document;
    let nodes = [];

    const containerSelectors = [
      ".pc-slider-menu-container.show .pc-slider-content-menu",
      ".pc-slier-menu-container.show .pc-slider-content-menu",
      ".pc-slider-menu-container .pc-slider-content-menu",
      ".pc-slier-menu-container .pc-slider-content-menu",
      "#part-menu-view .pc-slider-content-menu",
      "#part-menu-view .ant-tree",
      "#part-menu-view",
      ".pc-slider-content-menu",
      ".ant-tree",
      '[role="tree"]',
      ".ant-menu",
      ".menuRightTabContent",
    ];

    let menuContainer = null;
    for (const sel of containerSelectors) {
      try {
        menuContainer = doc.querySelector(sel);
        if (menuContainer) break;
      } catch (e) {}
    }
    const treeMenuContainer = menuContainer
      ? null
      : doc.querySelector(
          '[class^="i-tree-menu_tree-menu__"], [class*=" i-tree-menu_tree-menu__"]',
        );
    menuContainer ||= treeMenuContainer;
    if (!menuContainer) return [];

    const pushNode = (unitName, sectionName, microName, element) => {
      const micro = safeText(microName);
      if (!micro || !element) return;
      nodes.push({
        unit: safeText(unitName),
        section: safeText(sectionName),
        micro,
        element,
      });
    };

    try {
      menuContainer.querySelectorAll(".pc-slider-menu-unit").forEach((unit) => {
        const unitName =
          unit.querySelector(".unit-label-item")?.title ||
          unit.querySelector(".unit-label-item")?.innerText ||
          "";
        const unitRoot = unit.parentElement || menuContainer;
        unitRoot.querySelectorAll(".pc-slider-menu-node").forEach((node) => {
          if (node.closest(".pc-slider-menu-section")) return;
          const clickable = pickClickable(node);
          const microName = pickName(clickable) || pickName(node);
          pushNode(unitName, "", microName, clickable);
        });
        unitRoot
          .querySelectorAll(".pc-slider-menu-section")
          .forEach((section) => {
            const sectionName =
              section.querySelector("span")?.title ||
              section.querySelector("span")?.innerText ||
              "";
            const sectionRoot = section.parentElement || unitRoot;
            sectionRoot
              .querySelectorAll(".pc-slider-menu-micro")
              .forEach((micro) => {
                const clickable = pickClickable(micro);
                const microName =
                  micro.querySelector(".pc-menu-node-name")?.title ||
                  micro.querySelector(".pc-menu-node-name")?.innerText ||
                  pickName(clickable);
                pushNode(unitName, sectionName, microName, clickable);
              });
          });
      });
    } catch (e) {}
    if (nodes.length > 0) return nodes;

    try {
      let curUnit = "",
        curSection = "";
      const seen = new Set();
      const items = menuContainer.querySelectorAll(
        ".pc-slider-menu-unit, .pc-slider-menu-section, .pc-slider-menu-micro, .pc-slider-menu-node",
      );
      items.forEach((el) => {
        if (!el || !el.classList) return;
        if (el.classList.contains("pc-slider-menu-unit")) {
          curUnit =
            el.querySelector(".unit-label-item")?.title ||
            el.querySelector(".unit-label-item")?.innerText ||
            "";
          return;
        }
        if (el.classList.contains("pc-slider-menu-section")) {
          curSection =
            el.querySelector("span")?.title ||
            el.querySelector("span")?.innerText ||
            "";
          return;
        }
        if (
          el.classList.contains("pc-slider-menu-micro") ||
          el.classList.contains("pc-slider-menu-node")
        ) {
          const clickable = pickClickable(el);
          const microName = pickName(clickable) || pickName(el);
          const key = `${safeText(curUnit)}|${safeText(curSection)}|${safeText(microName)}`;
          if (!microName || seen.has(key)) return;
          seen.add(key);
          pushNode(curUnit, curSection, microName, clickable);
        }
      });
    } catch (e) {}
    if (nodes.length > 0) return nodes;

    try {
      const treeRoot =
        menuContainer.querySelector(".ant-tree") ||
        menuContainer.querySelector('[role="tree"]') ||
        menuContainer;
      let candidates = Array.from(
        treeRoot.querySelectorAll('[role="treeitem"]'),
      );
      if (!candidates.length)
        candidates = Array.from(
          treeRoot.querySelectorAll(".ant-tree-treenode"),
        );
      if (!candidates.length)
        candidates = Array.from(
          treeRoot.querySelectorAll(".ant-menu-item, .ant-menu-submenu-title"),
        );

      const baseLeft = treeRoot.getBoundingClientRect
        ? treeRoot.getBoundingClientRect().left
        : 0;

      const rows = [];
      candidates.forEach((node) => {
        const clickable = pickClickable(node);
        if (!clickable || !clickable.getBoundingClientRect) return;
        const name = pickName(clickable);
        if (!name) return;
        const rect = clickable.getBoundingClientRect();
        if (!rect || rect.width === 0 || rect.height === 0) return;
        const indent = Math.max(0, Math.round(rect.left - baseLeft));
        const ariaLevel = node.getAttribute
          ? parseInt(node.getAttribute("aria-level") || "", 10)
          : NaN;
        const expanded = node.getAttribute
          ? node.getAttribute("aria-expanded")
          : null;
        rows.push({ node, clickable, name, indent, ariaLevel, expanded });
      });

      if (rows.length > 0) {
        const indents = Array.from(new Set(rows.map((r) => r.indent))).sort(
          (a, b) => a - b,
        );
        const levelByIndent = (indent) => {
          if (!indents.length) return 3;
          let bestIdx = 0,
            bestDiff = Math.abs(indent - indents[0]);
          for (let i = 1; i < indents.length; i++) {
            const d = Math.abs(indent - indents[i]);
            if (d < bestDiff) {
              bestDiff = d;
              bestIdx = i;
            }
          }
          return Math.min(6, bestIdx + 1);
        };

        const stack = [];
        const seen = new Set();
        const leafs = [],
          all = [];
        rows.forEach((r) => {
          let level = Number.isFinite(r.ariaLevel)
            ? r.ariaLevel
            : levelByIndent(r.indent);
          if (!Number.isFinite(level) || level < 1) level = 1;
          stack[level - 1] = r.name;
          stack.length = level;
          const unitName = stack[0] || "";
          const sectionName = stack[1] || "";
          const microName = stack.slice(2).join(" / ") || r.name;
          const key = `${safeText(unitName)}|${safeText(sectionName)}|${safeText(microName)}`;
          if (!seen.has(key)) {
            seen.add(key);
            const item = {
              unit: safeText(unitName),
              section: safeText(sectionName),
              micro: safeText(microName),
              element: r.clickable,
            };
            all.push(item);
            const isParent = r.expanded === "true" || r.expanded === "false";
            const isLeafByClass =
              r.node.classList &&
              (r.node.classList.contains("ant-tree-treenode-leaf-last") ||
                r.node.classList.contains("ant-tree-treenode-leaf"));
            if (!isParent || isLeafByClass) leafs.push(item);
          }
        });
        nodes = leafs.length > 0 ? leafs : all;
      }
    } catch (e) {}
    if (nodes.length > 0) return nodes;

    try {
      const firstItem = (treeMenuContainer || doc).querySelector(
        'li[role="menuitem"]',
      );
      const menuRoot = firstItem ? firstItem.closest('ul[role="menu"]') : null;
      if (menuRoot && (!treeMenuContainer || treeMenuContainer.contains(menuRoot))) {
        const seen = new Set();
        function traverseTree(ul, ancestors) {
          if (!ul || ul.nodeType !== 1) return;
          const items = [];
          for (let c = ul.firstElementChild; c; c = c.nextElementSibling) {
            if (c.tagName === "LI" && c.getAttribute("role") === "menuitem")
              items.push(c);
          }
          items.forEach((li) => {
            let titleBtn = null;
            const allAnchors = li.querySelectorAll('a[role="button"]');
            for (const a of allAnchors) {
              if (a.querySelector("span")) {
                titleBtn = a;
                break;
              }
            }
            if (!titleBtn) titleBtn = li.querySelector('a[role="button"]');
            if (!titleBtn) return;
            const titleSpan = titleBtn.querySelector("span");
            const name = safeText(
              titleSpan ? titleSpan.textContent : titleBtn.textContent,
            );
            if (!name) return;
            let nestedUl = null;
            for (let c = li.firstElementChild; c; c = c.nextElementSibling) {
              if (c.tagName === "UL" && c.getAttribute("role") === "menu") {
                nestedUl = c;
                break;
              }
            }
            const newAncestors = ancestors.concat([name]);
            if (nestedUl) {
              traverseTree(nestedUl, newAncestors);
            } else {
              const unitName = newAncestors[0] || "";
              const sectionName =
                newAncestors.length > 2 ? newAncestors[1] : "";
              const microName =
                newAncestors.length > 2
                  ? newAncestors.slice(2).join(" / ")
                  : newAncestors[1] || name;
              const key = `${safeText(unitName)}|${safeText(sectionName)}|${safeText(microName)}`;
              if (!seen.has(key)) {
                seen.add(key);
                pushNode(unitName, sectionName, microName, titleBtn);
              }
            }
          });
        }
        traverseTree(menuRoot, []);
      }
    } catch (e) {}

    // Strategy 5: u3menu CSS-module 结构 (AI 版课本)
    try {
      const menuLists = menuContainer.querySelectorAll("ul.menu--u3menu-3Xu4h");
      if (menuLists.length > 0) {
        const seen = new Set();
        menuLists.forEach((ul) => {
          let curUnit = "";
          const unitLi = ul.querySelector("li.unit");
          if (unitLi) {
            const titleEl = unitLi.querySelector(".menu--nolinkText-1gzNf");
            if (titleEl) curUnit = pickName(titleEl);
          }
          ul.querySelectorAll("li.group.courseware").forEach((li) => {
            const link = li.querySelector("span.name a");
            if (!link) return;
            const name = pickName(link);
            if (!name) return;
            const key = curUnit + "|" + name;
            if (seen.has(key)) return;
            seen.add(key);
            pushNode(curUnit, "", name, link);
          });
        });
      }
    } catch (e) {}
    if (nodes.length > 0) return nodes;

    return nodes;
  }

  const CATALOG_ACTIVE_SEL = '[class*="pc-menu-activity"],.ant-tree-node-selected,.ant-menu-item-selected,[aria-current="true"],[aria-current="page"],[aria-selected="true"]';
  const CATALOG_ROW_SEL = 'li.group.courseware,li[role="menuitem"],[role="treeitem"],.ant-tree-treenode,.ant-menu-item,.pc-slider-menu-micro,.pc-slider-menu-node';
  const CATALOG_DONE_TOK_RE = /(?:^|[-_])(status-circle-all|pass|passed|finish|finished|complete|completed|done)(?:$|[-_])/i;
  const CATALOG_HALF_TOK_RE = /(?:^|[-_])(status-circle-half|partial|in-progress)(?:$|[-_])/i;
  const CATALOG_ACTIVE_TOK_RE = /(?:^|[-_])(active|current|selected|activity)(?:$|[-_])/i;

  function inspectCatalogRowStatus(rowEl) {
    if (!rowEl || rowEl.nodeType !== 1) {
      return { hasCircle: false, hasStatus: false, isDone: false, isHalf: false, isActive: false };
    }
    const tokens = [];
    const nodes = [rowEl, ...rowEl.querySelectorAll("[class]")];
    for (const node of nodes) {
      const cls = typeof node.className === "string" ? node.className : (node.getAttribute?.("class") || "");
      for (const tok of cls.split(/\s+/)) {
        if (tok) tokens.push(tok);
      }
    }
    let badgeDone = false;
    let badgeHalf = false;
    let badgePending = false;
    for (const badge of rowEl.querySelectorAll("span,em,i,[class*='status'],[class*='state'],[class*='badge'],[class*='tip']")) {
      if (badge.children.length > 0) continue;
      const t = safeText(badge.textContent);
      if (!t || t.length > 8) continue;
      if (/^(?:已完成|已学完|已通过|已达标)$/.test(t)) badgeDone = true;
      else if (/^(?:学习中|进行中)$/.test(t)) badgeHalf = true;
      else if (/^(?:未开始|未完成)$/.test(t)) badgePending = true;
    }
    const hasCircle = Boolean(
      rowEl.matches?.('[class*="status-circle"]') || rowEl.querySelector('[class*="status-circle"]'),
    );
    const isDone = Boolean(
      rowEl.matches?.('[class*="status-circle-all"]') ||
      rowEl.querySelector('[class*="status-circle-all"]') ||
      badgeDone ||
      tokens.some((tok) => CATALOG_DONE_TOK_RE.test(tok) && !/incomplete|unfinished|unpass|half/i.test(tok)),
    );
    const isHalf = !isDone && Boolean(
      rowEl.matches?.('[class*="status-circle-half"]') ||
      rowEl.querySelector('[class*="status-circle-half"]') ||
      badgeHalf ||
      tokens.some((tok) => CATALOG_HALF_TOK_RE.test(tok)),
    );
    const hasStatus = hasCircle || isDone || isHalf || badgePending;
    const activeNodes = [rowEl, ...rowEl.querySelectorAll(":scope > a, :scope > div, :scope > span, .pc-slider-menu-node")];
    const isActive = Boolean(
      rowEl.matches?.(CATALOG_ACTIVE_SEL) ||
      rowEl.closest?.(CATALOG_ACTIVE_SEL) ||
      rowEl.querySelector(CATALOG_ACTIVE_SEL) ||
      activeNodes.some((node) => {
        const cls = typeof node.className === "string" ? node.className : (node.getAttribute?.("class") || "");
        return cls.split(/\s+/).some((tok) => tok && CATALOG_ACTIVE_TOK_RE.test(tok) && !/inactive/i.test(tok));
      }),
    );
    return { hasCircle, hasStatus, isDone, isHalf, isActive };
  }

  function collectDocCatalogRows(doc) {
    if (!doc || !doc.querySelectorAll) return { rows: [], hasCollapsedUnits: false };
    const menuScope = doc.querySelector(
      ".pc-slider-menu-container.show .pc-slider-content-menu, .pc-slier-menu-container.show .pc-slider-content-menu, " +
      ".pc-slider-menu-container, .pc-slier-menu-container, #part-menu-view, .pc-slider-content-menu, " +
      ".ant-tree, [role='tree'], .ant-menu, .menuRightTabContent, [class*='i-tree-menu_tree-menu__']",
    );
    const hasCollapsedUnits = Boolean(
      menuScope &&
      [...menuScope.querySelectorAll(".ant-collapse-item:not(.ant-collapse-item-active), .ant-menu-submenu:not(.ant-menu-submenu-open)")].some(
        (panelEl) => !panelEl.querySelector(".pc-slider-menu-micro, .pc-slider-menu-node, li.group.courseware, li[role='menuitem'], [role='treeitem'], .ant-tree-treenode"),
      ),
    );
    const sliderCandidates = [...doc.querySelectorAll(".pc-slider-menu-micro, .pc-slider-menu-node")];
    const sliderRows = sliderCandidates.filter((el) => {
      if (el.classList.contains("pc-slider-menu-micro")) {
        return !el.querySelector(".pc-slider-menu-micro");
      }
      if (el.closest(".pc-slider-menu-micro") || el.closest(".pc-slider-menu-unit")) return false;
      if (el.querySelector(".pc-slider-menu-micro, .pc-slider-menu-node")) return false;
      const inSection = Boolean(el.closest(".pc-slider-menu-section"));
      const hasOwnCircle = Boolean(el.querySelector('[class*="pc-slider-menu-status-circle"]'));
      return !inSection || hasOwnCircle;
    });
    if (sliderRows.length > 0) {
      let inspected = sliderRows.map((el) => inspectCatalogRowStatus(el));
      if (inspected.some((item) => item.hasCircle)) {
        inspected = inspected.filter((item) => item.hasCircle);
      }
      return { rows: inspected, hasCollapsedUnits };
    }
    const list = getMenuList(doc);
    if (!list.length) return { rows: [], hasCollapsedUnits };
    const seen = new Set();
    const fallbackRows = [];
    for (const item of list) {
      if (!(item.element instanceof Element)) continue;
      const row = item.element.closest(CATALOG_ROW_SEL) || item.element;
      if (seen.has(row)) continue;
      seen.add(row);
      fallbackRows.push(inspectCatalogRowStatus(row));
    }
    return { rows: fallbackRows, hasCollapsedUnits };
  }

  if (IS_IFRAME || IS_IPUB) {

    function serializeMenuList(nodes) {
      return nodes.map((n, i) => {
        let isId = false;
        let path = "";
        if (n.element) {
          if (n.element.id) {
            path = n.element.id;
            isId = true;
          } else {
            const uid = "uai-node-" + Date.now() + "-" + i;
            n.element.id = uid;
            path = uid;
            isId = true;
          }
        }
        const rowEl = n.element instanceof Element
          ? n.element.closest(CATALOG_ROW_SEL) || n.element
          : null;
        const st = rowEl
          ? inspectCatalogRowStatus(rowEl)
          : { hasStatus: false, isDone: false, isHalf: false, isActive: false };
        return {
          unit: n.unit,
          section: n.section,
          micro: n.micro,
          path,
          isId,
          hasStatus: st.hasStatus,
          isDone: st.isDone,
          isHalf: st.isHalf,
          isActive: st.isActive,
        };
      });
    }

    function clickByPath(path, isId) {
      if (!path) return false;
      try {
        if (isId || path.startsWith("uai-node-")) {
          const el = document.getElementById(path);
          if (el) return safeClickEl(el);
        }
        const el = document.querySelector(path);
        if (el) return safeClickEl(el);
        return false;
      } catch (e) {
        return false;
      }
    }

    function safeClickEl(el) {
      if (!el) return false;
      try {
        clickIKnow();
        if (el.scrollIntoView) {
          try {
            el.scrollIntoView({ block: "center", inline: "center" });
          } catch (e) {}
        }
        const opts = { bubbles: true, cancelable: true, view: window };
        ["mouseover", "mousedown", "mouseup", "click"].forEach((t) => {
          try {
            el.dispatchEvent(new MouseEvent(t, opts));
          } catch (e) {}
        });
        if (typeof el.click === "function") el.click();

        const node = el.closest ? el.closest(".pc-slider-menu-node") : null;
        if (node && node !== el) {
          try {
            if (typeof node.click === "function") node.click();
          } catch (e) {}
        }
        const span = el.querySelector ? el.querySelector("span") : null;
        if (span && span !== el) {
          try {
            if (typeof span.click === "function") span.click();
          } catch (e) {}
        }
        setTimeout(clickIKnow, 500);
        return true;
      } catch (e) {
        return false;
      }
    }

    const parentOrigin = location.ancestorOrigins?.[0] ||
      new URL(document.referrer || "about:blank").origin;

    let _lastIframeSig = "";
    function sendMenuToParent(nodes, force = false) {
      if (!IS_IFRAME || !VIDEO_MESSAGE_ORIGINS.includes(parentOrigin)) return;
      if (!nodes.length) return;
      const serialized = serializeMenuList(nodes);
      const sig = JSON.stringify(
        serialized.map((s) => [s.unit, s.section, s.micro, s.hasStatus, s.isDone, s.isHalf, s.isActive]),
      );
      if (!force && sig === _lastIframeSig) return;
      _lastIframeSig = sig;
      try {
        window.parent.postMessage(
          { type: "UAI_MENU_LIST", payload: serialized },
          parentOrigin,
        );
      } catch (e) {}
    }

    function scanAndSend(force = false) {
      const list = getMenuList(document);
      if (!list.length) return false;
      sendMenuToParent(list, force);
      return true;
    }

    window.addEventListener("message", (e) => {
      if (!IS_IFRAME || e.source !== window.parent ||
          !VIDEO_MESSAGE_ORIGINS.includes(e.origin) ||
          !e.data || e.data.type !== "UAI_CMD") return;
      const { cmd, path } = e.data;
      if (cmd === "CLICK") {
        const ok = clickByPath(path, e.data.isId);
        try {
          window.parent.postMessage({ type: "UAI_CLICK_RESULT", ok }, e.origin);
        } catch (_) {}
      } else if (cmd === "SCAN") {
        scanAndSend(true);
      } else if (cmd === "PING") {
        try {
          window.parent.postMessage({ type: "UAI_PONG" }, e.origin);
        } catch (_) {}
      }
    });

    setInterval(clickIKnow, 1000);
    function startIframeScan() {
      scanAndSend(true);
      let debounceTimer;
      const ob = new MutationObserver(() => {
        if (debounceTimer) return;
        debounceTimer = setTimeout(() => {
          debounceTimer = undefined;
          scanAndSend(false);
        }, 250);
      });
      ob.observe(document.body || document.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["class", "aria-current", "aria-selected"],
      });
      let retries = 0;
      const retry = setInterval(() => {
        retries++;
        if (scanAndSend(false) || retries > 20) {
          clearInterval(retry);
        }
      }, 1500);
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () =>
        setTimeout(startIframeScan, 600),
      );
    } else {
      setTimeout(startIframeScan, 600);
    }

    return;
  }

  let isPaused = false;
  let isRunning = false;
  let lastStartIdx = 0;
  let perStepTime = 0;
  let shouldRestart = false;
  let videoPlaybackEnabled = true;

  let _menuListCache = [];
  let _clickResolve = null;

  function courseVideoRoot(doc) {
    return doc.querySelector("main,#main-content,.main-content,[data-ipublish-question-group-type]") ?? doc.body;
  }

  function visiblePlayer(element) {
    return Boolean(element?.getClientRects().length && !element.closest("[hidden],[aria-hidden=true]") &&
      (!element.checkVisibility || element.checkVisibility({ visibilityProperty: true })));
  }

  function findCourseMedia() {
    const documents = [document];
    const frame = getIframeWin();
    try {
      if (frame?.document && frame.document !== document) documents.push(frame.document);
    } catch {
      // Cross-origin course frames are handled by their own player.
    }
    let loading = false;
    for (const doc of documents) {
      const root = courseVideoRoot(doc);
      if (!root) continue;
      const candidates = [...root.querySelectorAll("video")];
      const video = candidates.find((item) => visiblePlayer(item) || visiblePlayer(item.closest(".video-js")));
      if (video) return { video, loading: false };
      loading ||= [...root.querySelectorAll('.video-js,[aria-label="Video Player"],[class*="question-video-player"]')].some(visiblePlayer);
    }
    return { video: null, loading };
  }

  async function waitForCourseVideo(answerVideoQuestion) {
    const stillRunning = () => isRunning && !shouldRestart;
    const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    await delay(750);
    if (!stillRunning()) return false;
    const originalUrl = location.href;
    let media = findCourseMedia();
    for (let i = 0; !media.video && media.loading && i < 20 && stillRunning(); i++) {
      await delay(250);
      media = findCourseMedia();
    }
    if (!stillRunning()) return false;
    if (originalUrl !== location.href) throw new Error("课件在加载视频时切换了页面。");
    if (!media.video) {
      if (media.loading) throw new Error("课件播放器还没载入，已停在本页。");
      return false;
    }

    const { video } = media;
    const player = video.closest(".question-video-player");
    const visibleQuestion = () => [...(player?.querySelectorAll(".popupBox .questionReplyBox") ?? [])].find(visiblePlayer);
    let playbackError;
    const startPlayback = () => {
      if (!videoPlaybackEnabled || !video.paused || video.ended) return;
      applyVideoPlaybackRate(video, videoPlaybackRate);
      try {
        Promise.resolve(video.play()).catch((error) => { playbackError = error; });
      } catch (error) {
        playbackError = error;
      }
    };
    let previousTime = video.currentTime;
    let changedAt = Date.now();
    let pausedByRunner = false;
    addLog("等待当前视频播放结束");
    if (!isPaused && !visibleQuestion()) startPlayback();

    while (stillRunning()) {
      if (originalUrl !== location.href || !video.isConnected || !visiblePlayer(player ?? video.closest(".video-js") ?? video)) {
        throw new Error("视频所在课件已切换或播放器已关闭。");
      }
      if (video.error) throw new Error("课件视频加载失败，已停在本页。");
      if (isPaused) {
        if (!video.paused) {
          video.pause();
          pausedByRunner = true;
        }
        await waitWhilePaused();
        if (!stillRunning()) return false;
        if (pausedByRunner) {
          playbackError = undefined;
          if (!visibleQuestion()) startPlayback();
          pausedByRunner = false;
        }
        changedAt = Date.now();
      }
      const question = visibleQuestion();
      if (question) {
        addLog(answerVideoQuestion ? "正在处理视频弹题" : "请先完成视频里弹出的题目");
        if (answerVideoQuestion) {
          if (question.ownerDocument !== document) throw new Error("请在课件框架内完成视频弹题。");
          const prompt = question.querySelector(".ques-title")?.textContent;
          await answerVideoQuestion();
          for (let i = 0; i < 40 && stillRunning() && visibleQuestion() === question &&
            question.querySelector(".ques-title")?.textContent === prompt; i++) {
            await waitWhilePaused();
            if (!stillRunning()) return false;
            await delay(250);
          }
          if (stillRunning() && visibleQuestion() === question && question.querySelector(".ques-title")?.textContent === prompt) {
            throw new Error("弹题作答后仍未关闭，请核对课件反馈。");
          }
          if (stillRunning() && !isPaused && !visibleQuestion() && video.paused && !video.ended) startPlayback();
        }
        changedAt = Date.now();
        await delay(250);
        continue;
      }
      if (video.ended) {
        addLog("视频已播放完毕");
        return true;
      }
      if (video.currentTime !== previousTime) {
        previousTime = video.currentTime;
        changedAt = Date.now();
        playbackError = undefined;
      }
      if (video.paused && (!videoPlaybackEnabled || playbackError?.name === "NotAllowedError")) {
        addLog("请点课件的播放键，播完会自动继续");
        changedAt = Date.now();
      } else if (playbackError) {
        throw new Error("视频未能开始播放，已停在本页。");
      } else if (Date.now() - changedAt > 35000) {
        throw new Error("视频播放没有继续，已停在本页。");
      }
      await delay(250);
    }
    return false;
  }

  function getIframeWin() {
    try {
      const iframe =
        document.getElementById("ipublish-pc-book-easy-iframe") ||
        document.querySelector("iframe.ipublish-pc-iframe-container") ||
        document.querySelector('iframe[id*="iframe"]') ||
        document.querySelector("iframe");
      return iframe ? iframe.contentWindow : null;
    } catch (e) {
      return null;
    }
  }

  function sendToIframe(data) {
    const iw = getIframeWin();
    if (iw) {
      try {
        iw.postMessage(data, "*");
        return true;
      } catch (e) {}
    }
    return false;
  }

  window.addEventListener("message", (e) => {
    if (!e.data || !VIDEO_MESSAGE_ORIGINS.includes(e.origin) || e.source !== getIframeWin()) return;
    const { type, payload, ok } = e.data;

    if (
      type === "UAI_MENU_LIST" &&
      Array.isArray(payload) &&
      payload.length > 0
    ) {
      _menuListCache = payload.map((n) => ({
        unit: n.unit,
        section: n.section,
        micro: n.micro,
        hasStatus: Boolean(n.hasStatus),
        isDone: Boolean(n.isDone),
        isHalf: Boolean(n.isHalf),
        isActive: Boolean(n.isActive),
        element: { _iframePath: n.path, _isId: n.isId },
      }));
      const ev = new CustomEvent("UAI_MENU_READY", { detail: _menuListCache });
      window.dispatchEvent(ev);
    }

    if (type === "UAI_CLICK_RESULT") {
      if (_clickResolve) {
        _clickResolve(!!ok);
        _clickResolve = null;
      }
    }

  });

  function safeClick(target) {
    try {
      if (!target) return false;
      clickIKnow();
      if (target._iframePath && !(target instanceof Element)) {
        return false;
      }

      const el = target instanceof Element ? target : null;
      if (!el) return false;

      if (el.scrollIntoView) {
        try {
          el.scrollIntoView({ block: "center", inline: "center" });
        } catch (e) {}
      }
      const dispatch = (node) => {
        if (!node || !(node instanceof Element)) return;
        const opts = { bubbles: true, cancelable: true, view: window };
        ["mouseover", "mousedown", "mouseup", "click"].forEach((t) => {
          try {
            node.dispatchEvent(new MouseEvent(t, opts));
          } catch (e) {}
        });
      };

      try {
        if (typeof el.click === "function") el.click();
        dispatch(el);
      } catch (e) {}

      const node = el.closest ? el.closest(".pc-slider-menu-node") : null;
      if (node && node !== el) {
        try {
          if (typeof node.click === "function") node.click();
          dispatch(node);
        } catch (e) {}
        const span = node.querySelector ? node.querySelector("span") : null;
        if (span && span !== el) {
          try {
            if (typeof span.click === "function") span.click();
            dispatch(span);
          } catch (e) {}
        }
      }
      setTimeout(clickIKnow, 500);
      return true;
    } catch (e) {
      return false;
    }
  }

  function safeClickAsync(target) {
    return new Promise((resolve) => {
      if (!target) {
        resolve(false);
        return;
      }

      if (target._iframePath && !(target instanceof Element)) {
        const ok = sendToIframe({
          type: "UAI_CMD",
          cmd: "CLICK",
          path: target._iframePath,
          isId: target._isId,
        });
        if (!ok) {
          resolve(false);
          return;
        }

        _clickResolve = resolve;
        setTimeout(() => {
          if (_clickResolve === resolve) {
            _clickResolve = null;
            resolve(false);
          }
        }, 3000);
      } else {
        resolve(safeClick(target));
      }
    });
  }

  function getMenuList_main() {
    const localList = getMenuList(document);
    if (localList.length > 0) return localList;
    if (_menuListCache.length > 0) return _menuListCache;
    try {
      const iw = getIframeWin();
      if (iw && iw.document) {
        const iframeList = getMenuList(iw.document);
        if (iframeList.length > 0) return iframeList;
      }
    } catch (e) {}
    return [];
  }

  function requestIframeScan() {
    sendToIframe({ type: "UAI_CMD", cmd: "SCAN" });
  }

  function waitForElement(selector, timeout = 3000) {
    return new Promise((resolve) => {
      const startTime = Date.now();
      let tick = 0;
      const check = setInterval(() => {
        if (++tick % 5 === 0) clickIKnow();
        if (shouldRestart) {
          clearInterval(check);
          resolve(null);
          return;
        }
        const el = document.querySelector(selector);
        if (el || Date.now() - startTime > timeout) {
          clearInterval(check);
          resolve(el);
        }
      }, 100);
    });
  }

  function getMenuListWithRetry(maxRetries, intervalMs, onSuccess, onFail) {
    let retries = 0;
    function attempt() {
      clickIKnow();
      const list = getMenuList_main();
      if (list && list.length > 0) {
        if (onSuccess) onSuccess(list);
        return;
      }
      requestIframeScan();
      retries++;
      if (retries < maxRetries) {
        setTimeout(attempt, intervalMs);
      } else {
        if (onFail) onFail();
      }
    }
    attempt();
  }

  function watchForMenu(callback, timeout) {
    timeout = timeout || 20000;
    let timer,
      fired = false;
    const menuSelectors =
      ".pc-slider-menu-unit, .pc-slider-menu-node, .pc-slider-menu-micro, " +
      '.ant-tree-treenode, [role="treeitem"], [class*="tree-menu"], [role="menuitem"], ' +
      ".menu--u3menu-3Xu4h";

    const observer = new MutationObserver((mutations) => {
      if (fired) return;
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (
            (node.matches && node.matches(menuSelectors)) ||
            (node.querySelectorAll &&
              node.querySelectorAll(menuSelectors).length > 0)
          ) {
            fired = true;
            clearTimeout(timer);
            observer.disconnect();
            callback();
            return;
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
    timer = setTimeout(() => {
      if (!fired) observer.disconnect();
    }, timeout);

    window.addEventListener(
      "UAI_MENU_READY",
      function onReady() {
        if (fired) return;
        fired = true;
        clearTimeout(timer);
        observer.disconnect();
        window.removeEventListener("UAI_MENU_READY", onReady);
        callback();
      },
    );
  }

  function getTabs() {
    const tabs = [];
    document
      .querySelectorAll(".pc-header-tabs-container .ant-col")
      .forEach((tab) => {
        const nameElem = tab.querySelector(".pc-tab-view-container");
        if (nameElem && tab.classList.contains("tab")) {
          tabs.push({
            name: nameElem.title || nameElem.innerText,
            element: nameElem,
          });
        }
      });
    // Fallback: AI 版课本 TabsBox (Video/Exercise)
    document.querySelectorAll("#header ul.TabsBox a.topTab").forEach((link) => {
      const name = pickName(link);
      if (name) tabs.push({ name, element: link });
    });
    return tabs;
  }

  function getTasks() {
    const tasks = [];
    document
      .querySelectorAll(".pc-header-tasks-row .pc-task")
      .forEach((task) => {
        tasks.push({ name: task.title || task.innerText, element: task });
      });
    return tasks;
  }

  function isTabActive(tab) {
    const el = tab.element;
    if (!el) return false;
    const ariaSelected = el.getAttribute
      ? el.getAttribute("aria-selected")
      : null;
    if (ariaSelected === "true") return true;
    const parentCol = el.closest(".ant-col");
    if (parentCol && parentCol.matches(".ant-tabs-tab-active,.pc-header-tab-activity"))
      return true;
    if (el.classList.contains("active")) return true;
    return false;
  }

  function isTaskActive(task) {
    const el = task.element;
    return (
      !!el &&
      (el.classList.contains("active") ||
        el.classList.contains("pc-task-active") ||
        el.classList.contains("pc-header-task-activity") ||
        el.classList.contains("current"))
    );
  }

  function addLog(message, isCountdown = false) {
    const target = document.getElementById(isCountdown ? "unipus-task-timer" : "unipus-task-state");
    if (target && target.textContent !== message) target.textContent = message;
  }

  function removeCountdownLine() {
    const timer = document.getElementById("unipus-task-timer");
    if (timer) timer.textContent = "";
  }

  function positionControlPanel(panel, left, top) {
    const bounds = panel.getBoundingClientRect();
    const viewport = document.documentElement;
    panel.style.left = `${Math.max(0, Math.min(left, viewport.clientWidth - bounds.width))}px`;
    panel.style.top = `${Math.max(0, Math.min(top, viewport.clientHeight - bounds.height))}px`;
    panel.style.right = "auto";
    panel.style.bottom = "auto";
  }

  function setPanelMinimized(panel, minimized) {
    panel.dataset.minimized = String(minimized);
    const ball = document.getElementById("unipus-ball");
    if (ball) {
      ball.setAttribute("aria-expanded", String(!minimized));
      const label = minimized ? "展开导航面板" : "U校园学习小助手";
      ball.setAttribute("aria-label", label);
      ball.title = label;
    }
    const bounds = panel.getBoundingClientRect();
    const viewport = document.documentElement;
    if (
      panel.style.left ||
      bounds.left < 0 ||
      bounds.top < 0 ||
      bounds.right > viewport.clientWidth ||
      bounds.bottom > viewport.clientHeight
    ) {
      positionControlPanel(panel, bounds.left, bounds.top);
    }
  }

  function enableControlPanelDragging(panel) {
    const controls = "button,a,input,select,textarea,label[for],#unipus-log,[data-panel-control]";
    let drag;

    panel.addEventListener("pointerdown", (event) => {
      if (drag || !event.isPrimary || event.button !== 0 || event.target.closest(controls)) return;
      const { left, top } = panel.getBoundingClientRect();
      if (event.clientX >= left + panel.clientWidth) return;
      drag = {
        id: event.pointerId,
        offsetX: event.clientX - left,
        offsetY: event.clientY - top,
      };
      panel.setPointerCapture(drag.id);
      panel.style.cursor = "grabbing";
      event.preventDefault();
    });

    panel.addEventListener("pointermove", (event) => {
      if (event.pointerId !== drag?.id) return;
      positionControlPanel(panel, event.clientX - drag.offsetX, event.clientY - drag.offsetY);
    });

    function endDrag(event) {
      if (event.pointerId !== drag?.id) return;
      drag = undefined;
      panel.style.cursor = "grab";
    }

    panel.addEventListener("pointerup", endDrag);
    panel.addEventListener("pointercancel", endDrag);
    panel.addEventListener("lostpointercapture", endDrag);
    const clampToViewport = () => {
      if (panel.style.display === "none") return;
      const bounds = panel.getBoundingClientRect();
      const viewport = document.documentElement;
      if (
        panel.style.left ||
        bounds.left < 0 ||
        bounds.top < 0 ||
        bounds.right > viewport.clientWidth ||
        bounds.bottom > viewport.clientHeight
      ) {
        positionControlPanel(panel, bounds.left, bounds.top);
      }
    };
    window.addEventListener("resize", clampToViewport);
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(clampToViewport).observe(document.documentElement);
    }
  }

  function injectUaiStyles() {
    if (document.getElementById("unipus-bento-ui-styles")) return;
    const style = document.createElement("style");
    style.id = "unipus-bento-ui-styles";
    style.textContent = `
      @keyframes uaiPanelEnter {
        from { opacity: 0.01; }
        to { opacity: 1; }
      }
      @keyframes uaiPulse {
        0%, 100% { opacity: 1; transform: scale(1); }
        50% { opacity: 0.5; transform: scale(0.84); }
      }
      @keyframes uaiFlow {
        0% { background-position: 0% 50%; }
        50% { background-position: 100% 50%; }
        100% { background-position: 0% 50%; }
      }

      #unipus-panel {
        --uai-ink: #1E293B;

        position: fixed;
        right: 20px;
        bottom: 20px;
        z-index: 99999;
        width: 376px;
        max-width: calc(100vw - 16px);
        max-height: calc(100vh - 16px);
        overflow-y: auto;
        overflow-x: hidden;
        box-sizing: border-box;
        padding: 15px;
        border-radius: 24px;
        border: 1.5px solid rgba(255, 255, 255, 0.92);
        background: linear-gradient(
          150deg,
          rgba(240, 249, 255, 0.95) 0%,
          rgba(245, 243, 255, 0.95) 52%,
          rgba(236, 253, 245, 0.95) 100%
        );
        backdrop-filter: blur(22px) saturate(180%);
        -webkit-backdrop-filter: blur(22px) saturate(180%);
        box-shadow:
          0 20px 46px -12px rgba(79, 70, 229, 0.18),
          0 4px 14px -2px rgba(14, 165, 233, 0.10),
          0 0 0 1px rgba(99, 102, 241, 0.12);
        color: var(--uai-ink);
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        font-size: 13px;
        line-height: 1.45;
        animation: uaiPanelEnter 0.18s ease-out;
        scrollbar-width: thin;
        scrollbar-color: rgba(99, 102, 241, 0.24) transparent;
      }
      #unipus-panel * {
        box-sizing: border-box;
      }
      #unipus-panel[data-minimized="true"] {
        width: 336px;
        padding: 11px 13px;
        border-radius: 20px;
      }
      #unipus-panel::-webkit-scrollbar {
        width: 5px;
      }
      #unipus-panel::-webkit-scrollbar-track {
        background: transparent;
      }
      #unipus-panel::-webkit-scrollbar-thumb {
        background: rgba(99, 102, 241, 0.24);
        border-radius: 999px;
      }

      /* Header */
      #unipus-panel .uai-header {
        display: flex;
        align-items: center;
        gap: 9px;
        min-height: 34px;
        margin-bottom: 10px;
        padding: 0 1px;
        touch-action: none;
        user-select: none;
      }
      #unipus-panel[data-minimized="true"] .uai-header {
        min-height: 30px;
        margin-bottom: 8px;
      }
      #unipus-panel #unipus-ball.uai-brand-icon {
        position: relative;
        flex: none;
        width: 32px;
        height: 32px;
        padding: 0;
        border: 0;
        border-radius: 12px;
        background: linear-gradient(135deg, #6366F1 0%, #38BDF8 100%);
        color: #FFFFFF;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        outline: none;
        box-shadow: 0 5px 14px -3px rgba(99, 102, 241, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.35);
        transition: transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s ease;
      }
      #unipus-panel[data-minimized="true"] #unipus-ball.uai-brand-icon {
        width: 28px;
        height: 28px;
        border-radius: 10px;
      }
      #unipus-panel #unipus-ball.uai-brand-icon:hover {
        background: linear-gradient(135deg, #6366F1 0%, #38BDF8 100%);
        color: #FFFFFF;
        transform: translateY(-1px) scale(1.06);
        box-shadow: 0 8px 18px -4px rgba(99, 102, 241, 0.52);
      }
      #unipus-panel #unipus-ball.uai-brand-icon:active {
        transform: scale(0.94);
      }
      #unipus-panel #unipus-ball.uai-brand-icon:focus-visible {
        box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.28);
      }
      #unipus-panel #unipus-ball svg {
        width: 17px;
        height: 17px;
        display: block;
      }
      #unipus-panel[data-minimized="true"] #unipus-ball svg {
        width: 15px;
        height: 15px;
      }
      #unipus-panel .uai-ball-dot {
        position: absolute;
        top: -2px;
        right: -2px;
        width: 9px;
        height: 9px;
        border-radius: 999px;
        background: #94A3B8;
        border: 2px solid #FFFFFF;
        transition: background 0.2s ease;
      }
      #unipus-panel[data-running="true"] .uai-ball-dot {
        background: #10B981;
        animation: uaiPulse 1.5s ease-in-out infinite;
      }
      #unipus-panel[data-paused="true"] .uai-ball-dot {
        background: #F59E0B;
        animation: none;
      }

      #unipus-panel .uai-title-wrap {
        flex: 1;
        min-width: 0;
        display: flex;
        align-items: center;
        gap: 7px;
      }
      #unipus-panel .uai-title {
        margin: 0;
        font-size: 14.5px;
        font-weight: 700;
        letter-spacing: -0.015em;
        color: #1E1B4B;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #unipus-panel .uai-live-pill {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 8px;
        border-radius: 999px;
        background: #EEF2FF;
        color: #4F46E5;
        border: 1px solid rgba(99, 102, 241, 0.16);
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
        transition: background 0.2s ease, color 0.2s ease, border-color 0.2s ease;
      }
      #unipus-panel[data-running="true"] .uai-live-pill {
        background: #D1FAE5;
        color: #047857;
        border-color: rgba(16, 185, 129, 0.28);
      }
      #unipus-panel[data-paused="true"] .uai-live-pill {
        background: #FEF3C7;
        color: #B45309;
        border-color: rgba(245, 158, 11, 0.34);
      }
      #unipus-panel[data-finished="true"] .uai-live-pill {
        background: #FCE7F3;
        color: #BE185D;
        border-color: rgba(236, 72, 153, 0.28);
      }
      #unipus-panel .uai-mini-meta {
        display: none;
        flex: 1;
        min-width: 0;
        font-size: 11.5px;
        font-weight: 600;
        color: #334155;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-variant-numeric: tabular-nums;
      }
      #unipus-panel[data-minimized="true"] .uai-title,
      #unipus-panel[data-minimized="true"] .uai-live-pill {
        display: none;
      }
      #unipus-panel[data-minimized="true"] .uai-mini-meta {
        display: block;
      }

      #unipus-panel .uai-min-btn {
        flex: none;
        width: 28px;
        height: 28px;
        padding: 0;
        border-radius: 10px;
        border: 1px solid rgba(99, 102, 241, 0.14);
        background: rgba(255, 255, 255, 0.85);
        color: #475569;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        outline: none;
        font-size: 16px;
        font-weight: 600;
        line-height: 1;
        transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      #unipus-panel .uai-min-btn:hover {
        background: #FFFFFF;
        border-color: rgba(99, 102, 241, 0.3);
        color: #4F46E5;
        transform: scale(1.06);
      }
      #unipus-panel .uai-min-btn:active {
        transform: scale(0.92);
      }
      #unipus-panel .uai-expand-btn {
        display: none;
        flex: none;
        height: 26px;
        padding: 0 10px;
        border-radius: 999px;
        border: 1px solid rgba(99, 102, 241, 0.2);
        background: rgba(255, 255, 255, 0.92);
        color: #4F46E5;
        font-family: inherit;
        font-size: 11.5px;
        font-weight: 600;
        cursor: pointer;
        outline: none;
        white-space: nowrap;
        transition: background 0.16s ease, border-color 0.16s ease, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      #unipus-panel .uai-expand-btn:hover {
        background: #EEF2FF;
        border-color: rgba(99, 102, 241, 0.36);
        transform: translateY(-1px);
      }
      #unipus-panel .uai-expand-btn:active {
        transform: scale(0.95);
      }
      #unipus-panel[data-minimized="true"] .uai-min-btn {
        display: none;
      }
      #unipus-panel[data-minimized="true"] .uai-expand-btn {
        display: inline-flex;
        align-items: center;
      }

      /* Stack & Cards */
      #unipus-panel .uai-stack {
        display: flex;
        flex-direction: column;
        gap: 9px;
      }
      #unipus-panel[data-minimized="true"] .uai-stack {
        gap: 8px;
      }
      #unipus-panel .uai-card {
        background: rgba(255, 255, 255, 0.88);
        border: 1px solid rgba(255, 255, 255, 0.95);
        border-radius: 18px;
        padding: 12px 13px;
        box-shadow: 0 3px 12px -4px rgba(99, 102, 241, 0.08), 0 0 0 1px rgba(99, 102, 241, 0.06);
        transition: box-shadow 0.2s ease, border-color 0.2s ease;
      }
      #unipus-panel .uai-card:hover {
        box-shadow: 0 8px 20px -8px rgba(99, 102, 241, 0.14), 0 0 0 1px rgba(99, 102, 241, 0.12);
      }
      #unipus-panel .uai-card-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      #unipus-panel .uai-caption {
        margin: 0;
        font-size: 11.5px;
        font-weight: 600;
        color: #475569;
        letter-spacing: 0.01em;
        line-height: 1.3;
      }

      /* Progress Bento Card */
      #unipus-panel[data-minimized="true"] .uai-progress-card {
        padding: 0;
        background: transparent;
        border: 0;
        box-shadow: none;
      }
      #unipus-panel[data-minimized="true"] .uai-progress-card:hover {
        box-shadow: none;
      }
      #unipus-panel .uai-progress-head {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 8px;
      }
      #unipus-panel[data-minimized="true"] .uai-progress-head {
        display: none;
      }
      #unipus-panel .uai-progress-title-row {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      #unipus-panel .uai-progress-title {
        font-size: 12.5px;
        font-weight: 700;
        color: #1E1B4B;
        white-space: nowrap;
      }
      #unipus-panel #unipus-progress-summary {
        font-size: 11px;
        font-weight: 500;
        color: #64748B;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #unipus-panel .uai-percent-badge {
        flex: none;
        font-size: 13px;
        font-weight: 800;
        color: #4F46E5;
        font-variant-numeric: tabular-nums;
        letter-spacing: -0.02em;
      }
      #unipus-panel .uai-progress-bar-row {
        display: flex;
        align-items: center;
        gap: 8px;
      }
      #unipus-panel #unipus-progress-track {
        flex: 1;
        height: 10px;
        border-radius: 999px;
        background: rgba(99, 102, 241, 0.12);
        overflow: hidden;
        position: relative;
        box-shadow: inset 0 1px 2px rgba(79, 70, 229, 0.1);
      }
      #unipus-panel[data-minimized="true"] #unipus-progress-track {
        height: 8px;
      }
      #unipus-panel #unipus-progress-fill {
        height: 100%;
        width: 0%;
        border-radius: 999px;
        background: linear-gradient(90deg, #38BDF8 0%, #6366F1 52%, #10B981 100%);
        background-size: 200% 100%;
        transition: width 0.4s cubic-bezier(0.22, 1, 0.36, 1);
      }
      #unipus-panel[data-running="true"] #unipus-progress-fill {
        animation: uaiFlow 2.2s linear infinite;
      }
      #unipus-panel .uai-mini-percent {
        display: none;
        flex: none;
        min-width: 36px;
        text-align: right;
        font-size: 12px;
        font-weight: 700;
        color: #4F46E5;
        font-variant-numeric: tabular-nums;
      }
      #unipus-panel[data-minimized="true"] .uai-mini-percent {
        display: block;
      }

      #unipus-panel .uai-subprogress-grid {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 7px;
        margin-top: 10px;
      }
      #unipus-panel[data-minimized="true"] .uai-subprogress-grid {
        display: none;
      }
      #unipus-panel .uai-sub-pill {
        padding: 8px 10px;
        border-radius: 13px;
        display: flex;
        flex-direction: column;
        gap: 5px;
        min-width: 0;
        transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      #unipus-panel .uai-sub-pill:hover {
        transform: translateY(-1px);
      }
      #unipus-panel .uai-sub-pill.is-listen {
        background: #F0F9FF;
        border: 1px solid #BAE6FD;
      }
      #unipus-panel .uai-sub-pill.is-quiz {
        background: #F5F3FF;
        border: 1px solid #DDD6FE;
      }
      #unipus-panel .uai-sub-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 4px;
      }
      #unipus-panel .uai-sub-label {
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
      }
      #unipus-panel .uai-sub-pill.is-listen .uai-sub-label {
        color: #0369A1;
      }
      #unipus-panel .uai-sub-pill.is-quiz .uai-sub-label {
        color: #6D28D9;
      }
      #unipus-panel .uai-sub-value {
        font-size: 11px;
        font-weight: 600;
        color: #334155;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        font-variant-numeric: tabular-nums;
      }
      #unipus-panel .uai-mini-track {
        width: 100%;
        height: 4px;
        border-radius: 999px;
        overflow: hidden;
      }
      #unipus-panel .uai-sub-pill.is-listen .uai-mini-track {
        background: rgba(14, 165, 233, 0.16);
      }
      #unipus-panel .uai-sub-pill.is-quiz .uai-mini-track {
        background: rgba(139, 92, 246, 0.16);
      }
      #unipus-panel #unipus-listen-progress-fill {
        height: 100%;
        width: 0%;
        border-radius: 999px;
        background: linear-gradient(90deg, #38BDF8 0%, #0284C7 100%);
        transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1);
      }
      #unipus-panel #unipus-quiz-progress-fill {
        height: 100%;
        width: 0%;
        border-radius: 999px;
        background: linear-gradient(90deg, #8B5CF6 0%, #EC4899 100%);
        transition: width 0.35s cubic-bezier(0.22, 1, 0.36, 1);
      }

      /* Settings Card (Expanded Only) */
      #unipus-panel .uai-settings-card {
        display: flex;
        flex-direction: column;
        gap: 9px;
      }
      #unipus-panel[data-minimized="true"] .uai-settings-card {
        display: none;
      }
      #unipus-panel .uai-setting-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
      }
      #unipus-panel .uai-select {
        flex: 1;
        min-width: 0;
        height: 32px;
        margin: 0;
        padding: 0 26px 0 10px;
        border-radius: 11px;
        border: 1px solid rgba(99, 102, 241, 0.16);
        background-color: #F8FAFC;
        color: #1E293B;
        font-family: inherit;
        font-size: 12px;
        font-weight: 500;
        outline: none;
        appearance: none;
        -webkit-appearance: none;
        cursor: pointer;
        background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%236366F1' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");
        background-repeat: no-repeat;
        background-position: right 8px center;
        background-size: 12px 12px;
        font-variant-numeric: tabular-nums;
        transition: border-color 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease;
      }
      #unipus-panel .uai-select:hover:not(:disabled) {
        border-color: rgba(99, 102, 241, 0.34);
        background-color: #FFFFFF;
      }
      #unipus-panel .uai-select:focus-visible {
        border-color: #6366F1;
        background-color: #FFFFFF;
        box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.14);
      }
      #unipus-panel .uai-select:disabled {
        opacity: 0.45;
        cursor: not-allowed;
        background-color: #F1F5F9;
      }
      #unipus-panel .uai-toggle-group {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      #unipus-panel .uai-toggle-label {
        margin: 0;
        font-size: 12px;
        font-weight: 600;
        color: #334155;
        cursor: pointer;
        white-space: nowrap;
      }
      #unipus-panel .uai-switch {
        flex: none;
        appearance: none;
        -webkit-appearance: none;
        position: relative;
        width: 36px;
        height: 21px;
        margin: 0;
        border: 0;
        border-radius: 999px;
        background: #CBD5E1;
        cursor: pointer;
        outline: none;
        transition: background 0.22s ease, box-shadow 0.2s ease;
      }
      #unipus-panel .uai-switch::after {
        content: "";
        position: absolute;
        top: 2.5px;
        left: 2.5px;
        width: 16px;
        height: 16px;
        border-radius: 999px;
        background: #FFFFFF;
        box-shadow: 0 1px 3px rgba(15, 23, 42, 0.2);
        transition: transform 0.24s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      #unipus-panel .uai-switch:checked {
        background: linear-gradient(135deg, #6366F1 0%, #0EA5E9 100%);
      }
      #unipus-panel .uai-switch:checked::after {
        transform: translateX(15px);
      }
      #unipus-panel .uai-switch:focus-visible {
        box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.2);
      }
      #unipus-panel .uai-rate-group {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        flex: none;
      }
      #unipus-panel .uai-rate-label {
        margin: 0;
        font-size: 11.5px;
        font-weight: 500;
        color: #64748B;
        cursor: pointer;
      }
      #unipus-panel .uai-rate-select {
        flex: none;
        width: 74px;
        height: 29px;
        font-size: 11.5px;
      }

      /* Core Actions Dock (Always Visible) */
      #unipus-panel .uai-core-actions {
        display: flex;
        align-items: stretch;
        gap: 7px;
      }
      #unipus-panel #unipus-start-study {
        flex: 1;
        height: 36px;
        padding: 0 16px;
        border: none;
        border-radius: 13px;
        background: linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%);
        color: #FFFFFF;
        font-family: inherit;
        font-size: 13px;
        font-weight: 700;
        letter-spacing: 0.02em;
        cursor: pointer;
        outline: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-shadow: 0 8px 18px -6px rgba(79, 70, 229, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.28);
        transition: transform 0.22s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s ease, opacity 0.16s ease, filter 0.16s ease;
      }
      #unipus-panel[data-minimized="true"] #unipus-start-study {
        height: 32px;
        font-size: 12.5px;
        border-radius: 11px;
      }
      #unipus-panel #unipus-start-study:hover:not(:disabled) {
        background: linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%);
        color: #FFFFFF;
        transform: translateY(-1.5px) scale(1.01);
        filter: brightness(1.04);
        box-shadow: 0 11px 22px -6px rgba(79, 70, 229, 0.54), inset 0 1px 0 rgba(255, 255, 255, 0.32);
      }
      #unipus-panel #unipus-start-study:active:not(:disabled) {
        transform: scale(0.96);
      }
      #unipus-panel #unipus-start-study:focus-visible {
        box-shadow: 0 0 0 3px rgba(99, 102, 241, 0.28);
      }
      #unipus-panel #unipus-start-study:disabled {
        opacity: 0.46;
        cursor: not-allowed;
        box-shadow: none;
      }

      #unipus-panel #unipus-pause-study {
        flex: 1;
        height: 36px;
        padding: 0 12px;
        border-radius: 13px;
        border: 1px solid #FCD34D;
        background: #FEF3C7;
        color: #B45309;
        font-family: inherit;
        font-size: 13px;
        font-weight: 700;
        cursor: pointer;
        outline: none;
        display: none;
        align-items: center;
        justify-content: center;
        transition: background 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      #unipus-panel[data-minimized="true"] #unipus-pause-study {
        height: 32px;
        font-size: 12.5px;
        border-radius: 11px;
      }
      #unipus-panel #unipus-pause-study:hover {
        background: #FDE68A;
        transform: translateY(-1px);
      }
      #unipus-panel #unipus-pause-study:active {
        transform: scale(0.96);
      }
      #unipus-panel #unipus-pause-study[data-paused="true"] {
        background: #D1FAE5;
        border-color: #6EE7B7;
        color: #047857;
      }
      #unipus-panel #unipus-pause-study[data-paused="true"]:hover {
        background: #A7F3D0;
      }

      #unipus-panel .uai-stop-btn {
        flex: none;
        min-width: 72px;
        height: 36px;
        padding: 0 14px;
        border-radius: 13px;
        border: 1px solid #FECDD3;
        background: #FFF1F2;
        color: #E11D48;
        font-family: inherit;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        outline: none;
        display: none;
        align-items: center;
        justify-content: center;
        transition: background 0.16s ease, border-color 0.16s ease, transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1);
      }
      #unipus-panel[data-minimized="true"] .uai-stop-btn {
        height: 32px;
        min-width: 62px;
        font-size: 12.5px;
        border-radius: 11px;
      }
      #unipus-panel .uai-stop-btn:hover {
        background: #FFE4E6;
        border-color: #FDA4AF;
        transform: translateY(-1px);
      }
      #unipus-panel .uai-stop-btn:active {
        transform: scale(0.96);
      }

      /* Quick Page AI Actions (Always Visible when on Exercise Page) */
      #unipus-panel #unipus-page-actions[hidden] {
        display: none !important;
      }
      #unipus-panel[data-minimized="true"] #unipus-page-actions {
        padding: 0;
        background: transparent;
        border: 0;
        box-shadow: none;
      }
      #unipus-panel[data-minimized="true"] #unipus-page-actions:hover {
        box-shadow: none;
      }
      #unipus-panel[data-minimized="true"] .uai-actions-head {
        display: none;
      }
      #unipus-panel .uai-actions-items {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      #unipus-panel #unipus-page-actions-items > button {
        flex: 1 1 auto;
        min-width: 0;
        height: 31px;
        padding: 0 11px;
        border-radius: 11px;
        border: 1px solid rgba(99, 102, 241, 0.18);
        background: #FFFFFF;
        color: #312E81;
        font-family: inherit;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), background 0.16s ease, border-color 0.16s ease, color 0.16s ease, box-shadow 0.16s ease;
      }
      #unipus-panel[data-minimized="true"] #unipus-page-actions-items > button {
        height: 29px;
        font-size: 11.5px;
      }
      #unipus-panel #unipus-page-actions-items > button:not(.uai-ds-btn-primary):hover:not(:disabled) {
        background: #EEF2FF;
        border-color: rgba(99, 102, 241, 0.36);
        color: #4338CA;
        transform: translateY(-1px);
        box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.22);
      }
      #unipus-panel #unipus-page-actions-items > button:active:not(:disabled) {
        transform: scale(0.96);
      }
      #unipus-panel #unipus-page-actions-items > button:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
      #unipus-panel #unipus-page-actions-items > button.uai-ds-btn-primary {
        background: linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%);
        border-color: transparent;
        color: #FFFFFF;
        box-shadow: 0 5px 14px -5px rgba(79, 70, 229, 0.42);
      }
      #unipus-panel #unipus-page-actions-items > button.uai-ds-btn-primary:hover:not(:disabled) {
        background: linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%);
        border-color: transparent;
        color: #FFFFFF;
        filter: brightness(1.06);
        transform: translateY(-1px);
        box-shadow: 0 8px 18px -5px rgba(79, 70, 229, 0.52);
      }
      #unipus-panel #unipus-page-actions-items > button[hidden] {
        display: none !important;
      }

      /* Live Task Card (Expanded Only) */
      #unipus-panel #unipus-log {
        cursor: auto;
        overflow-wrap: anywhere;
        background: rgba(255, 255, 255, 0.86);
        border-radius: 16px;
        padding: 10px 13px;
        min-height: 78px;
      }
      #unipus-panel[data-minimized="true"] #unipus-log {
        display: none;
      }
      #unipus-panel .uai-log-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 4px;
      }
      #unipus-panel .uai-log-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        font-weight: 600;
        color: #64748B;
      }
      #unipus-panel .uai-status-dot {
        width: 7px;
        height: 7px;
        border-radius: 999px;
        background: #CBD5E1;
        transition: background 0.2s ease;
      }
      #unipus-panel[data-running="true"] .uai-status-dot {
        background: #10B981;
        animation: uaiPulse 1.5s ease-in-out infinite;
      }
      #unipus-panel[data-paused="true"] .uai-status-dot {
        background: #F59E0B;
        animation: none;
      }
      #unipus-panel #unipus-task-timer {
        font-size: 11px;
        font-weight: 600;
        color: #4F46E5;
        font-variant-numeric: tabular-nums;
      }
      #unipus-panel #unipus-current-task {
        font-size: 12.5px;
        font-weight: 700;
        color: #1E293B;
        line-height: 1.4;
      }
      #unipus-panel #unipus-task-state {
        margin-top: 2px;
        font-size: 11.5px;
        color: #64748B;
        line-height: 1.4;
      }

      #unipus-panel #unipus-page-actions-items > button.uai-ds-btn-primary.is-all-done {
        background: linear-gradient(135deg, #10B981 0%, #059669 100%);
        color: #FFFFFF;
        opacity: 0.92;
      }
      #unipus-checkall-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin: 0 0 10px;
        padding: 9px 13px;
        border-radius: 14px;
        background: linear-gradient(135deg, rgba(238, 242, 255, 0.95), rgba(240, 249, 255, 0.95));
        border: 1px solid rgba(99, 102, 241, 0.2);
        box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.12);
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        box-sizing: border-box;
      }
      #unipus-checkall-bar .uai-checkall-info {
        font-size: 13px;
        font-weight: 600;
        color: #312E81;
        font-variant-numeric: tabular-nums;
      }
      #unipus-checkall-bar .uai-checkall-trigger {
        height: 30px;
        padding: 0 14px;
        border: none;
        border-radius: 999px;
        background: linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%);
        color: #FFFFFF;
        font-family: inherit;
        font-size: 12.5px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        box-shadow: 0 4px 12px -4px rgba(79, 70, 229, 0.42);
        transition: transform 0.18s ease, filter 0.16s ease, box-shadow 0.16s ease;
      }
      #unipus-checkall-bar .uai-checkall-trigger:hover:not(:disabled) {
        background: linear-gradient(135deg, #4F46E5 0%, #0EA5E9 100%);
        color: #FFFFFF;
        filter: brightness(1.06);
        transform: translateY(-1px);
        box-shadow: 0 7px 16px -4px rgba(79, 70, 229, 0.52);
      }
      #unipus-checkall-bar .uai-checkall-trigger:active:not(:disabled) {
        transform: scale(0.96);
      }
      #unipus-checkall-bar .uai-checkall-trigger:disabled {
        cursor: default;
        box-shadow: none;
        opacity: 0.78;
      }
      #unipus-checkall-bar .uai-checkall-trigger.is-all-done {
        background: linear-gradient(135deg, #10B981 0%, #059669 100%);
        color: #FFFFFF;
        opacity: 0.94;
      }

      @media (prefers-reduced-motion: reduce) {
        #unipus-panel,
        #unipus-panel * {
          animation: none !important;
          transition: none !important;
        }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function createControlPanel() {
    const existingPanel = document.getElementById("unipus-panel");
    if (existingPanel) return existingPanel;
    injectUaiStyles();
    let panel = document.createElement("div");
    panel.id = "unipus-panel";
    panel.dataset.running = "false";
    panel.dataset.paused = "false";
    panel.dataset.finished = "false";
    panel.dataset.minimized = "false";
    panel.style.cssText = "cursor:grab;display:block;";

    const mkDiv = (cls = "", style = "") => {
      const d = document.createElement("div");
      if (cls) d.className = cls;
      if (style) d.style.cssText = style;
      return d;
    };
    const mkEl = (tag, cls = "", style = "") => {
      const el = document.createElement(tag);
      if (cls) el.className = cls;
      if (style) el.style.cssText = style;
      return el;
    };

    const header = mkDiv("uai-header");
    const ball = mkEl("button", "uai-brand-icon");
    ball.type = "button";
    ball.id = "unipus-ball";
    ball.title = "U校园学习小助手";
    ball.setAttribute("aria-label", ball.title);
    ball.setAttribute("aria-controls", "unipus-panel");
    ball.setAttribute("aria-expanded", "true");
    ball.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/>' +
      '<path d="m10 8 1.2 2.4L13.6 11.6 11.2 12.8 10 15.2l-1.2-2.4-2.4-1.2 2.4-1.2Z"/>' +
      '</svg><span class="uai-ball-dot" aria-hidden="true"></span>';
    ball.addEventListener("click", () => {
      if (panel.dataset.minimized === "true") {
        setPanelMinimized(panel, false);
      }
    });

    const titleWrap = mkDiv("uai-title-wrap");
    const title = mkDiv("uai-title");
    title.textContent = "U校园学习小助手";
    const livePill = mkEl("span", "uai-live-pill");
    livePill.textContent = "✨ 待命中";
    const miniMeta = mkDiv("uai-mini-meta");
    miniMeta.id = "unipus-mini-meta";
    miniMeta.textContent = "🎧 等待目录 · ✍️ 无习题";
    titleWrap.append(title, livePill, miniMeta);

    const minimizeButton = mkEl("button", "uai-min-btn");
    minimizeButton.type = "button";
    minimizeButton.id = "unipus-minimize-btn";
    minimizeButton.textContent = "−";
    minimizeButton.title = "最小化面板";
    minimizeButton.setAttribute("aria-label", minimizeButton.title);
    minimizeButton.addEventListener("click", () => setPanelMinimized(panel, true));

    const expandButton = mkEl("button", "uai-expand-btn");
    expandButton.type = "button";
    expandButton.id = "unipus-expand-btn";
    expandButton.textContent = "展开";
    expandButton.title = "展开完整面板";
    expandButton.setAttribute("aria-label", "展开面板");
    expandButton.addEventListener("click", () => setPanelMinimized(panel, false));

    header.append(ball, titleWrap, minimizeButton, expandButton);

    const stack = mkDiv("uai-stack");

    // Persistent Progress Card (Visible in BOTH Expanded and Minimized modes)
    const progressCard = mkDiv("uai-card uai-progress-card");
    const progressHead = mkDiv("uai-progress-head");
    const progressTitleRow = mkDiv("uai-progress-title-row");
    const progressTitle = mkEl("span", "uai-progress-title");
    progressTitle.textContent = "学习总进度";
    const progressSummary = mkEl("span");
    progressSummary.id = "unipus-progress-summary";
    progressSummary.textContent = "准备中";
    progressTitleRow.append(progressTitle, progressSummary);
    const progressPercent = mkEl("span", "uai-percent-badge");
    progressPercent.id = "unipus-progress-percent";
    progressPercent.textContent = "0%";
    progressHead.append(progressTitleRow, progressPercent);

    const progressBarRow = mkDiv("uai-progress-bar-row");
    const progressTrack = mkDiv();
    progressTrack.id = "unipus-progress-track";
    progressTrack.setAttribute("role", "progressbar");
    progressTrack.setAttribute("aria-valuemin", "0");
    progressTrack.setAttribute("aria-valuemax", "100");
    progressTrack.setAttribute("aria-valuenow", "0");
    progressTrack.setAttribute("aria-label", "学习与答题总进度");
    const progressFill = mkDiv();
    progressFill.id = "unipus-progress-fill";
    progressTrack.appendChild(progressFill);
    const miniPercent = mkEl("span", "uai-mini-percent");
    miniPercent.id = "unipus-mini-percent";
    miniPercent.textContent = "0%";
    progressBarRow.append(progressTrack, miniPercent);

    const subGrid = mkDiv("uai-subprogress-grid");
    const listenPill = mkDiv("uai-sub-pill is-listen");
    const listenTop = mkDiv("uai-sub-top");
    const listenLabelEl = mkEl("span", "uai-sub-label");
    listenLabelEl.textContent = "🎧 听课进度";
    const listenValEl = mkEl("span", "uai-sub-value");
    listenValEl.id = "unipus-listen-progress-text";
    listenValEl.textContent = "等待目录";
    listenTop.append(listenLabelEl, listenValEl);
    const listenTrack = mkDiv("uai-mini-track");
    const listenFill = mkDiv();
    listenFill.id = "unipus-listen-progress-fill";
    listenTrack.appendChild(listenFill);
    listenPill.append(listenTop, listenTrack);

    const quizPill = mkDiv("uai-sub-pill is-quiz");
    const quizTop = mkDiv("uai-sub-top");
    const quizLabelEl = mkEl("span", "uai-sub-label");
    quizLabelEl.textContent = "✍️ 答题进度";
    const quizValEl = mkEl("span", "uai-sub-value");
    quizValEl.id = "unipus-quiz-progress-text";
    quizValEl.textContent = "本页无习题";
    quizTop.append(quizLabelEl, quizValEl);
    const quizTrack = mkDiv("uai-mini-track");
    const quizFill = mkDiv();
    quizFill.id = "unipus-quiz-progress-fill";
    quizTrack.appendChild(quizFill);
    quizPill.append(quizTop, quizTrack);

    subGrid.append(listenPill, quizPill);
    progressCard.append(progressHead, progressBarRow, subGrid);

    // Compact Settings Card (Expanded ONLY)
    const settingsCard = mkDiv("uai-card uai-settings-card");

    const videoRow = mkDiv("uai-setting-row");
    const videoToggleGroup = mkDiv("uai-toggle-group");
    const videoCheckbox = mkEl("input", "uai-switch");
    videoCheckbox.type = "checkbox";
    videoCheckbox.id = "unipus-video-toggle";
    videoCheckbox.checked = videoPlaybackEnabled;
    const videoLabelEl = mkEl("label", "uai-toggle-label");
    videoLabelEl.htmlFor = "unipus-video-toggle";
    videoLabelEl.textContent = "🎬 自动播放视频";
    videoToggleGroup.append(videoCheckbox, videoLabelEl);

    const rateGroup = mkDiv("uai-rate-group");
    const videoRateLabel = mkEl("label", "uai-rate-label");
    videoRateLabel.htmlFor = "unipus-video-rate";
    videoRateLabel.textContent = "倍速";
    const videoRateSelect = mkEl("select", "uai-select uai-rate-select");
    videoRateSelect.id = "unipus-video-rate";
    videoRateSelect.disabled = !videoPlaybackEnabled;
    VIDEO_PLAYBACK_RATES.forEach((rate) => {
      const option = mkEl("option");
      option.value = String(rate);
      option.textContent = rate + "倍";
      videoRateSelect.appendChild(option);
    });
    videoRateSelect.value = String(videoPlaybackRate);
    rateGroup.append(videoRateLabel, videoRateSelect);
    videoRow.append(videoToggleGroup, rateGroup);

    videoCheckbox.addEventListener("change", function () {
      videoPlaybackEnabled = this.checked;
      videoRateSelect.disabled = !videoPlaybackEnabled;
      setVideoPlaybackRate(videoPlaybackEnabled, videoRateSelect.value);
      addLog(
        videoPlaybackEnabled
          ? "已启用视频播放模式"
          : "视频页将停留，等你手动播放完成",
      );
    });
    videoRateSelect.addEventListener("change", function () {
      this.value = String(normalizeVideoPlaybackRate(this.value));
      setVideoPlaybackRate(videoPlaybackEnabled, this.value);
      addLog("视频倍速已设置为 " + videoPlaybackRate + "倍");
    });

    settingsCard.append(videoRow);

    // Core Controls Dock (ALWAYS visible in BOTH Expanded and Minimized!)
    const btnContainer = mkDiv("uai-core-actions");
    let startBtn = mkEl("button");
    startBtn.textContent = "开始";
    startBtn.type = "button";
    startBtn.id = "unipus-start-study";

    let pauseBtn = mkEl("button");
    pauseBtn.type = "button";
    pauseBtn.id = "unipus-pause-study";

    const stopBtn = mkEl("button", "uai-stop-btn");
    stopBtn.type = "button";
    stopBtn.textContent = "停止";
    btnContainer.append(startBtn, pauseBtn, stopBtn);

    // Quick AI Actions (Visible when on exercise page, BOTH Expanded and Minimized)
    const actions = mkDiv("uai-card uai-actions-card");
    actions.id = "unipus-page-actions";
    actions.hidden = true;
    const actionHead = mkDiv("uai-card-head uai-actions-head");
    const actionTitle = mkEl("span", "uai-caption");
    actionTitle.textContent = "⚡ 本页 AI 快捷操作";
    actionHead.appendChild(actionTitle);
    const actionItems = mkDiv("uai-actions-items");
    actionItems.id = "unipus-page-actions-items";
    const checkAllPanelBtn = mkEl("button", "uai-ds-btn-primary");
    checkAllPanelBtn.type = "button";
    checkAllPanelBtn.id = "unipus-checkall-btn";
    checkAllPanelBtn.textContent = "✓ 全部勾选";
    checkAllPanelBtn.hidden = true;
    actionItems.append(checkAllPanelBtn);
    actions.append(actionHead, actionItems);

    // Live Telemetry Card (Expanded ONLY)
    const log = mkDiv("uai-card uai-log-card");
    log.id = "unipus-log";
    const logHead = mkDiv("uai-log-head");
    const taskLabel = mkDiv("uai-log-badge");
    const statusDot = mkEl("span", "uai-status-dot");
    const taskLabelText = mkEl("span");
    taskLabelText.textContent = "当前任务";
    taskLabel.append(statusDot, taskLabelText);
    const taskTimer = mkDiv();
    taskTimer.id = "unipus-task-timer";
    logHead.append(taskLabel, taskTimer);
    const taskTitle = mkDiv();
    taskTitle.id = "unipus-current-task";
    const taskState = mkDiv();
    taskState.id = "unipus-task-state";
    log.append(logHead, taskTitle, taskState);

    stack.append(progressCard, settingsCard, btnContainer, actions, log);
    panel.append(header, stack);
    document.body.appendChild(panel);
    enableControlPanelDragging(panel);

    let menuList = [];
    let _menuDetectionDone = false;
    let currentRunIndex = 0;
    let runFinishedFlag = false;
    let stopPageWait;

    const refreshLivePill = () => {
      if (isRunning && isPaused) {
        livePill.textContent = "☕ 已暂停";
      } else if (isRunning) {
        livePill.textContent = "🚀 学习中";
      } else if (runFinishedFlag) {
        livePill.textContent = "🏁 本轮结束";
      } else {
        livePill.textContent = "✨ 待命中";
      }
    };
    const setRunningVisual = (active) => {
      panel.dataset.running = String(active);
      if (!active) panel.dataset.paused = "false";
      if (active) {
        runFinishedFlag = false;
        panel.dataset.finished = "false";
      }
      refreshLivePill();
    };
    const setPauseBtnVisual = (btn, paused) => {
      btn.dataset.paused = String(paused);
      panel.dataset.paused = String(isRunning && paused);
      btn.textContent = paused ? "继续" : "暂停";
      refreshLivePill();
    };
    setPauseBtnVisual(pauseBtn, false);

    stopBtn.addEventListener("click", () => {
      isRunning = false;
      isPaused = false;
      setRunningVisual(false);
      setPauseBtnVisual(pauseBtn, false);
      stopPageWait?.();
      document.dispatchEvent(new Event("unipus:study-ended"));
    });

    const isVisibleEl = (el) => {
      if (!el || !el.getClientRects?.().length) return false;
      if (el.closest?.("[hidden],[inert],[aria-hidden=true]")) return false;
      const st = getComputedStyle(el);
      return st.visibility === "visible" && st.opacity !== "0";
    };
    const inOwnProgressUI = (el) =>
      Boolean(el?.closest?.("#unipus-panel,#unipus-checkall-bar,#unipus-ai-tool,#unipus-ai-status"));
    const isOutcomeCellChecked = (cell) => {
      const native = cell.querySelector('input[type="checkbox"],input[type="radio"]');
      if (native) return Boolean(native.checked);
      const aria = cell.querySelector('[role="checkbox"],[role="radio"]');
      if (aria) return aria.getAttribute("aria-checked") === "true";
      if (cell.querySelector(".ant-checkbox,.ant-radio")) {
        return Boolean(cell.querySelector(".ant-checkbox-checked,.ant-radio-checked"));
      }
      if (cell.querySelector('.anticon-border,[aria-label="border"],.anticon-loading,.anticon-spin')) {
        return false;
      }
      if (cell.querySelector(".anticon")) return true;
      return Boolean(cell.querySelector('[class*="checked"],[class*="selected"],[data-checked="true"]')) ||
        /(?:^|[-_\s])(checked|selected|active|done)(?:$|[-_\s])/i.test(typeof cell.className === "string" ? cell.className : "");
    };
    const scanCheckableOutcomes = () => {
      const root = document.querySelector("#main-content,.main-content,main,.pc-content-container") || document.body;
      for (const table of root.querySelectorAll("table")) {
        if (inOwnProgressUI(table) || !isVisibleEl(table)) continue;
        const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
        const headerCells = headerRow ? [...headerRow.querySelectorAll("th,td")] : [];
        const gotItCol = headerCells.findIndex((c) =>
          /^(?:Got\s*it|已掌握|掌握|学会了|已学会)$/i.test(safeText(c.textContent)),
        );
        if (gotItCol < 0) continue;
        const dataRows = [...table.querySelectorAll("tbody tr, tr.ant-table-row")].filter(
          (tr) =>
            !tr.closest("thead") &&
            !tr.classList.contains("category-name") &&
            !tr.classList.contains("ant-table-measure-row") &&
            isVisibleEl(tr) &&
            tr.cells &&
            tr.cells.length > gotItCol,
        );
        if (!dataRows.length) continue;
        const items = dataRows.map((tr) => {
          const cell = tr.cells[gotItCol];
          return { kind: "table", cell, checked: isOutcomeCellChecked(cell) };
        });
        const checked = items.filter((item) => item.checked).length;
        const anchor = table.closest(".ant-table-wrapper,.ant-spin-nested-loading") || table;
        return { kind: "table", items, checked, total: items.length, anchor };
      }

      const contextText = [
        ...[...document.querySelectorAll(".ant-breadcrumb,.pc-header-tabs-container,.pc-header-tasks-row,h1,h2,h3")].map(
          (el) => (inOwnProgressUI(el) ? "" : safeText(el.textContent)),
        ),
      ].join(" ");
      const directionText = [...root.querySelectorAll(".layout-direction-container")].map(
        (el) => (inOwnProgressUI(el) ? "" : safeText(el.textContent)),
      ).join(" ");
      const isChecklistContext =
        /Review\s*&\s*check|Self[- ]assessment|学习成果|自我评价|自评/i.test(contextText) ||
        /(?:true for you|apply to you|most like you|(?:选择|勾选).{0,30}(?:符合你|符合自己|符合本人|学习成果))/i.test(directionText);
      if (!isChecklistContext) return null;

      const cbItems = [];
      root.querySelectorAll('input[type="checkbox"]:not(:disabled)').forEach((input) => {
        if (inOwnProgressUI(input)) return;
        const host = input.closest("label,.ant-checkbox-wrapper") || input;
        if (!isVisibleEl(host) && !isVisibleEl(input)) return;
        cbItems.push({ kind: "checkbox", input, checked: Boolean(input.checked) });
      });
      root.querySelectorAll('[role="checkbox"]:not([aria-disabled="true"])').forEach((node) => {
        if (inOwnProgressUI(node) || node.querySelector('input[type="checkbox"]') || !isVisibleEl(node)) return;
        cbItems.push({ kind: "checkbox", input: node, checked: node.getAttribute("aria-checked") === "true" });
      });
      if (!cbItems.length) return null;
      const firstEl = cbItems[0].input;
      const anchor = firstEl.closest(".question-abs-question,.layout-reply-container,form,fieldset") || root.firstElementChild;
      if (!anchor) return null;
      return {
        kind: "checkbox",
        items: cbItems,
        checked: cbItems.filter((item) => item.checked).length,
        total: cbItems.length,
        anchor,
      };
    };

    let checkAllInFlight = false;
    let checkAllBarEl = null;
    let checkAllBarInfoEl = null;
    let checkAllBarBtnEl = null;

    const ensureCheckAllBar = () => {
      if (checkAllBarEl) return checkAllBarEl;
      const bar = mkDiv();
      bar.id = "unipus-checkall-bar";
      const infoEl = mkEl("span", "uai-checkall-info");
      const btn = mkEl("button", "uai-checkall-trigger");
      btn.type = "button";
      btn.addEventListener("click", () => runCheckAllOutcomes());
      bar.append(infoEl, btn);
      checkAllBarEl = bar;
      checkAllBarInfoEl = infoEl;
      checkAllBarBtnEl = btn;
      return bar;
    };

    const syncCheckAllUI = () => {
      const info = scanCheckableOutcomes();
      if (!info || info.total <= 0) {
        if (!checkAllPanelBtn.hidden) checkAllPanelBtn.hidden = true;
        if (checkAllBarEl?.isConnected) checkAllBarEl.remove();
        if (![...actionItems.children].some((node) => !node.hidden)) {
          actions.hidden = true;
        }
        return;
      }
      const allDone = info.checked >= info.total;
      const btnLabel = checkAllInFlight
        ? `勾选中 (${info.checked}/${info.total})…`
        : allDone
          ? `✓ 已全部勾选 (${info.checked}/${info.total})`
          : `✓ 全部勾选 (${info.checked}/${info.total})`;
      const btnDisabled = checkAllInFlight || allDone;

      if (checkAllPanelBtn.hidden) checkAllPanelBtn.hidden = false;
      if (actions.hidden) actions.hidden = false;
      if (checkAllPanelBtn.textContent !== btnLabel) checkAllPanelBtn.textContent = btnLabel;
      if (checkAllPanelBtn.disabled !== btnDisabled) checkAllPanelBtn.disabled = btnDisabled;
      checkAllPanelBtn.classList.toggle("is-all-done", allDone && !checkAllInFlight);

      const bar = ensureCheckAllBar();
      const parent = info.anchor?.parentElement;
      if (parent && (bar.parentElement !== parent || bar.nextElementSibling !== info.anchor)) {
        parent.insertBefore(bar, info.anchor);
      }
      const infoText = `📋 学习成果自评 · 已勾选 ${info.checked} / ${info.total} 项`;
      if (checkAllBarInfoEl.textContent !== infoText) checkAllBarInfoEl.textContent = infoText;
      if (checkAllBarBtnEl.textContent !== btnLabel) checkAllBarBtnEl.textContent = btnLabel;
      if (checkAllBarBtnEl.disabled !== btnDisabled) checkAllBarBtnEl.disabled = btnDisabled;
      checkAllBarBtnEl.classList.toggle("is-all-done", allDone && !checkAllInFlight);
    };

    const runCheckAllOutcomes = async () => {
      if (checkAllInFlight) return;
      const initial = scanCheckableOutcomes();
      if (!initial || initial.total <= 0) return;
      checkAllInFlight = true;
      syncCheckAllUI();
      try {
        const total = initial.total;
        for (let idx = 0; idx < total; idx++) {
          const cur = scanCheckableOutcomes();
          const item = cur?.items?.[idx];
          if (!item || item.checked) continue;
          const target = item.kind === "table"
            ? (item.cell.querySelector('input[type="checkbox"],input[type="radio"],button,[role="checkbox"],[role="radio"],[role="button"],.ant-checkbox-wrapper,.ant-checkbox,.anticon') ||
              item.cell.firstElementChild ||
              item.cell)
            : (item.input.closest("label,.ant-checkbox-wrapper") || item.input);
          if (!target) continue;
          const opts = { bubbles: true, cancelable: true, view: window };
          ["pointerdown", "mousedown", "pointerup", "mouseup"].forEach((type) => {
            try {
              const Ev = type.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
              target.dispatchEvent(new Ev(type, opts));
            } catch {}
          });
          if (typeof target.click === "function") {
            target.click();
          } else {
            try { target.dispatchEvent(new MouseEvent("click", opts)); } catch {}
          }
          for (let poll = 0; poll < 40; poll++) {
            await new Promise((resolve) => setTimeout(resolve, 60));
            const spinning = Boolean(document.querySelector("#main-content .ant-spin-spinning, main .ant-spin-spinning"));
            const latest = scanCheckableOutcomes();
            if (!spinning && latest?.items?.[idx]?.checked === true) break;
          }
          await new Promise((resolve) => setTimeout(resolve, 80));
          syncCheckAllUI();
          updateProgressUI();
        }
      } finally {
        checkAllInFlight = false;
        syncCheckAllUI();
        updateProgressUI();
      }
    };

    checkAllPanelBtn.addEventListener("click", () => runCheckAllOutcomes());

    const findProgressMedia = () => {
      const inOwnUI = inOwnProgressUI;
      const docs = [];
      const visited = new Set();
      const collect = (doc) => {
        if (!doc || visited.has(doc)) return;
        visited.add(doc);
        docs.push(doc);
        doc.querySelectorAll("iframe").forEach((fr) => {
          try { collect(fr.contentDocument); } catch {}
        });
      };
      collect(document);
      let visibleVideo = null;
      let progressedAudio = null;
      for (const doc of docs) {
        const root = courseVideoRoot(doc);
        if (!root) continue;
        for (const m of root.querySelectorAll("video")) {
          if (inOwnUI(m)) continue;
          const isVis = visiblePlayer(m) || visiblePlayer(m.closest(".video-js,[class*='video-player']"));
          if (!isVis) continue;
          const validDur = m.ended || (Number.isFinite(m.duration) && m.duration > 0);
          if (!validDur) continue;
          if (!m.paused && !m.ended) return m;
          if (!visibleVideo) visibleVideo = m;
        }
        for (const m of root.querySelectorAll("audio")) {
          if (inOwnUI(m)) continue;
          const dur = Number(m.duration);
          const cur = Number(m.currentTime);
          if (!m.paused && !m.ended && Number.isFinite(dur) && dur > 0) {
            return m;
          }
          if (cur > 0 && Number.isFinite(dur) && dur >= 15) {
            if (!progressedAudio) progressedAudio = m;
          }
        }
      }
      return visibleVideo || progressedAudio;
    };
    const measureQuizProgress = () => {
      const root = document.querySelector("#main-content,.main-content,main") || document.body;
      const inOwnUI = inOwnProgressUI;
      const vocab = [...root.querySelectorAll(".vocabulary-wrapper")].find(
        (el) => !inOwnUI(el) && isVisibleEl(el),
      );
      if (vocab) {
        if (vocab.querySelector(".visual-card")?.textContent?.includes("已学完")) {
          return { hasQuiz: true, done: 1, total: 1, pct: 100, submitted: true, label: "单词已学完", shortLabel: "单词完成" };
        }
        const ratio = vocab.querySelector(".progressBar .ratio")?.textContent?.match(/(\d+)\s*\/\s*(\d+)/);
        if (ratio) {
          const cur = Number(ratio[1]);
          const tot = Math.max(1, Number(ratio[2]));
          const pct = Math.min(100, Math.round((cur / tot) * 100));
          return { hasQuiz: true, done: cur, total: tot, pct, submitted: false, label: `单词 ${cur}/${tot}`, shortLabel: `单词 ${cur}/${tot}` };
        }
      }
      const outcome = scanCheckableOutcomes();
      if (outcome && outcome.kind === "table" && outcome.total > 0) {
        const pct = Math.min(100, Math.round((outcome.checked / outcome.total) * 100));
        return {
          hasQuiz: true,
          done: outcome.checked,
          total: outcome.total,
          pct,
          submitted: outcome.checked >= outcome.total,
          label: `已选 ${outcome.checked}/${outcome.total} 项`,
          shortLabel: `自评 ${outcome.checked}/${outcome.total}`,
        };
      }

      const items = [];
      const seenScoops = new Set();
      root.querySelectorAll(".scoop-select-wrapper").forEach((w) => {
        if (inOwnUI(w) || !isVisibleEl(w)) return;
        const scoop = w.closest(".fe-scoop");
        if (scoop) seenScoops.add(scoop);
        const trig = w.querySelector(".ant-dropdown-trigger.user-answer");
        items.push({ answered: Boolean(trig && !trig.classList.contains("empty")) });
      });
      root.querySelectorAll(".fe-scoop").forEach((sc) => {
        if (seenScoops.has(sc) || inOwnUI(sc) || !isVisibleEl(sc)) return;
        const inp = sc.querySelector("input:not([type=hidden]):not([type=file]),textarea");
        if (inp) {
          seenScoops.add(sc);
          items.push({ answered: String(inp.value || "").trim().length > 0 });
        }
      });

      const discussionSel = ".abs-discussion,.discussion-view,.discussion-course-page-sdk,[data-ipublish-question-group-type=discussion_group]";
      const discussionCommentsSel = ".ds-discussion-recordList,[class*=comment-list],[class*=commentList],[class*=comment-item],[class*=commentItem]";
      root.querySelectorAll(discussionSel).forEach((disc) => {
        if (inOwnUI(disc) || !isVisibleEl(disc)) return;
        const editor = [...disc.querySelectorAll("textarea,[contenteditable=true]")].find(
          (f) => !f.closest(discussionCommentsSel) && isVisibleEl(f),
        );
        if (!editor) return;
        const val = editor.matches("[contenteditable=true]") ? editor.innerText : editor.value;
        items.push({ answered: String(val || "").trim().length > 0 });
      });

      const blockSel = "[data-question-id]:not([data-option-value]),.question-common-abs-choice,.question-common-abs-reply,.question-common-abs-other,.question-abs-question,fieldset";
      const candidates = [...root.querySelectorAll(blockSel)].filter((el) => !inOwnUI(el) && isVisibleEl(el));
      const leafBlocks = candidates.filter(
        (el) => !candidates.some((other) => other !== el && el.contains(other)),
      );
      leafBlocks.forEach((blk) => {
        if (blk.closest(discussionSel) || blk.querySelector(".scoop-select-wrapper,.fe-scoop")) return;
        const hasCheckedNative = Boolean(blk.querySelector("input[type=radio]:checked,input[type=checkbox]:checked"));
        const hasAriaChecked = Boolean(blk.querySelector("[aria-checked=true],[aria-selected=true]"));
        const hasSelectedOpt = [...blk.querySelectorAll(".option,.answer_option,[data-option-value],[class*=strongItem]")].some(
          (n) => [...n.classList].some((c) => /(?:^|[-_])(?:select|selected|checked|active)(?:$|[-_])/i.test(c)),
        );
        const hasTextVal = [...blk.querySelectorAll("textarea,select,input[type=text],input:not([type]),[contenteditable=true][role=textbox]")].some((f) => {
          if (f.matches("[contenteditable=true]")) return String(f.innerText || "").trim().length > 0;
          return String(f.value || "").trim().length > 0;
        });
        const hasUploaded = Boolean(blk.querySelector(".media-status-done"));
        items.push({ answered: hasCheckedNative || hasAriaChecked || hasSelectedOpt || hasTextVal || hasUploaded });
      });

      const submissionTimePattern = /提交时间\s*[:：]\s*(?:\d{4}[-/.])?\d{1,2}[-/.]\d{1,2}\s+\d{1,2}:\d{2}(?::\d{2})?/;
      const hasSubmissionTime = [...document.querySelectorAll(".question-common-course-page,.course-page-buttons,.course-page-tip-time,[class*=submit-time]")]
        .some((node) => isVisibleEl(node) && submissionTimePattern.test(node.textContent || ""));

      const total = items.length;
      if (total === 0) {
        if (hasSubmissionTime) {
          return { hasQuiz: true, done: 1, total: 1, pct: 100, submitted: true, label: "本页已提交", shortLabel: "已提交" };
        }
        return { hasQuiz: false, done: 0, total: 0, pct: 0, submitted: false, label: "本页无习题", shortLabel: "无习题" };
      }
      let done = items.filter((i) => i.answered).length;
      if (hasSubmissionTime) {
        done = total;
      }
      const pct = Math.min(100, Math.round((done / total) * 100));
      return { hasQuiz: true, done, total, pct, submitted: hasSubmissionTime, label: `已答 ${done}/${total} 题`, shortLabel: `答题 ${done}/${total}` };
    };

    let lastCatalogSnapshot = null;
    let sidebarAutoOpened = false;

    const computeCatalogStats = (rows, hasCollapsedUnits = false) => {
      const totalSec = rows.length;
      if (totalSec === 0) return null;
      const hasStatus = rows.some((r) => r.hasStatus);
      let doneSec = 0;
      let halfSec = 0;
      let activeIdx = -1;
      let activeIsDone = false;
      let activeIsHalf = false;
      rows.forEach((r, i) => {
        if (r.isDone) doneSec++;
        else if (r.isHalf) halfSec++;
        if (activeIdx < 0 && r.isActive) {
          activeIdx = i;
          activeIsDone = Boolean(r.isDone);
          activeIsHalf = Boolean(r.isHalf);
        }
      });
      if (activeIdx < 0 && isRunning) {
        activeIdx = Math.min(totalSec - 1, Math.max(0, currentRunIndex));
        if (rows[activeIdx]) {
          activeIsDone = Boolean(rows[activeIdx].isDone);
          activeIsHalf = Boolean(rows[activeIdx].isHalf);
        }
      }
      return { totalSec, doneSec, halfSec, hasStatus, activeIdx, activeIsDone, activeIsHalf, hasCollapsedUnits };
    };

    const readCatalogProgress = () => {
      let result = collectDocCatalogRows(document);
      if (!result.rows.length) {
        try {
          const iw = getIframeWin();
          if (iw?.document && iw.document !== document) {
            result = collectDocCatalogRows(iw.document);
          }
        } catch {}
      }
      if (!result.rows.length && _menuListCache.length > 0) {
        result = {
          rows: _menuListCache.map((n) => ({
            hasStatus: Boolean(n.hasStatus),
            isDone: Boolean(n.isDone),
            isHalf: Boolean(n.isHalf),
            isActive: Boolean(n.isActive),
          })),
          hasCollapsedUnits: false,
        };
      }
      const stats = computeCatalogStats(result.rows, result.hasCollapsedUnits);
      if (stats) {
        lastCatalogSnapshot = { ...stats, pathname: location.pathname };
        return stats;
      }
      if (lastCatalogSnapshot && lastCatalogSnapshot.pathname === location.pathname) {
        return lastCatalogSnapshot;
      }
      return {
        totalSec: 0,
        doneSec: 0,
        halfSec: 0,
        hasStatus: false,
        activeIdx: -1,
        activeIsDone: false,
        activeIsHalf: false,
        hasCollapsedUnits: false,
      };
    };

    const updateProgressUI = () => {
      const cat = readCatalogProgress();
      const { totalSec, doneSec, halfSec, hasStatus, activeIdx, activeIsDone, activeIsHalf, hasCollapsedUnits } = cat;
      const media = findProgressMedia();
      const quiz = measureQuizProgress();

      const mediaRatio = media
        ? (media.ended ? 1 : Math.min(1, Math.max(0, media.currentTime / media.duration)))
        : null;
      const quizRatio = quiz.hasQuiz
        ? (quiz.submitted ? 1 : Math.min(0.95, quiz.done / Math.max(1, quiz.total)))
        : null;
      const pageFrac = mediaRatio !== null && quizRatio !== null
        ? 0.5 * mediaRatio + 0.5 * quizRatio
        : quizRatio !== null
          ? quizRatio
          : mediaRatio !== null
            ? mediaRatio
            : 0;

      let sectionInnerFrac = pageFrac;
      const tabs = getTabs();
      const tasks = getTasks();
      if (tabs.length > 0) {
        const ti = Math.max(0, tabs.findIndex(isTabActive));
        const tabInner = tasks.length > 0
          ? (Math.max(0, tasks.findIndex(isTaskActive)) + pageFrac) / tasks.length
          : pageFrac;
        sectionInnerFrac = (ti + tabInner) / tabs.length;
      } else if (tasks.length > 0) {
        sectionInnerFrac = (Math.max(0, tasks.findIndex(isTaskActive)) + pageFrac) / tasks.length;
      }
      sectionInnerFrac = Math.min(0.99, Math.max(0, sectionInnerFrac));

      let overallPct = 0;
      let overallFormula = "";
      let summaryText = "准备就绪";

      if (totalSec > 0 && hasStatus) {
        let activeContribution = 0;
        if (activeIdx >= 0 && !activeIsDone) {
          activeContribution = Math.min(0.99, Math.max(activeIsHalf ? 0.5 : 0, sectionInnerFrac));
        } else if (activeIdx < 0 && doneSec < totalSec && !quiz.submitted) {
          activeContribution = sectionInnerFrac;
        }
        const effectiveDone = Math.min(totalSec, doneSec + activeContribution);
        const rawPct = Math.round((effectiveDone / totalSec) * 100);
        overallPct = doneSec >= totalSec ? 100 : Math.min(99, Math.max(0, rawPct));
        overallFormula = hasCollapsedUnits
          ? "本单元目录完成度 + 当前小节实时进度"
          : "课程目录完成度 + 当前小节实时进度";
        summaryText = `${hasCollapsedUnits ? "本单元 " : "完成 "}${doneSec}/${totalSec} 节` +
          (halfSec > 0 ? ` · 进行中 ${halfSec}` : "");
      } else if (totalSec > 0) {
        const curIdx = activeIdx >= 0 ? activeIdx : (isRunning ? currentRunIndex : 0);
        const curStep = Math.min(totalSec, Math.max(1, curIdx + 1));
        overallPct = Math.min(99, Math.max(0, Math.round(((curIdx + sectionInnerFrac) / totalSec) * 100)));
        overallFormula = "当前小节位置 + 本节实时进度";
        summaryText = `当前第 ${curStep}/${totalSec} 节`;
      } else if (media && quiz.hasQuiz) {
        const mPct = Math.round(mediaRatio * 100);
        overallPct = Math.round(mPct * 0.5 + quiz.pct * 0.5);
        overallFormula = "当前视频/音频 50% + 本页答题 50%";
        summaryText = quiz.label;
      } else if (quiz.hasQuiz) {
        overallPct = quiz.pct;
        overallFormula = "本页答题 100%";
        summaryText = quiz.label;
      } else if (media) {
        overallPct = Math.round(mediaRatio * 100);
        overallFormula = "当前视频/音频 100%";
        summaryText = media.ended ? "当前音视频已播完" : "等待目录";
      } else {
        overallPct = 0;
        overallFormula = "等待课程目录";
        summaryText = "等待目录";
      }
      overallPct = Math.max(0, Math.min(100, overallPct));

      const mediaPct = media ? Math.round(mediaRatio * 100) : 0;
      const mediaWord = media?.tagName === "AUDIO" ? "音频" : "视频";
      let listenPct = 0;
      let listenLabel = "等待目录";
      let listenShort = "待加载";
      if (media) {
        listenPct = mediaPct;
        listenLabel = media.ended ? `${mediaWord}已播完` : `${mediaWord} ${mediaPct}%`;
        listenShort = totalSec > 0 && hasStatus
          ? `${doneSec}/${totalSec}节 · ${mediaWord}${mediaPct}%`
          : (media.ended ? `${mediaWord}播完` : `${mediaWord} ${mediaPct}%`);
      } else if (totalSec > 0) {
        if (hasStatus) {
          listenPct = Math.round((Math.min(totalSec, doneSec) / totalSec) * 100);
          listenLabel = `已学 ${doneSec}/${totalSec} 节`;
          listenShort = `听课 ${doneSec}/${totalSec}`;
        } else {
          const curIdx = activeIdx >= 0 ? activeIdx : (isRunning ? currentRunIndex : 0);
          const curStep = Math.min(totalSec, Math.max(1, curIdx + 1));
          listenPct = overallPct;
          listenLabel = `第 ${curStep}/${totalSec} 节`;
          listenShort = `课程 ${curStep}/${totalSec}`;
        }
      }

      progressFill.style.width = `${overallPct}%`;
      progressTrack.setAttribute("aria-valuenow", String(overallPct));
      progressTrack.setAttribute("aria-label", `学习综合进度：${overallFormula}`);
      progressTrack.title = `综合进度公式：${overallFormula}`;
      progressPercent.textContent = `${overallPct}%`;
      miniPercent.textContent = `${overallPct}%`;
      progressSummary.textContent = summaryText;

      listenValEl.textContent = listenLabel;
      listenFill.style.width = `${listenPct}%`;
      quizValEl.textContent = quiz.label;
      quizFill.style.width = `${quiz.pct}%`;
      miniMeta.textContent = `🎧 ${listenShort} · ✍️ ${quiz.shortLabel}`;
      syncCheckAllUI();
    };

    const updateTaskTitle = () => {
      const current = document.querySelector(".pc-slider-menu-node.pc-menu-activity,.pc-slider-menu-micro.pc-menu-activity");
      const names = [pickName(current), getTabs().find(isTabActive)?.name, getTasks().find(isTaskActive)?.name];
      const titleText = [...new Set(names.filter(Boolean))].join(" / ") || "等待课件加载";
      if (taskTitle.textContent !== titleText) taskTitle.textContent = titleText;
    };

    function syncMenuCatalog(list) {
      const prevLen = menuList.length;
      if (!Array.isArray(list) || list.length === 0) {
        menuList = [];
        if (startBtn) startBtn.disabled = true;
        updateProgressUI();
        return;
      }
      menuList = list;
      if (startBtn) startBtn.disabled = false;
      if (!isRunning && prevLen !== list.length) {
        addLog("已识别 " + list.length + " 个课程小节");
      }
      updateProgressUI();
    }

    const findActiveMenuIndex = () => {
      const activeMenu = ".pc-menu-activity,[aria-current=true],[aria-current=page]";
      return menuList.findIndex(
        (item) =>
          item.isActive === true ||
          (item.element instanceof Element &&
            (item.element.closest(activeMenu) || item.element.querySelector(activeMenu))),
      );
    };

    setPanelMinimized(panel, false);
    updateTaskTitle();
    syncMenuCatalog([]);

    let pendingProgressTimer;
    const scheduleProgressUpdate = (delayMs = 80) => {
      if (pendingProgressTimer) return;
      pendingProgressTimer = setTimeout(() => {
        pendingProgressTimer = undefined;
        updateTaskTitle();
        updateProgressUI();
      }, delayMs);
    };
    window.addEventListener("hashchange", () => scheduleProgressUpdate(200));
    document.addEventListener("change", () => scheduleProgressUpdate(40), true);
    document.addEventListener("input", () => scheduleProgressUpdate(100), true);
    document.addEventListener("click", (e) => {
      if (panel.contains(e.target)) return;
      scheduleProgressUpdate(90);
    }, true);
    document.addEventListener("timeupdate", () => scheduleProgressUpdate(250), true);
    document.addEventListener("ended", () => scheduleProgressUpdate(60), true);
    document.addEventListener("loadedmetadata", () => scheduleProgressUpdate(60), true);
    new MutationObserver((mutations) => {
      const outside = mutations.some(
        (m) => !panel.contains(m.target) && !(checkAllBarEl && checkAllBarEl.contains(m.target)),
      );
      if (outside) scheduleProgressUpdate(180);
    }).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "aria-checked", "aria-selected", "aria-current"],
    });
    setInterval(() => {
      if (!panel.isConnected) return;
      updateProgressUI();
    }, 1000);

    const tryOpenClosedSidebarOnce = () => {
      if (sidebarAutoOpened || document.querySelector(".pc-slider-menu-container.show")) return false;
      const toggles = [...document.querySelectorAll('img[alt="list"],[class*="pc-header-list"],[aria-label*="目录"]')];
      const toggle = toggles.find((el) => !panel.contains(el) && isVisibleEl(el));
      if (!toggle) return false;
      sidebarAutoOpened = true;
      const clickable = toggle.closest('button,[role="button"],a,[class*="pc-header-list"]') || toggle;
      try { clickable.click(); } catch {}
      return true;
    };

    function initMenuDetection() {
      if (_menuDetectionDone) return;
      clickIKnow();
      requestIframeScan();
      const initialList = getMenuList_main();
      if (initialList && initialList.length > 0) {
        _menuDetectionDone = true;
        syncMenuCatalog(initialList);
        return;
      }
      addLog("正在等待目录加载…");
      setTimeout(() => {
        if (!_menuDetectionDone && getMenuList_main().length === 0) {
          tryOpenClosedSidebarOnce();
        }
      }, 800);
      getMenuListWithRetry(
        15,
        1200,
        (list) => {
          if (!_menuDetectionDone) {
            _menuDetectionDone = true;
            syncMenuCatalog(list);
          }
        },
        () => {
          addLog("暂未识别到课程目录，打开课程后会自动同步");
        },
      );
      watchForMenu(() => {
        if (_menuDetectionDone) return;
        _menuDetectionDone = true;
        addLog("检测到目录更新，正在同步…");
        const fresh = getMenuList_main();
        if (fresh && fresh.length > 0) syncMenuCatalog(fresh);
      }, 20000);
    }

    window.addEventListener("UAI_MENU_READY", (e) => {
      const list = e.detail;
      if (Array.isArray(list) && list.length > 0) {
        _menuDetectionDone = true;
        syncMenuCatalog(list);
      }
    });

    setTimeout(initMenuDetection, 600);

    pauseBtn.onclick = function () {
      isPaused = !isPaused;
      setPauseBtnVisual(pauseBtn, isPaused);
      addLog(isPaused ? "已暂停" : "继续运行");
    };

    startBtn.onclick = function () {
      if (isRunning) {
        addLog("⚠️ 已经在运行中...");
        return;
      }
      if (!Array.isArray(menuList) || menuList.length === 0) {
        const fresh = getMenuList_main();
        if (Array.isArray(fresh) && fresh.length > 0) {
          syncMenuCatalog(fresh);
          addLog("已识别目录，请再点一次开始");
        } else {
          addLog("⚠️ 未识别到目录");
        }
        return;
      }

      const withDeepSeek = startBtn.dataset.deepseekStudy === "true";
      let fromCurrent = withDeepSeek
        ? startBtn.dataset.deepseekFromCurrent === "true"
        : true;
      let startIdx = 0;
      if (fromCurrent) {
        const activeIndex = findActiveMenuIndex();
        if (activeIndex < 0) {
          fromCurrent = false;
        } else {
          startIdx = activeIndex;
        }
      }
      const currentTabIndex = Math.max(0, getTabs().findIndex(isTabActive));
      const currentTaskIndex = Math.max(0, getTasks().findIndex(isTaskActive));
      isRunning = true;
      isPaused = false;
      currentRunIndex = startIdx;
      setRunningVisual(true);
      setPauseBtnVisual(pauseBtn, false);
      shouldRestart = false;
      setVideoPlaybackRate(videoPlaybackEnabled, videoRateSelect.value);
      startBtn.style.display = "none";
      pauseBtn.style.display = "inline-flex";
      stopBtn.style.display = "inline-flex";

      lastStartIdx = startIdx;
      let jobs = menuList.slice(lastStartIdx);
      if (!jobs.length) {
        addLog("⚠️ 目录列表为空，请展开目录后重试");
        isRunning = false;
        setRunningVisual(false);
        startBtn.style.display = "inline-flex";
        pauseBtn.style.display = "none";
        stopBtn.style.display = "none";
        return;
      }
      perStepTime = (DEFAULT_TOTAL_MINUTES * 60) / jobs.length;
      updateProgressUI();

      async function waitForSelection(isSelected, title) {
        if (!withDeepSeek) return;
        for (let attempt = 0; attempt < 25 && isRunning && !shouldRestart; attempt++) {
          if (isSelected()) return;
          clickIKnow();
          await new Promise((resolve) => setTimeout(resolve, 200));
        }
        if (isRunning && !shouldRestart) throw new Error(`未能确认已打开「${title}」`);
      }

      async function requestStudy(kind = "") {
          const runId = kind + performance.now();
          const result = await new Promise((resolve) => {
            const finish = (value) => {
              clearInterval(timeout);
              document.removeEventListener("unipus:study-result", onResult);
              document.removeEventListener("unipus:study-progress", onProgress);
              stopPageWait = undefined;
              resolve(value);
            };
            const onResult = (event) => {
              let value;
              try { value = JSON.parse(event.detail); } catch { return; }
              if (value?.runId === runId) finish(value);
            };
            let remaining = 180;
            const onProgress = (event) => {
              if (event.detail === runId) remaining = 180;
            };
            const timeout = setInterval(() => {
              if (!isPaused && --remaining <= 0) finish({ state: "blocked", message: "等待 AI 答题超时" });
            }, 1000);
            stopPageWait = () => finish({ state: "stopped" });
            document.addEventListener("unipus:study-result", onResult);
            document.addEventListener("unipus:study-progress", onProgress);
            document.dispatchEvent(new CustomEvent("unipus:study-page", { detail: runId }));
          });
          updateProgressUI();
          if (result.state !== "stopped" && result.state !== "done" && result.state !== "skip") {
            throw new Error(result.message || "未能验证本页状态");
          }
          return result;
      }

      async function studyPage(seconds, taskName) {
        updateTaskTitle();
        updateProgressUI();
        let answeredVideo = false;
        const videoCompleted = await waitForCourseVideo(withDeepSeek ? async () => {
          const result = await requestStudy("video-question:");
          answeredVideo ||= result.state === "done";
        } : undefined);
        if (!isRunning || shouldRestart) return;
        if (withDeepSeek) {
          await waitWhilePaused();
          if (!isRunning || shouldRestart) return;
          const result = await requestStudy(videoCompleted && answeredVideo ? "video-submit:" : "");
          if (result.state === "stopped") return;
          clickIKnow();
          if (result.state === "done" || result.advanceNow || videoCompleted) return;
        }
        if (!videoCompleted) await waitTime(seconds, taskName);
      }

      (async function loop() {
        addLog(`🚀 共${jobs.length}个目录，正在按顺序学习`);

        for (let idx = 0; isRunning && idx < jobs.length; idx++) {
          await waitWhilePaused();
          if (!isRunning || isPaused) continue;
          shouldRestart = false;
          currentRunIndex = lastStartIdx + idx;
          updateProgressUI();
          const resumeCurrent = fromCurrent;
          fromCurrent = false;

          clickIKnow();
          addLog(
            `📂 [${lastStartIdx + idx + 1}/${menuList.length}] ${jobs[idx].micro}`,
          );

          if (!resumeCurrent && jobs[idx].element) {
            clickIKnow();
            const ok = await safeClickAsync(jobs[idx].element);
            clickIKnow();
            if (!ok) {
              if (withDeepSeek) throw new Error(`未能打开「${jobs[idx].micro}」`);
              addLog("⚠️ 目录点击失败，已跳过此目录");
              continue;
            }
          }

          if (shouldRestart) continue;

          clickIKnow();
          await waitForElement(".pc-header-tabs-container", 3000);
          if (shouldRestart) continue;

          clickIKnow();
          const tabs = getTabs();

          if (tabs.length > 0) {
            const tabTime = perStepTime / tabs.length;
            for (let t = resumeCurrent ? currentTabIndex : 0; t < tabs.length; t++) {
              if (shouldRestart) break;
              await waitWhilePaused();
              if (shouldRestart || !isRunning) break;
              clickIKnow();
              addLog(`📑 Tab[${t + 1}/${tabs.length}]: ${tabs[t].name}`);
              if (tabs[t].element && tabs.length > 1 && !isTabActive(tabs[t])) {
                clickIKnow();
                safeClick(tabs[t].element);
                clickIKnow();
                await waitForSelection(() => isTabActive(getTabs()[t] ?? {}), tabs[t].name);
              }
              if (shouldRestart) break;
              clickIKnow();
              await waitForElement(".pc-header-tasks-row", 3000);
              if (shouldRestart) break;
              clickIKnow();
              const tabTasks = getTasks();
              if (tabTasks.length > 0) {
                const taskTime = tabTime / tabTasks.length;
                for (let k = resumeCurrent && t === currentTabIndex ? currentTaskIndex : 0; k < tabTasks.length; k++) {
                  if (shouldRestart) break;
                  await waitWhilePaused();
                  if (shouldRestart || !isRunning) break;
                  const taskName = `✏️ Task[${k + 1}/${tabTasks.length}]: ${tabTasks[k].name}`;
                  if (
                    tabTasks[k].element &&
                    tabTasks.length > 1 &&
                    !isTaskActive(tabTasks[k])
                  ) {
                    clickIKnow();
                    tabTasks[k].element.click();
                    clickIKnow();
                    await waitForSelection(() => isTaskActive(getTasks()[k] ?? {}), tabTasks[k].name);
                  }
                  await studyPage(taskTime, taskName);
                  if (shouldRestart || !isRunning) break;
                  clickIKnow();
                }
                if (shouldRestart) break;
              } else {
                await studyPage(tabTime, "");
                if (shouldRestart || !isRunning) break;
                clickIKnow();
              }
            }
            if (shouldRestart) continue;
          } else {
            const directTasks = getTasks();
            if (directTasks.length > 0) {
              const taskTime = perStepTime / directTasks.length;
              for (let k = resumeCurrent ? currentTaskIndex : 0; k < directTasks.length; k++) {
                if (shouldRestart) break;
                await waitWhilePaused();
                if (shouldRestart || !isRunning) break;
                const taskName = `✏️ Task[${k + 1}/${directTasks.length}]: ${directTasks[k].name}`;
                if (
                  directTasks[k].element &&
                  directTasks.length > 1 &&
                  !isTaskActive(directTasks[k])
                ) {
                  clickIKnow();
                  directTasks[k].element.click();
                  clickIKnow();
                  await waitForSelection(() => isTaskActive(getTasks()[k] ?? {}), directTasks[k].name);
                }
                await studyPage(taskTime, taskName);
                if (shouldRestart || !isRunning) break;
                clickIKnow();
              }
              if (shouldRestart) continue;
            } else {
              await studyPage(perStepTime, "");
              if (shouldRestart) continue;
              clickIKnow();
            }
          }
        }

        if (isRunning) {
          runFinishedFlag = true;
          panel.dataset.finished = "true";
          addLog("🏁 本轮自动学习执行完毕，完成情况以平台进度为准。");
        } else {
          addLog("已停止刷课。");
        }
      })().catch((error) => {
        addLog(`⏸️ 已停在当前页：${error.message}`);
      }).finally(() => {
        isRunning = false;
        isPaused = false;
        setRunningVisual(false);
        setPauseBtnVisual(pauseBtn, false);
        startBtn.style.display = "inline-flex";
        pauseBtn.style.display = "none";
        stopBtn.style.display = "none";
        startBtn.textContent = "开始";
        updateProgressUI();
        if (withDeepSeek) document.dispatchEvent(new Event("unipus:study-ended"));
      });
    };
  }

  async function waitWhilePaused() {
    while (isPaused && isRunning && !shouldRestart) {
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  async function waitTime(seconds, taskName) {
    let remaining = Math.round(seconds);
    let tick = 0;
    while (remaining > 0) {
      await waitWhilePaused();
      if (shouldRestart || !isRunning) break;
      if (tick % 5 === 0) clickIKnow();
      tick++;
      if (taskName) addLog(`${taskName} ⏳${remaining}秒`, true);
      await new Promise((r) => setTimeout(r, 1000));
      remaining--;
    }
    removeCountdownLine();
  }

  function initializeUI() {
    setTimeout(() => {
      createControlPanel();
      clickIKnow();
      let pendingNotice;
      new MutationObserver(() => {
        if (pendingNotice || !document.querySelector(".system-info-cloud-modal,.know-box,.ipublish-modal-footer-ok")) return;
        pendingNotice = setTimeout(() => {
          pendingNotice = undefined;
          clickIKnow();
        }, 120);
      }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    }, 1600);
  }

  // 兼容页面加载完成后才注入脚本的情况
  if (document.readyState === "complete") {
    initializeUI();
  } else {
    window.addEventListener("load", initializeUI, { once: true });
  }
})();
