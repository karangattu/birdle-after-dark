import { getDirectionalBirdCallMix } from './gameLogic.js';

export const BIRD_CALL_MAX_VOLUME = 0.3;
export const BIRD_CALL_PROXIMITY_MAX_GAIN = 0.9;
export const BIRD_CALL_FILTER_MIN_HZ = 650;
export const BIRD_CALL_FILTER_MAX_HZ = 12000;
export const BIRD_CALL_RAMP_SECONDS = 0.06;

export function rampAudioParam(param, targetValue, now, timeConstant = BIRD_CALL_RAMP_SECONDS) {
  if (!param) {
    return;
  }

  if (typeof param.cancelAndHoldAtTime === 'function') {
    param.cancelAndHoldAtTime(now);
  } else {
    param.cancelScheduledValues?.(now);
    param.setValueAtTime?.(param.value, now);
  }

  if (typeof param.setTargetAtTime === 'function') {
    param.setTargetAtTime(targetValue, now, timeConstant);
  } else {
    param.value = targetValue;
  }
}

export function createBirdCallAudioController({
  birdIds,
  callSources,
  getAudioContext,
  createAudioElement = src => new Audio(src),
  trackAudioElement = () => {},
  ensureAudible = () => false,
  onBlocked = () => {},
}) {
  const nodes = new Map();

  function initialize() {
    const context = getAudioContext();

    if (!context) {
      return null;
    }

    if (nodes.size > 0) {
      return context;
    }

    birdIds.forEach(id => {
      const audio = createAudioElement(callSources[id]);
      audio.loop = true;
      audio.preload = 'auto';
      audio.volume = 1;
      trackAudioElement(audio);

      const source = context.createMediaElementSource(audio);
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      const panner = typeof context.createStereoPanner === 'function'
        ? context.createStereoPanner()
        : null;

      filter.type = 'lowpass';
      filter.frequency.value = BIRD_CALL_FILTER_MIN_HZ;
      filter.Q.value = 0.5;
      gain.gain.value = 0;

      source.connect(filter);
      filter.connect(gain);

      if (panner) {
        panner.pan.value = 0;
        gain.connect(panner);
        panner.connect(context.destination);
      } else {
        gain.connect(context.destination);
      }

      nodes.set(id, { audio, filter, gain, panner });
    });

    return context;
  }

  function playTracks({ resetTime = false, reportBlocked = true } = {}) {
    nodes.forEach(({ audio }) => {
      if (resetTime) {
        try {
          audio.currentTime = 0;
        } catch {
          // Some browsers defer seeking until metadata is available.
        }
      }

      if (!resetTime && !audio.paused) {
        return;
      }

      const playPromise = audio.play();
      if (playPromise?.catch && reportBlocked) {
        playPromise.catch(onBlocked);
      } else {
        playPromise?.catch?.(() => {});
      }
    });
  }

  function unlock({ startSilent = false } = {}) {
    const context = initialize();

    if (!context) {
      return null;
    }

    ensureAudible();
    const resumePromise = context.resume?.();
    resumePromise?.catch?.(() => {});

    if (startSilent) {
      const now = context.currentTime ?? 0;
      nodes.forEach(({ gain }) => {
        gain.gain.cancelScheduledValues?.(now);
        gain.gain.setValueAtTime?.(0, now);
        gain.gain.value = 0;
      });
      playTracks({ resetTime: true, reportBlocked: false });
    }

    return context;
  }

  function start({ resetTime = true, onResumed } = {}) {
    const context = initialize();

    if (!context) {
      return null;
    }

    ensureAudible();

    const resumePromise = context.resume?.();
    if (resumePromise) {
      resumePromise.then(() => onResumed?.()).catch(onBlocked);
    }

    playTracks({ resetTime, reportBlocked: true });
    return context;
  }

  function resumeIfNeeded({ onResumed } = {}) {
    if (nodes.size === 0) {
      return;
    }

    const context = getAudioContext();
    if (!context) {
      return;
    }

    const needsContextResume = context.state && context.state !== 'running';
    let needsTrackPlay = false;

    nodes.forEach(({ audio }) => {
      if (audio.paused) {
        needsTrackPlay = true;
      }
    });

    if (!needsContextResume && !needsTrackPlay) {
      return;
    }

    ensureAudible();

    if (needsContextResume) {
      const resumePromise = context.resume?.();
      if (resumePromise) {
        resumePromise.then(() => onResumed?.()).catch(onBlocked);
      }
    }

    if (needsTrackPlay) {
      playTracks({ resetTime: false, reportBlocked: true });
    }
  }

  function update({
    spotlightX,
    spotlightY,
    birdsInfo,
    foundBirdIds,
    maxDistance,
    active = true,
    maxGain = BIRD_CALL_PROXIMITY_MAX_GAIN,
    maxPan = 0.62,
    panDistance,
  }) {
    const context = getAudioContext();
    if (!context || nodes.size === 0) {
      return;
    }

    const mixes = active
      ? getDirectionalBirdCallMix(
        spotlightX,
        spotlightY,
        birdsInfo,
        foundBirdIds,
        {
          maxDistance,
          maxVolume: maxGain,
          maxPan,
          panDistance: panDistance ?? maxDistance * 0.78,
        },
      )
      : birdIds.map(id => ({ id, volume: 0, pan: 0, clarity: 0 }));

    const mixById = new Map(mixes.map(mix => [mix.id, mix]));
    const now = context.currentTime ?? 0;

    nodes.forEach(({ filter, gain, panner }, id) => {
      const mix = mixById.get(id) ?? { volume: 0, pan: 0, clarity: 0 };
      const clarityFrequency = BIRD_CALL_FILTER_MIN_HZ
        + mix.clarity * (BIRD_CALL_FILTER_MAX_HZ - BIRD_CALL_FILTER_MIN_HZ);

      rampAudioParam(gain.gain, mix.volume, now, BIRD_CALL_RAMP_SECONDS);
      rampAudioParam(filter.frequency, clarityFrequency, now, BIRD_CALL_RAMP_SECONDS);

      if (panner) {
        rampAudioParam(panner.pan, mix.pan, now, BIRD_CALL_RAMP_SECONDS);
      }
    });
  }

  function pause() {
    const context = getAudioContext();
    const now = context?.currentTime ?? 0;

    nodes.forEach(({ audio, gain }) => {
      gain.gain.cancelScheduledValues?.(now);
      gain.gain.setValueAtTime?.(0, now);
      gain.gain.value = 0;
      audio.pause();
    });
  }

  function hasLowOrMutedAudio(threshold) {
    let issue = false;
    nodes.forEach(({ audio }) => {
      if (audio.muted || audio.volume < threshold) {
        issue = true;
      }
    });
    return issue;
  }

  function ensureAllAudible(adjustAudio) {
    let adjusted = false;
    nodes.forEach(({ audio }) => {
      adjusted = adjustAudio(audio) || adjusted;
    });
    return adjusted;
  }

  function getSize() {
    return nodes.size;
  }

  return {
    initialize,
    unlock,
    start,
    resumeIfNeeded,
    update,
    pause,
    hasLowOrMutedAudio,
    ensureAllAudible,
    getSize,
  };
}
