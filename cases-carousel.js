/* ==========================================================================
   Компонент бесконечной адаптивной карусели кейсов и модального окна
   ========================================================================== */

(function () {
  "use strict";

  var casesList = Array.isArray(window.REGIONIT_CASES) ? window.REGIONIT_CASES : [];
  if (!casesList.length) return;

  var sectionEl = document.querySelector("[data-cases-carousel]");
  var viewportEl = document.querySelector("[data-cases-viewport]");
  var trackEl = document.querySelector("[data-cases-track]");
  var prevBtn = document.querySelector("[data-cases-prev]");
  var nextBtn = document.querySelector("[data-cases-next]");

  var modalEl = document.getElementById("case-modal");
  var modalSurfaceEl = modalEl ? modalEl.querySelector(".case-dialog-surface") : null;
  var modalCloseBtn = modalEl ? modalEl.querySelector("[data-case-close]") : null;
  var modalCtaBtn = modalEl ? modalEl.querySelector("[data-case-cta]") : null;
  var modalTitleEl = document.getElementById("case-modal-title");
  var modalSubtitleEl = document.getElementById("case-modal-subtitle");
  var modalImgEl = document.getElementById("case-modal-img");
  var modalDescEl = document.getElementById("case-modal-desc");

  if (!sectionEl || !viewportEl || !trackEl || !prevBtn || !nextBtn || !modalEl) {
    return;
  }

  var TOTAL = casesList.length;
  var AUTO_INTERVAL_MS = 4000;
  var COOLDOWN_MS = 5000;
  var TRANSITION_CSS = "transform 0.52s cubic-bezier(0.22, 0.61, 0.36, 1)";
  var DRAG_CLICK_THRESHOLD_PX = 8;
  var SNAP_THRESHOLD_RATIO = 0.16;
  var MAX_DRAG_CARDS = Math.max(1, TOTAL - 1);

  var currentIndex = TOTAL;
  var stepPx = 0;
  var currentTranslateX = 0;

  var isHovering = false;
  var isModalOpen = false;
  var isTransitioning = false;
  var pauseUntil = 0;

  var autoTimerId = null;
  var transitionFallbackId = null;
  var dragClickTimerId = null;
  var resizeRafId = null;

  var dragState = {
    active: false,
    pointerId: null,
    pointerType: "mouse",
    startX: 0,
    startY: 0,
    lastDx: 0,
    startTranslateX: 0,
    draggingHorizontal: false,
    canceledVertical: false
  };
  var suppressCardClick = false;
  var lastOpenerEl = null;
  var lastOpenedCaseId = "";
  var suppressCloseFocusRestore = false;

  var reducedMotionQuery = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : { matches: false };

  function isReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  }

  function findCaseById(id) {
    for (var i = 0; i < casesList.length; i += 1) {
      if (casesList[i].id === id) {
        return casesList[i];
      }
    }
    return null;
  }

  function createCardElement(item, isClone) {
    var card = document.createElement("button");
    card.type = "button";
    card.className = "case-card";
    card.dataset.caseId = item.id;

    if (isClone) {
      card.setAttribute("aria-hidden", "true");
      card.setAttribute("tabindex", "-1");
      card.dataset.clone = "true";
    } else {
      card.setAttribute("aria-label", item.title + ". Подробнее о кейсе");
    }

    var media = document.createElement("span");
    media.className = "case-card-media";

    var img = document.createElement("img");
    img.className = "case-card-img";
    img.src = item.image;
    img.alt = isClone ? "" : (item.imageAlt || item.title);
    img.loading = "eager";
    img.decoding = "async";
    img.draggable = false;

    media.appendChild(img);

    var body = document.createElement("span");
    body.className = "case-card-body";

    var title = document.createElement("span");
    title.className = "case-card-title";
    title.textContent = item.title;

    var desc = document.createElement("span");
    desc.className = "case-card-desc";
    desc.textContent = item.shortDescription;

    body.appendChild(title);
    body.appendChild(desc);

    card.appendChild(media);
    card.appendChild(body);
    return card;
  }

  function renderSlides() {
    var fragment = document.createDocumentFragment();
    var i;

    for (i = 0; i < TOTAL; i += 1) {
      fragment.appendChild(createCardElement(casesList[i], true));
    }
    for (i = 0; i < TOTAL; i += 1) {
      fragment.appendChild(createCardElement(casesList[i], false));
    }
    for (i = 0; i < TOTAL; i += 1) {
      fragment.appendChild(createCardElement(casesList[i], true));
    }

    trackEl.textContent = "";
    trackEl.appendChild(fragment);
  }

  function measureStep() {
    var cards = trackEl.children;
    if (cards.length >= 2) {
      stepPx = cards[1].offsetLeft - cards[0].offsetLeft;
    } else if (cards.length === 1) {
      stepPx = cards[0].getBoundingClientRect().width;
    } else {
      stepPx = 0;
    }
  }

  function setTranslate(px, animate) {
    currentTranslateX = px;
    if (!animate || isReducedMotion()) {
      trackEl.style.transition = "none";
      trackEl.style.transform = "translate3d(" + px + "px, 0, 0)";
      void trackEl.offsetHeight;
    } else {
      trackEl.style.transition = TRANSITION_CSS;
      trackEl.style.transform = "translate3d(" + px + "px, 0, 0)";
    }
  }

  function applyIndex(animate) {
    if (!stepPx) measureStep();
    setTranslate(-currentIndex * stepPx, animate);
  }

  function normalizeIndexIfNeeded() {
    var normalized = currentIndex;
    while (normalized >= TOTAL * 2) {
      normalized -= TOTAL;
    }
    while (normalized < TOTAL) {
      normalized += TOTAL;
    }
    if (normalized !== currentIndex) {
      currentIndex = normalized;
      applyIndex(false);
    }
  }

  function clearTransitionFallback() {
    if (transitionFallbackId !== null) {
      window.clearTimeout(transitionFallbackId);
      transitionFallbackId = null;
    }
  }

  function finishTransition() {
    clearTransitionFallback();
    if (!isTransitioning) return;
    isTransitioning = false;
    normalizeIndexIfNeeded();
  }

  function goToDelta(delta) {
    if (!stepPx) measureStep();
    if (isTransitioning) {
      isTransitioning = false;
      clearTransitionFallback();
    }
    normalizeIndexIfNeeded();

    var clampedDelta = Math.max(-MAX_DRAG_CARDS, Math.min(MAX_DRAG_CARDS, delta));
    if (clampedDelta === 0) {
      applyIndex(true);
      return;
    }

    currentIndex += clampedDelta;

    if (isReducedMotion() || document.hidden) {
      applyIndex(false);
      normalizeIndexIfNeeded();
      return;
    }

    isTransitioning = true;
    applyIndex(true);

    clearTransitionFallback();
    transitionFallbackId = window.setTimeout(finishTransition, 620);
  }

  function clearAutoTimer() {
    if (autoTimerId !== null) {
      window.clearTimeout(autoTimerId);
      autoTimerId = null;
    }
  }

  function canAutoPlay() {
    return !isReducedMotion() && !isHovering && !isModalOpen && !document.hidden;
  }

  function scheduleAutoAdvance(baseDelayMs) {
    clearAutoTimer();
    if (!canAutoPlay()) return;

    var remainingCooldown = Math.max(0, pauseUntil - Date.now());
    var delay = Math.max(baseDelayMs, remainingCooldown);

    autoTimerId = window.setTimeout(function () {
      autoTimerId = null;
      if (!canAutoPlay()) return;
      if (Date.now() < pauseUntil) {
        scheduleAutoAdvance(AUTO_INTERVAL_MS);
        return;
      }
      goToDelta(1);
      scheduleAutoAdvance(AUTO_INTERVAL_MS);
    }, delay);
  }

  function registerInteraction() {
    pauseUntil = Date.now() + COOLDOWN_MS;
    scheduleAutoAdvance(COOLDOWN_MS);
  }

  function getFocusableInModal() {
    var selector = 'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
    var nodes = modalEl.querySelectorAll(selector);
    var result = [];
    for (var i = 0; i < nodes.length; i += 1) {
      if (nodes[i].offsetParent !== null || nodes[i] === modalCloseBtn) {
        result.push(nodes[i]);
      }
    }
    return result;
  }

  function openCaseModal(caseItem, openerEl) {
    if (!caseItem || !modalEl) return;

    lastOpenerEl = openerEl || null;
    lastOpenedCaseId = caseItem.id;

    if (modalTitleEl) {
      modalTitleEl.textContent = caseItem.title;
    }
    if (modalSubtitleEl) {
      modalSubtitleEl.textContent = caseItem.subtitle || "";
    }
    if (modalImgEl) {
      modalImgEl.src = caseItem.image;
      modalImgEl.alt = caseItem.imageAlt || caseItem.title;
    }
    if (modalDescEl) {
      modalDescEl.textContent = "";
      var blocks = Array.isArray(caseItem.fullDescription)
        ? caseItem.fullDescription
        : [caseItem.shortDescription];

      for (var i = 0; i < blocks.length; i += 1) {
        var block = blocks[i];
        var p = document.createElement("p");
        if (block && typeof block === "object" && block.heading) {
          var strong = document.createElement("strong");
          strong.textContent = block.heading + " ";
          p.appendChild(strong);
          p.appendChild(document.createTextNode(block.text || ""));
        } else {
          p.textContent = String(block || "");
        }
        modalDescEl.appendChild(p);
      }
    }

    if (modalSurfaceEl) {
      modalSurfaceEl.scrollTop = 0;
    }

    if (modalCtaBtn) {
      modalCtaBtn.setAttribute("data-context", "Консультация по кейсу: " + caseItem.title);
    }

    isModalOpen = true;
    clearAutoTimer();

    if (typeof modalEl.showModal === "function") {
      if (!modalEl.open) {
        modalEl.showModal();
      }
    } else {
      modalEl.setAttribute("open", "");
    }

    if (modalCloseBtn) {
      window.requestAnimationFrame(function () {
        modalCloseBtn.focus();
      });
    }
  }

  function closeCaseModal() {
    if (!modalEl) return;
    if (typeof modalEl.close === "function" && modalEl.open) {
      modalEl.close();
    } else {
      modalEl.removeAttribute("open");
      handleModalClosed();
    }
  }

  function handleModalClosed() {
    isModalOpen = false;

    if (suppressCloseFocusRestore) {
      suppressCloseFocusRestore = false;
      registerInteraction();
      return;
    }

    var targetToFocus = null;

    if (lastOpenerEl && document.contains(lastOpenerEl) && lastOpenerEl.getAttribute("tabindex") !== "-1") {
      targetToFocus = lastOpenerEl;
    } else if (lastOpenedCaseId) {
      targetToFocus = trackEl.querySelector('.case-card:not([data-clone="true"])[data-case-id="' + lastOpenedCaseId + '"]');
    }

    if (targetToFocus && typeof targetToFocus.focus === "function") {
      targetToFocus.focus({ preventScroll: true });
    }

    registerInteraction();
  }

  function onCaseCtaClick() {
    suppressCloseFocusRestore = true;
    closeCaseModal();
  }

  function onPrevClick() {
    registerInteraction();
    goToDelta(-1);
  }

  function onNextClick() {
    registerInteraction();
    goToDelta(1);
  }

  function onTrackClick(event) {
    if (suppressCardClick) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    var card = event.target.closest(".case-card");
    if (!card || !trackEl.contains(card)) return;
    var item = findCaseById(card.dataset.caseId);
    if (!item) return;
    registerInteraction();
    openCaseModal(item, card);
  }

  function onTrackTransitionEnd(event) {
    if (event.target !== trackEl || event.propertyName !== "transform") return;
    finishTransition();
  }

  function onPointerEnterSection(event) {
    if (event.pointerType === "touch") return;
    isHovering = true;
    clearAutoTimer();
  }

  function onPointerLeaveSection(event) {
    if (event.pointerType === "touch") return;
    isHovering = false;
    scheduleAutoAdvance(AUTO_INTERVAL_MS);
  }

  function onPointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;

    dragState.active = true;
    dragState.pointerId = event.pointerId;
    dragState.pointerType = event.pointerType || "mouse";
    dragState.startX = event.clientX;
    dragState.startY = event.clientY;
    dragState.lastDx = 0;
    dragState.startTranslateX = currentTranslateX;
    dragState.draggingHorizontal = false;
    dragState.canceledVertical = false;
  }

  function onWindowPointerMove(event) {
    if (!dragState.active || event.pointerId !== dragState.pointerId) return;
    if (dragState.canceledVertical) return;

    var dx = event.clientX - dragState.startX;
    var dy = event.clientY - dragState.startY;

    if (!dragState.draggingHorizontal) {
      if (Math.abs(dy) > Math.abs(dx) && Math.abs(dy) > DRAG_CLICK_THRESHOLD_PX) {
        dragState.canceledVertical = true;
        return;
      }
      if (Math.abs(dx) < DRAG_CLICK_THRESHOLD_PX) {
        return;
      }

      dragState.draggingHorizontal = true;
      suppressCardClick = true;
      if (isTransitioning) {
        isTransitioning = false;
        clearTransitionFallback();
      }
      normalizeIndexIfNeeded();
      if (!stepPx) measureStep();
      dragState.startTranslateX = -currentIndex * stepPx;
      viewportEl.classList.add("is-dragging");
      registerInteraction();
    }

    if (dragState.pointerType === "mouse") {
      event.preventDefault();
    }

    var maxPx = MAX_DRAG_CARDS * stepPx;
    var clampedDx = Math.max(-maxPx, Math.min(maxPx, dx));
    dragState.lastDx = clampedDx;
    setTranslate(dragState.startTranslateX + clampedDx, false);
  }

  function endDrag(event) {
    if (!dragState.active || event.pointerId !== dragState.pointerId) return;

    var wasHorizontal = dragState.draggingHorizontal;
    var dx = dragState.lastDx;

    dragState.active = false;
    dragState.pointerId = null;
    dragState.draggingHorizontal = false;
    viewportEl.classList.remove("is-dragging");

    if (wasHorizontal) {
      registerInteraction();
      if (!stepPx) measureStep();

      var deltaCards = 0;
      if (stepPx > 0) {
        var rawCards = -dx / stepPx;
        if (Math.abs(rawCards) >= SNAP_THRESHOLD_RATIO) {
          deltaCards = rawCards > 0
            ? Math.max(1, Math.round(rawCards))
            : Math.min(-1, Math.round(rawCards));
        }
      }

      goToDelta(deltaCards);

      if (dragClickTimerId !== null) {
        window.clearTimeout(dragClickTimerId);
      }
      dragClickTimerId = window.setTimeout(function () {
        suppressCardClick = false;
        dragClickTimerId = null;
      }, 60);
    }
  }

  function onModalClick(event) {
    if (event.target === modalEl) {
      closeCaseModal();
    }
  }

  function onModalKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeCaseModal();
      return;
    }

    if (event.key !== "Tab") return;
    var focusable = getFocusableInModal();
    if (!focusable.length) return;

    var firstEl = focusable[0];
    var lastEl = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === firstEl) {
      event.preventDefault();
      lastEl.focus();
    } else if (!event.shiftKey && document.activeElement === lastEl) {
      event.preventDefault();
      firstEl.focus();
    }
  }

  function onResize() {
    if (resizeRafId !== null) return;
    resizeRafId = window.requestAnimationFrame(function () {
      resizeRafId = null;
      measureStep();
      normalizeIndexIfNeeded();
      applyIndex(false);
    });
  }

  function onVisibilityChange() {
    if (document.hidden) {
      clearAutoTimer();
    } else {
      scheduleAutoAdvance(AUTO_INTERVAL_MS);
    }
  }

  function onReducedMotionChange() {
    if (isReducedMotion()) {
      clearAutoTimer();
      normalizeIndexIfNeeded();
      applyIndex(false);
    } else {
      scheduleAutoAdvance(AUTO_INTERVAL_MS);
    }
  }

  renderSlides();
  measureStep();
  applyIndex(false);
  scheduleAutoAdvance(AUTO_INTERVAL_MS);

  prevBtn.addEventListener("click", onPrevClick);
  nextBtn.addEventListener("click", onNextClick);
  trackEl.addEventListener("click", onTrackClick);
  trackEl.addEventListener("transitionend", onTrackTransitionEnd);
  sectionEl.addEventListener("pointerenter", onPointerEnterSection);
  sectionEl.addEventListener("pointerleave", onPointerLeaveSection);
  viewportEl.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onWindowPointerMove);
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  window.addEventListener("resize", onResize);
  document.addEventListener("visibilitychange", onVisibilityChange);

  if (modalCloseBtn) {
    modalCloseBtn.addEventListener("click", closeCaseModal);
  }
  if (modalCtaBtn) {
    modalCtaBtn.addEventListener("click", onCaseCtaClick);
  }
  modalEl.addEventListener("click", onModalClick);
  modalEl.addEventListener("keydown", onModalKeyDown);
  modalEl.addEventListener("close", handleModalClosed);

  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", onReducedMotionChange);
  } else if (typeof reducedMotionQuery.addListener === "function") {
    reducedMotionQuery.addListener(onReducedMotionChange);
  }

  window.REGIONIT_CASES_CAROUSEL = {
    destroy: function () {
      clearAutoTimer();
      clearTransitionFallback();
      if (dragClickTimerId !== null) window.clearTimeout(dragClickTimerId);
      if (resizeRafId !== null) window.cancelAnimationFrame(resizeRafId);

      prevBtn.removeEventListener("click", onPrevClick);
      nextBtn.removeEventListener("click", onNextClick);
      trackEl.removeEventListener("click", onTrackClick);
      trackEl.removeEventListener("transitionend", onTrackTransitionEnd);
      sectionEl.removeEventListener("pointerenter", onPointerEnterSection);
      sectionEl.removeEventListener("pointerleave", onPointerLeaveSection);
      viewportEl.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onWindowPointerMove);
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibilityChange);

      if (modalCloseBtn) {
        modalCloseBtn.removeEventListener("click", closeCaseModal);
      }
      if (modalCtaBtn) {
        modalCtaBtn.removeEventListener("click", onCaseCtaClick);
      }
      modalEl.removeEventListener("click", onModalClick);
      modalEl.removeEventListener("keydown", onModalKeyDown);
      modalEl.removeEventListener("close", handleModalClosed);

      if (typeof reducedMotionQuery.removeEventListener === "function") {
        reducedMotionQuery.removeEventListener("change", onReducedMotionChange);
      } else if (typeof reducedMotionQuery.removeListener === "function") {
        reducedMotionQuery.removeListener(onReducedMotionChange);
      }
    }
  };
})();
