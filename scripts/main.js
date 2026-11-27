(() => {
  const scenes = [...document.querySelectorAll('.scene')];
  const navButtons = [...document.querySelectorAll('[data-scene-index]')];
  const trackedLinks = [...document.querySelectorAll('[data-openpanel-event]')];
  const treeLine = document.querySelector('#tree-line');
  const partnerLogos = [...document.querySelectorAll('.partners-wall__logo')];
  let treeAnimation;
  const PREVIEW_COMMIT_POINT = 0.58;
  const PREVIEW_SENSITIVITY = 120;
  const WHEEL_END_DELAY = 170;
  const TRANSITION_DURATION = 1100;
  const PREVIEW_RETURN_DURATION = 460;

  const hashIndex = scenes.findIndex((scene) => `#${scene.id}` === window.location.hash);
  const initialIndex = scenes.findIndex((scene) => scene.classList.contains('is-active'));
  let currentIndex = hashIndex >= 0 ? hashIndex : Math.max(0, initialIndex);
  let preview = null;
  let isTransitioning = false;
  let isCancellingPreview = false;
  let wheelEndTimer;
  let transitionTimer;
  let previewReturnTimer;
  let touchStartY = null;
  let transitionSource = 'page_load';

  document.documentElement.classList.add('has-motion');

  const track = (eventName, properties = {}) => {
    if (typeof window.op !== 'function') return;

    window.op('track', eventName, properties);
  };

  const trackSceneView = (source) => {
    const scene = scenes[currentIndex];
    if (!scene) return;

    track('scene_viewed', {
      scene_id: scene.id,
      scene_index: currentIndex + 1,
      scene_label: scene.getAttribute('aria-label') || scene.querySelector('h1, h2')?.textContent?.trim() || scene.id,
      navigation_source: source,
    });
  };

  const prepareTree = () => {
    if (!treeLine) return;

    const pathLength = treeLine.getTotalLength();
    treeAnimation?.cancel();
    treeLine.style.strokeDasharray = String(pathLength);
    treeLine.style.strokeDashoffset = String(pathLength);

    return pathLength;
  };

  const drawTree = () => {
    const pathLength = prepareTree();
    if (!pathLength || !treeLine) return;

    const duration = Number.parseFloat(getComputedStyle(treeLine).getPropertyValue('--tree-draw-duration')) * 1000 || 2200;

    window.requestAnimationFrame(() => {
      treeAnimation = treeLine.animate(
        [
          { strokeDashoffset: String(pathLength) },
          { strokeDashoffset: '0' },
        ],
        { duration, easing: 'linear', fill: 'forwards' },
      );
    });
  };

  const shuffle = (items) => {
    const shuffled = [...items];

    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]];
    }

    return shuffled;
  };

  const scatterPartnerLogos = () => {
    if (!partnerLogos.length) return;

    const isMobile = window.matchMedia('(max-width: 44rem)').matches;
    const slots = isMobile
      ? [
          [[15, 22], [12, 17]], [[46, 54], [12, 17]], [[78, 85], [12, 17]],
          [[15, 22], [83, 88]], [[46, 54], [83, 88]], [[78, 85], [83, 88]],
        ]
      : [
          [[12, 26], [12, 26]], [[71, 85], [12, 27]],
          [[9, 23], [34, 47]], [[9, 23], [63, 78]],
          [[77, 89], [35, 49]], [[77, 89], [63, 78]],
        ];

    shuffle(slots).forEach(([[xMin, xMax], [yMin, yMax]], index) => {
      const logo = partnerLogos[index];
      const rotation = Math.round((Math.random() * 16 - 8) * 10) / 10;
      const x = xMin + Math.random() * (xMax - xMin);
      const y = yMin + Math.random() * (yMax - yMin);

      logo.style.setProperty('--x', `${x}%`);
      logo.style.setProperty('--y', `${y}%`);
      logo.style.setProperty('--rotation', `${rotation}deg`);
    });
  };

  const render = () => {
    scenes.forEach((scene, index) => {
      scene.classList.toggle('is-active', index === currentIndex);
      scene.classList.toggle('is-before', index < currentIndex);
      scene.classList.toggle('is-after', index > currentIndex);
      scene.setAttribute('aria-hidden', String(index !== currentIndex));
    });

    navButtons.forEach((button, index) => {
      button.toggleAttribute('aria-current', index === currentIndex);
    });
  };

  const resetSceneAnimationClasses = () => {
    scenes.forEach((scene) => {
      scene.classList.remove(
        'is-entering',
        'is-leaving-next',
        'is-leaving-previous',
        'is-preview-entering',
        'is-preview-outgoing',
        'is-preview-cancelling',
      );
      scene.style.removeProperty('--preview-offset');
      scene.style.removeProperty('--preview-scale');
      scene.style.removeProperty('--preview-opacity');
    });
  };

  const finishTransition = () => {
    isTransitioning = false;
    window.clearTimeout(transitionTimer);
    resetSceneAnimationClasses();
    render();
    trackSceneView(transitionSource);
    if (scenes[currentIndex]?.id === 'partners') drawTree();
  };

  const startTransition = (targetIndex, fromPreview = false, source = 'scroll') => {
    const nextIndex = Math.max(0, Math.min(scenes.length - 1, targetIndex));

    if (nextIndex === currentIndex || isTransitioning || isCancellingPreview) return false;

    const previousIndex = currentIndex;
    const direction = Math.sign(nextIndex - previousIndex);
    const outgoingScene = scenes[previousIndex];
    const incomingScene = scenes[nextIndex];

    outgoingScene.classList.add(direction > 0 ? 'is-leaving-next' : 'is-leaving-previous');
    incomingScene.classList.add('is-entering');

    if (!fromPreview) {
      // Lock the off-screen position into a rendered frame before the transition starts.
      void incomingScene.offsetWidth;
    }

    currentIndex = nextIndex;
    transitionSource = source;
    isTransitioning = true;
    if (incomingScene.id === 'partners') {
      prepareTree();
      scatterPartnerLogos();
    }
    render();
    window.history.replaceState(null, '', `#${scenes[currentIndex].id}`);

    window.clearTimeout(transitionTimer);
    transitionTimer = window.setTimeout(finishTransition, TRANSITION_DURATION);

    return true;
  };

  const updatePreview = () => {
    if (!preview) return;

    const { direction, incomingScene, outgoingScene, progress } = preview;
    const incomingOffset = direction * (1 - progress) * 100;
    const outgoingOffset = -direction * progress * 14;

    incomingScene.style.setProperty('--preview-offset', `${incomingOffset}%`);
    outgoingScene.style.setProperty('--preview-offset', `${outgoingOffset}%`);
    outgoingScene.style.setProperty('--preview-scale', String(1 - progress * 0.04));
    outgoingScene.style.setProperty('--preview-opacity', String(1 - progress * 0.54));
  };

  const beginPreview = (direction) => {
    const targetIndex = currentIndex + direction;
    const incomingScene = scenes[targetIndex];
    const outgoingScene = scenes[currentIndex];

    if (!incomingScene || isTransitioning || isCancellingPreview) return false;

    preview = {
      direction,
      targetIndex,
      incomingScene,
      outgoingScene,
      progress: 0,
    };

    incomingScene.classList.add('is-preview-entering');
    outgoingScene.classList.add('is-preview-outgoing');
    updatePreview();
    void incomingScene.offsetWidth;

    return true;
  };

  const cancelPreview = () => {
    if (!preview || isTransitioning) return;

    const cancelledPreview = preview;
    preview = null;
    isCancellingPreview = true;

    cancelledPreview.incomingScene.classList.add('is-preview-cancelling');
    cancelledPreview.outgoingScene.classList.add('is-preview-cancelling');
    cancelledPreview.incomingScene.style.setProperty('--preview-offset', `${cancelledPreview.direction * 100}%`);
    cancelledPreview.outgoingScene.style.setProperty('--preview-offset', '0%');
    cancelledPreview.outgoingScene.style.setProperty('--preview-scale', '1');
    cancelledPreview.outgoingScene.style.setProperty('--preview-opacity', '1');

    window.clearTimeout(previewReturnTimer);
    previewReturnTimer = window.setTimeout(() => {
      isCancellingPreview = false;
      resetSceneAnimationClasses();
      render();
    }, PREVIEW_RETURN_DURATION);
  };

  const discardPreview = () => {
    if (!preview && !isCancellingPreview) return;

    preview = null;
    isCancellingPreview = false;
    window.clearTimeout(wheelEndTimer);
    window.clearTimeout(previewReturnTimer);
    resetSceneAnimationClasses();
    render();
  };

  const commitPreview = () => {
    if (!preview) return;

    const { targetIndex, incomingScene, outgoingScene } = preview;
    preview = null;
    window.clearTimeout(wheelEndTimer);

    incomingScene.classList.remove('is-preview-entering');
    outgoingScene.classList.remove('is-preview-outgoing');
    startTransition(targetIndex, true, 'scroll');
  };

  const normaliseWheelDelta = (event) => {
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * 16;
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * window.innerHeight;
    return event.deltaY;
  };

  const schedulePreviewReturn = () => {
    window.clearTimeout(wheelEndTimer);
    wheelEndTimer = window.setTimeout(cancelPreview, WHEEL_END_DELAY);
  };

  window.addEventListener('wheel', (event) => {
    if (event.ctrlKey) return;

    event.preventDefault();
    if (isTransitioning || isCancellingPreview) return;

    const delta = normaliseWheelDelta(event);
    const direction = Math.sign(delta);

    if (!direction) return;

    if (!preview && !beginPreview(direction)) return;

    const amount = Math.min(Math.abs(delta), 60) / PREVIEW_SENSITIVITY;

    if (direction === preview.direction) {
      preview.progress = Math.min(1, preview.progress + amount);
    } else {
      preview.progress = Math.max(0, preview.progress - amount);
    }

    updatePreview();

    if (preview.progress >= PREVIEW_COMMIT_POINT) {
      commitPreview();
      return;
    }

    schedulePreviewReturn();
  }, { passive: false });

  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const destination = {
      ArrowDown: currentIndex + 1,
      PageDown: currentIndex + 1,
      Space: event.shiftKey ? currentIndex - 1 : currentIndex + 1,
      ArrowUp: currentIndex - 1,
      PageUp: currentIndex - 1,
      Home: 0,
      End: scenes.length - 1,
    }[event.code];

    if (destination === undefined) return;

    event.preventDefault();
    discardPreview();
    startTransition(destination, false, 'keyboard');
  });

  window.addEventListener('touchstart', (event) => {
    if (event.touches.length === 1) touchStartY = event.touches[0].clientY;
  }, { passive: true });

  window.addEventListener('touchmove', (event) => {
    if (touchStartY !== null) event.preventDefault();
  }, { passive: false });

  window.addEventListener('touchend', (event) => {
    if (touchStartY === null || isTransitioning) return;

    const distance = touchStartY - event.changedTouches[0].clientY;
    touchStartY = null;

    if (Math.abs(distance) >= 48) startTransition(currentIndex + Math.sign(distance), false, 'swipe');
  }, { passive: true });

  navButtons.forEach((button) => {
    button.addEventListener('click', () => {
      discardPreview();
      startTransition(Number(button.dataset.sceneIndex), false, 'navigation');
    });
  });

  trackedLinks.forEach((link) => {
    link.addEventListener('click', () => {
      track(link.dataset.openpanelEvent, {
        link_label: link.getAttribute('aria-label') || link.textContent.trim(),
        link_destination: link.href,
        scene_id: link.closest('.scene')?.id || null,
      });
    });
  });

  scenes.forEach((scene) => {
    scene.addEventListener('transitionend', (event) => {
      if (scene.classList.contains('is-entering') && event.propertyName === 'transform') {
        finishTransition();
      }
    });
  });

  render();
  trackSceneView('page_load');
  if (scenes[currentIndex]?.id === 'partners') drawTree();
  if (scenes[currentIndex]?.id === 'partners') scatterPartnerLogos();
})();
