/**
 * Checks if the flashlight is currently illuminating a bird.
 * @param {number} flashlightX - The x coordinate of the flashlight center.
 * @param {number} flashlightY - The y coordinate of the flashlight center.
 * @param {Array<{id: string, x: number, y: number}>} birdsInfo - Array of bird objects with their center coordinates.
 * @param {number} radius - The radius of the flashlight beam.
 * @returns {string|null} - The ID of the found bird, or null if none are in range.
 */
export function checkBirdFound(flashlightX, flashlightY, birdsInfo, radius) {
  // O(N) lookup as requested
  for (let i = 0; i < birdsInfo.length; i++) {
    const bird = birdsInfo[i];
    const dx = flashlightX - bird.x;
    const dy = flashlightY - bird.y;
    // Calculate distance squared to avoid Math.sqrt cost
    const distanceSquared = dx * dx + dy * dy;
    
    if (distanceSquared <= radius * radius) {
      return bird.id;
    }
  }
  return null;
}

/**
 * Finds the first unfound bird currently illuminated by the flashlight beam.
 * @param {number} flashlightX - The x coordinate of the flashlight center.
 * @param {number} flashlightY - The y coordinate of the flashlight center.
 * @param {Array<{id: string, x: number, y: number}>} birdsInfo - Array of bird objects with their center coordinates.
 * @param {number} radius - The radius of the flashlight beam.
 * @param {Set<string>|string[]} foundBirdIds - Bird IDs that have already been identified.
 * @returns {string|null} - The ID of the candidate bird, or null if none are in range.
 */
export function getBirdCandidateInBeam(
  flashlightX,
  flashlightY,
  birdsInfo,
  radius,
  foundBirdIds = new Set(),
) {
  const foundBirdSet = foundBirdIds instanceof Set
    ? foundBirdIds
    : new Set(foundBirdIds);

  for (const bird of birdsInfo) {
    if (foundBirdSet.has(bird.id)) {
      continue;
    }

    const deltaX = flashlightX - bird.x;
    const deltaY = flashlightY - bird.y;
    const distanceSquared = deltaX * deltaX + deltaY * deltaY;

    if (distanceSquared <= radius * radius) {
      return bird.id;
    }
  }

  return null;
}

/**
 * Determines the current state of the game.
 * @param {number} timeRemaining - Seconds left on the clock.
 * @param {number} foundBirdsCount - Number of birds found so far.
 * @param {number} totalBirds - Total number of birds to find.
 * @returns {'playing'|'win'|'loss'}
 */
export function isGameOver(timeRemaining, foundBirdsCount, totalBirds) {
  if (foundBirdsCount >= totalBirds) {
    return 'win';
  }
  if (timeRemaining <= 0) {
    return 'loss';
  }
  return 'playing';
}

/**
 * Calculates points for a correct identification.
 * @param {number} timeRemaining - Seconds left on the clock.
 * @param {number} streakCount - Number of correct identifications in a row.
 * @returns {number}
 */
export function calculateIdentificationScore(timeRemaining, streakCount) {
  const baseScore = 100;
  const timeBonus = Math.max(0, timeRemaining) * 5;
  const streakBonus = Math.max(0, streakCount - 1) * 50;

  return baseScore + timeBonus + streakBonus;
}

/**
 * Gets the encouragement label for a correct identification streak.
 * @param {number} streakCount - Number of correct identifications in a row.
 * @returns {string|null}
 */
