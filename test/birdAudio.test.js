import { describe, it, expect, vi } from 'vitest';
import {
  BIRD_CALL_FILTER_MAX_HZ,
  BIRD_CALL_FILTER_MIN_HZ,
  BIRD_CALL_MAX_VOLUME,
  BIRD_CALL_PROXIMITY_MAX_GAIN,
  createBirdCallAudioController,
  rampAudioParam,
} from '../src/birdAudio.js';

function makeParam(initialValue = 0) {
  const param = {
    value: initialValue,
    cancelAndHoldAtTime: vi.fn(),
    cancelScheduledValues: vi.fn(),
    setValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn((target) => {
      param.value = target;
    }),
  };
  return param;
}

function createFakeAudioContext(state = 'running') {
  const createdNodes = [];
  const context = {
    state,
    currentTime: 10,
    destination: { kind: 'destination' },
    resume: vi.fn().mockResolvedValue(undefined),
    createMediaElementSource: vi.fn(() => ({ connect: vi.fn() })),
    createBiquadFilter: vi.fn(() => {
      const node = {
        type: 'lowpass',
        frequency: makeParam(700),
        Q: { value: 0.5 },
        connect: vi.fn(),
      };
      createdNodes.push(node);
      return node;
    }),
    createGain: vi.fn(() => ({
      gain: makeParam(0),
      connect: vi.fn(),
    })),
    createStereoPanner: vi.fn(() => ({
      pan: makeParam(0),
      connect: vi.fn(),
    })),
  };

  return context;
}

function createFakeAudioElement(src) {
  const audio = {
    src,
    loop: false,
    preload: '',
    volume: 1,
    muted: false,
    paused: true,
    currentTime: 0,
    play: vi.fn(() => {
      audio.paused = false;
      return Promise.resolve();
    }),
    pause: vi.fn(() => {
      audio.paused = true;
    }),
  };
  return audio;
}