export function getStreakFeedback(streakCount) {
  if (streakCount <= 0) {
    return null;
  }

  if (streakCount === 1) {
    return 'Sharp eye';
  }

  if (streakCount === 2) {
    return 'Night expert';
  }

  return 'Perfect streak';
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

const BIRD_POSITION_DEFAULTS = {
  topMin: 30,
  topMax: 72,
  leftMin: 8,
  leftMax: 84,
  checklistTopMax: 52,
  checklistLeftMin: 52,
  minHorizontalGap: 24,
  minVerticalGap: 18,
  maxAttempts: 160,
};

const FALLBACK_BIRD_POSITIONS = [
  { top: 34, left: 10 },
  { top: 34, left: 34 },
  { top: 54, left: 18 },
  { top: 54, left: 62 },
  { top: 68, left: 40 },
];

function getBirdPositionOptions(options = {}) {
  return {
    ...BIRD_POSITION_DEFAULTS,
    ...options,
  };
}

function isInReservedHudZone(position, options) {
  return position.top < options.checklistTopMax
    && position.left > options.checklistLeftMin;
}

function overlapsExistingBird(position, existingPositions, options) {
  return existingPositions.some(existingPosition => {
    const horizontalDistance = Math.abs(position.left - existingPosition.left);
    const verticalDistance = Math.abs(position.top - existingPosition.top);

    return horizontalDistance < options.minHorizontalGap
      && verticalDistance < options.minVerticalGap;
  });
}

function isValidBirdPosition(position, existingPositions, options) {
  return !isInReservedHudZone(position, options)
    && !overlapsExistingBird(position, existingPositions, options);
}

function findScannedBirdPosition(existingPositions, options) {
  for (let top = options.topMin; top < options.topMax; top++) {
    for (let left = options.leftMin; left < options.leftMax; left++) {
      const position = { top, left };

      if (isValidBirdPosition(position, existingPositions, options)) {
        return position;
      }
    }
  }

  return null;
}

/**
 * Calculates directional audio mix values for hidden bird calls.
 * @param {number} spotlightX - The x coordinate of the flashlight center.
 * @param {number} spotlightY - The y coordinate of the flashlight center.
 * @param {Array<{id: string, x: number, y: number}>} birdsInfo - Array of bird objects with their center coordinates.
 * @param {Set<string>|string[]} foundBirdIds - Bird IDs that have already been identified.
 * @param {{maxDistance?: number, maxVolume?: number, maxPan?: number, panDistance?: number}} options - Tuning values for the audio hint.
 * @returns {Array<{id: string, volume: number, pan: number, clarity: number}>}
 */
export function getDirectionalBirdCallMix(
  spotlightX,
  spotlightY,
  birdsInfo,
  foundBirdIds = new Set(),
  options = {},
) {
  const foundBirdSet = foundBirdIds instanceof Set
    ? foundBirdIds
    : new Set(foundBirdIds);
  const maxDistance = Math.max(1, options.maxDistance ?? 420);
  const maxVolume = Math.max(0, options.maxVolume ?? 0.22);
  const maxPan = clamp(options.maxPan ?? 0.58, 0, 1);
  const panDistance = Math.max(1, options.panDistance ?? maxDistance);

  return birdsInfo.map(bird => {
    if (foundBirdSet.has(bird.id)) {
      return {
        id: bird.id,
        volume: 0,
        pan: 0,
        clarity: 0,
      };
    }

    const deltaX = bird.x - spotlightX;
    const deltaY = bird.y - spotlightY;
    const distance = Math.hypot(deltaX, deltaY);
    const clarity = clamp(1 - distance / maxDistance, 0, 1);
    const volume = maxVolume * Math.pow(clarity, 1.5);
    const pan = clamp(deltaX / panDistance, -1, 1) * maxPan;

    return {
      id: bird.id,
      volume,
      pan,
      clarity,
    };
  });
}

/**
 * Gets the content and timing for the end-game presentation.
 * @param {'win'|'loss'} result - Final game result.
 * @param {number} timeRemaining - Seconds left on the clock.
 * @returns {{title: string, titleColor: string, message: string, revealMissedBirds: boolean, endScreenDelayMs: number}}
 */
export function getEndGamePresentation(result, timeRemaining) {
  if (result === 'win') {
    return {
      title: 'You Won!',
      titleColor: '#00ffcc',
      message: `You found all the birds with ${timeRemaining} seconds left.`,
      revealMissedBirds: false,
      endScreenDelayMs: 0,
    };
  }

  return {
    title: 'Game Over',
    titleColor: '#ff3333',
    message: 'You ran out of time.',
    revealMissedBirds: true,
    endScreenDelayMs: 3000,
  };
}

/**
 * Determines whether a pointer interaction stayed within tap distance.
 * @param {{x: number, y: number} | null} startPosition - Pointer down position.
 * @param {{x: number, y: number} | null} endPosition - Pointer up position.
 * @param {number} maxDistance - Maximum distance that still counts as a tap.
 * @returns {boolean}
 */
export function isTapInteraction(startPosition, endPosition, maxDistance = 12) {
  if (!startPosition || !endPosition) {
    return false;
  }

  const dx = endPosition.x - startPosition.x;
  const dy = endPosition.y - startPosition.y;

  return dx * dx + dy * dy <= maxDistance * maxDistance;
}

/**
 * Calculates where to render the spotlight and flashlight hand.
 * Mouse keeps direct spotlight control with the hand below the beam. Touch
 * keeps the finger on the hand grip and lifts the spotlight above the hand,
 * so the finger and hand graphic never cover the highlighted area.
 * @param {number} controlX - The pointer x coordinate.
 * @param {number} controlY - The pointer y coordinate.
 * @param {'mouse'|'touch'} controlMode - The active control mode.
 * @param {{width: number, height: number}} handSize - Rendered hand image size.
 * @returns {{spotlightX: number, spotlightY: number, handX: number, handY: number}}
 */
export function getFlashlightPositions(
  controlX,
  controlY,
  controlMode,
  handSize,
) {
  const handWidth = handSize?.width ?? 300;
  const handHeight = handSize?.height ?? 164;
  // Beam radius (40px) + fade (20px) + small gap, kept in px since the beam
  // size is fixed while the hand graphic scales.
  const TOUCH_BEAM_CLEARANCE_PX = 70;

  if (controlMode === 'touch') {
    const handX = controlX - handWidth * (185 / 300);
    const handY = controlY - handHeight * (125 / 164);

    return {
      spotlightX: controlX - handWidth * (31 / 300),
      spotlightY: handY - TOUCH_BEAM_CLEARANCE_PX,
      handX,
      handY,
    };
  }

  return {
    spotlightX: controlX,
    spotlightY: controlY,
    handX: controlX - handWidth * (100 / 300),
    handY: controlY + handHeight * (50 / 164),
  };
}

/**
 * Generates a random coordinate for a bird, avoiding HUD zones and other birds.
 * @param {Array<{top: number, left: number}>} existingPositions - Bird positions already chosen.
 * @param {{topMin?: number, topMax?: number, leftMin?: number, leftMax?: number, checklistTopMax?: number, checklistLeftMin?: number, minHorizontalGap?: number, minVerticalGap?: number, maxAttempts?: number}} options - Placement tuning values.
 * @returns {{top: number, left: number}}
 */
export function getRandomBirdPosition(existingPositions = [], options = {}) {
  const placementOptions = getBirdPositionOptions(options);
  const topRange = placementOptions.topMax - placementOptions.topMin;
  const leftRange = placementOptions.leftMax - placementOptions.leftMin;

  for (let attempt = 0; attempt < placementOptions.maxAttempts; attempt++) {
    const position = {
      top: Math.floor(Math.random() * topRange) + placementOptions.topMin,
      left: Math.floor(Math.random() * leftRange) + placementOptions.leftMin,
    };

    if (isValidBirdPosition(position, existingPositions, placementOptions)) {
      return position;
    }
  }

  const fallbackPosition = FALLBACK_BIRD_POSITIONS.find(position => (
    isValidBirdPosition(position, existingPositions, placementOptions)
  ));

  if (fallbackPosition) {
    return fallbackPosition;
  }

  const scannedPosition = findScannedBirdPosition(existingPositions, placementOptions);

  if (scannedPosition) {
    return scannedPosition;
  }

  return {
    top: placementOptions.topMin,
    left: placementOptions.leftMin,
  };
}

export const NEAR_MISS_RADIUS_MULTIPLIER = 2.2;

export function getNearestUnfoundBirdDistance(
  spotlightX,
  spotlightY,
  birdsInfo,
  foundBirdIds = new Set(),
) {
  const foundBirdSet = foundBirdIds instanceof Set
    ? foundBirdIds
    : new Set(foundBirdIds);

  let nearest = null;

  for (const bird of birdsInfo) {
    if (!bird || foundBirdSet.has(bird.id)) {
      continue;
    }

    const deltaX = spotlightX - bird.x;
    const deltaY = spotlightY - bird.y;
    const distance = Math.hypot(deltaX, deltaY);

    if (!nearest || distance < nearest.distance) {
      nearest = { id: bird.id, distance };
    }
  }

  return nearest;
}

export function getProximityBand(
  distance,
  radius,
  multiplier = NEAR_MISS_RADIUS_MULTIPLIER,
) {
  if (typeof distance !== 'number' || !Number.isFinite(distance) || radius <= 0) {
    return null;
  }

  if (distance <= radius) {
    return 'hot';
  }

  if (distance <= radius * multiplier) {
    return 'warm';
  }

  return null;
}

export const ROUND_COUNTDOWN_STEPS = ['3', '2', '1', 'Go!'];

export function getRoundCountdownSteps() {
  return [...ROUND_COUNTDOWN_STEPS];
}

export function startleMovingBirdState(state, options = {}) {
  const continueDuration = options.continueFlyingDuration ?? 1.0;
  const newState = { ...state };
  const cooldown = newState.startleCooldown ?? 0;
  const canStartle = newState.reactionState === null
    || (newState.reactionState === 'backAndForth' && cooldown <= 0);
  if (canStartle) {
    newState.reactionState = 'continuing';
    newState.reactionTimer = continueDuration;
    newState.isMoving = true;
    newState.isFrozen = false;
    newState.startleCooldown = 0;
  }
  return newState;
}

export function isBirdStartlable(state) {
  if (!state || state.isFrozen) {
    return false;
  }

  if (state.reactionState === null) {
    return true;
  }

  return state.reactionState === 'backAndForth'
    && (state.startleCooldown ?? 0) <= 0;
}

export function updateMovingBirdState(state, deltaTime, options = {}) {
  const speed = options.movingBirdSpeed ?? 0.12;
  const perchDuration = options.perchDuration ?? 3.0;
  const startleCooldownDuration = options.startleCooldownDuration ?? 7.0;
  const random = options.randomFunc ?? Math.random;
  const horizontalOnly = options.horizontalOnly ?? false;

  const newState = { ...state };

  if (newState.isFrozen) {
    return newState;
  }

  if (newState.reactionState === 'continuing') {
    newState.reactionTimer -= deltaTime;
    if (newState.reactionTimer <= 0) {
      newState.reactionState = 'perched';
      newState.reactionTimer = perchDuration;
      newState.isMoving = false;
    }
  } else if (newState.reactionState === 'perched') {
    newState.reactionTimer -= deltaTime;
    if (newState.reactionTimer <= 0) {
      newState.reactionState = 'backAndForth';
      newState.isMoving = true;
      newState.startleCooldown = startleCooldownDuration;
    }
  } else if (newState.reactionState === 'backAndForth') {
    newState.startleCooldown = Math.max(
      0,
      (newState.startleCooldown ?? 0) - deltaTime,
    );
  }

  if (!newState.isMoving) {
    return newState;
  }

  newState.xPercent += newState.velocityXPercent * deltaTime;

  if (horizontalOnly) {
    newState.velocityYPercent = 0;
  } else {
    newState.yPercent += newState.velocityYPercent * deltaTime;
  }

  if (newState.reactionState === 'backAndForth' || horizontalOnly) {
    if (newState.xPercent < 0) {
      newState.xPercent = 0;
      newState.velocityXPercent = -newState.velocityXPercent;
    } else if (newState.xPercent > 100) {
      newState.xPercent = 100;
      newState.velocityXPercent = -newState.velocityXPercent;
    }

    if (!horizontalOnly) {
      if (newState.yPercent < 0) {
        newState.yPercent = 0;
        newState.velocityYPercent = -newState.velocityYPercent;
      } else if (newState.yPercent > 100) {
        newState.yPercent = 100;
        newState.velocityYPercent = -newState.velocityYPercent;
      }
    }
  } else {
    if (newState.xPercent < -15 || newState.xPercent > 115 || newState.yPercent < -15 || newState.yPercent > 115) {
      const horizontal = Math.abs(newState.velocityXPercent) > Math.abs(newState.velocityYPercent);
      const direction = horizontal
        ? (newState.velocityXPercent > 0 ? -1 : 1)
        : (newState.velocityYPercent > 0 ? -1 : 1);

      if (horizontal) {
        newState.xPercent = direction > 0 ? -5 : 105;
        newState.yPercent = 25 + random() * 45;
        newState.velocityXPercent = direction * speed * 100;
        newState.velocityYPercent = (random() - 0.5) * 3;
      } else {
        newState.xPercent = 20 + random() * 60;
        newState.yPercent = direction > 0 ? -5 : 105;
        newState.velocityXPercent = (random() - 0.5) * 4;
        newState.velocityYPercent = direction * speed * 100;
      }
    }
  }

  return newState;
}