describe('birdAudio', () => {
  it('keeps BIRD_CALL_MAX_VOLUME at 0.3 for field guide playback', () => {
    expect(BIRD_CALL_MAX_VOLUME).toBe(0.3);
  });

  describe('rampAudioParam', () => {
    it('uses cancelAndHoldAtTime when available', () => {
      const param = makeParam(0.1);
      rampAudioParam(param, 0.5, 12, 0.06);
      expect(param.cancelAndHoldAtTime).toHaveBeenCalledWith(12);
      expect(param.setTargetAtTime).toHaveBeenCalledWith(0.5, 12, 0.06);
    });

    it('falls back to cancelScheduledValues and setValueAtTime when cancelAndHoldAtTime is missing', () => {
      const param = {
        value: 0.25,
        cancelScheduledValues: vi.fn(),
        setValueAtTime: vi.fn(),
        setTargetAtTime: vi.fn(),
      };
      rampAudioParam(param, 0.8, 5, 0.06);
      expect(param.cancelScheduledValues).toHaveBeenCalledWith(5);
      expect(param.setValueAtTime).toHaveBeenCalledWith(0.25, 5);
      expect(param.setTargetAtTime).toHaveBeenCalledWith(0.8, 5, 0.06);
    });
  });

  describe('createBirdCallAudioController', () => {
    const birdIds = ['barn_owl', 'great_horned_owl'];
    const callSources = {
      barn_owl: '/calls/barn_owl.mp3',
      great_horned_owl: '/calls/great_horned_owl.mp3',
    };

    function setupController(contextState = 'running') {
      const context = createFakeAudioContext(contextState);
      const elements = new Map();
      const onBlocked = vi.fn();
      const ensureAudible = vi.fn(() => false);

      const controller = createBirdCallAudioController({
        birdIds,
        callSources,
        getAudioContext: () => context,
        createAudioElement: (src) => {
          const id = birdIds.find(b => callSources[b] === src);
          const el = createFakeAudioElement(src);
          elements.set(id, el);
          return el;
        },
        ensureAudible,
        onBlocked,
      });

      return { controller, context, elements, onBlocked, ensureAudible };
    }

    it('increases gain and lowpass cutoff as the flashlight gets closer and pans stereo', () => {
      const { controller, context, elements } = setupController();
      controller.start();

      const birdsInfo = [
        { id: 'barn_owl', x: 100, y: 200 },
        { id: 'great_horned_owl', x: 400, y: 200 },
      ];

      controller.update({
        spotlightX: 250,
        spotlightY: 200,
        birdsInfo,
        foundBirdIds: new Set(),
        maxDistance: 500,
        active: true,
      });

      const gainNodes = context.createGain.mock.results.map(r => r.value.gain);
      const filterNodes = context.createBiquadFilter.mock.results.map(r => r.value.frequency);
      const panNodes = context.createStereoPanner.mock.results.map(r => r.value.pan);

      const barnFarGain = gainNodes[0].value;
      const barnFarFreq = filterNodes[0].value;
      expect(panNodes[0].value).toBeLessThan(0);
      expect(panNodes[1].value).toBeGreaterThan(0);

      controller.update({
        spotlightX: 120,
        spotlightY: 200,
        birdsInfo,
        foundBirdIds: new Set(),
        maxDistance: 500,
        active: true,
      });

      expect(gainNodes[0].value).toBeGreaterThan(barnFarGain);
      expect(filterNodes[0].value).toBeGreaterThan(barnFarFreq);
      expect(gainNodes[0].value).toBeGreaterThan(gainNodes[1].value);
      expect(elements.get('barn_owl').paused).toBe(false);
    });

    it('reaches proximity ceiling and full filter cutoff directly on an unfound bird', () => {
      const { controller, context } = setupController();
      controller.start();

      controller.update({
        spotlightX: 100,
        spotlightY: 200,
        birdsInfo: [
          { id: 'barn_owl', x: 100, y: 200 },
          { id: 'great_horned_owl', x: 900, y: 200 },
        ],
        foundBirdIds: new Set(),
        maxDistance: 500,
        active: true,
      });

      const gainNodes = context.createGain.mock.results.map(r => r.value.gain);
      const filterNodes = context.createBiquadFilter.mock.results.map(r => r.value.frequency);

      expect(gainNodes[0].value).toBeCloseTo(BIRD_CALL_PROXIMITY_MAX_GAIN);
      expect(filterNodes[0].value).toBeCloseTo(BIRD_CALL_FILTER_MAX_HZ);
      expect(gainNodes[1].value).toBe(0);
      expect(filterNodes[1].value).toBeCloseTo(BIRD_CALL_FILTER_MIN_HZ);
    });

    it('silences found birds and silences all birds when inactive', () => {
      const { controller, context } = setupController();
      controller.start();

      const birdsInfo = [
        { id: 'barn_owl', x: 100, y: 200 },
        { id: 'great_horned_owl', x: 120, y: 200 },
      ];

      controller.update({
        spotlightX: 110,
        spotlightY: 200,
        birdsInfo,
        foundBirdIds: new Set(['barn_owl']),
        maxDistance: 500,
        active: true,
      });

      const gainNodes = context.createGain.mock.results.map(r => r.value.gain);
      expect(gainNodes[0].value).toBe(0);
      expect(gainNodes[1].value).toBeGreaterThan(0);

      controller.update({
        spotlightX: 110,
        spotlightY: 200,
        birdsInfo,
        foundBirdIds: new Set(['barn_owl']),
        maxDistance: 500,
        active: false,
      });

      expect(gainNodes[0].value).toBe(0);
      expect(gainNodes[1].value).toBe(0);
    });

    it('unlocks context and starts tracks silently during a user gesture', () => {
      const { controller, context, elements } = setupController('suspended');
      controller.unlock({ startSilent: true });

      expect(context.resume).toHaveBeenCalledOnce();
      const gainNodes = context.createGain.mock.results.map(r => r.value.gain);
      gainNodes.forEach(gain => {
        expect(gain.cancelScheduledValues).toHaveBeenCalledWith(10);
        expect(gain.setValueAtTime).toHaveBeenCalledWith(0, 10);
        expect(gain.value).toBe(0);
      });
      elements.forEach(audio => {
        expect(audio.play).toHaveBeenCalledOnce();
      });
    });

    it('resumes suspended AudioContext and paused tracks via resumeIfNeeded', () => {
      const { controller, context, elements } = setupController('suspended');
      controller.initialize();
      expect(context.resume).not.toHaveBeenCalled();

      controller.resumeIfNeeded();
      expect(context.resume).toHaveBeenCalledOnce();
      elements.forEach(audio => {
        expect(audio.play).toHaveBeenCalledOnce();
      });
    });

    it('cancels automation, zeroes gains, and pauses tracks on pause()', () => {
      const { controller, context, elements } = setupController();
      controller.start();
      controller.pause();

      const gainNodes = context.createGain.mock.results.map(r => r.value.gain);
      gainNodes.forEach(gain => {
        expect(gain.cancelScheduledValues).toHaveBeenCalledWith(10);
        expect(gain.setValueAtTime).toHaveBeenCalledWith(0, 10);
        expect(gain.value).toBe(0);
      });
      elements.forEach(audio => {
        expect(audio.pause).toHaveBeenCalledOnce();
      });
    });
  });
});
