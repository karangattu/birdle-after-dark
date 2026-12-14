// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import * as cameo from '../src/batmanCameo.js';

function createFakeAudioElement(src) {
  const audio = {
    src,
    loop: true,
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

describe('Batman cameo', () => {
  it('keeps the grapple attached to the enlarged actor’s hand', () => {
    const container = document.createElement('div');
    const animation = cameo.createBatmanCameo(container, 'sprite.png');
    animation.reset({ x: 200, y: 220 });
    animation.update(0.45, 200, 220, 40);
    const actor = container.querySelector('.batman-cameo');
    const rope = container.querySelector('.batman-rope');
    expect(parseFloat(actor.style.width)).toBeGreaterThanOrEqual(180);
    // Frame 3's hand is at (77%, 20%) in a 180 × 224 cell.
    expect(parseFloat(rope.style.height)).toBeCloseTo(Math.hypot(248.6 - 380, 152.8 + 120));
  });

  it('chooses an on-screen perch clear of birds and the HUD', () => {
    const position = cameo.chooseCameoPosition(800, 500,
      [{ x: 170, y: 230 }, { x: 400, y: 300 }],
      [{ left: 500, top: 0, right: 800, bottom: 220 }], 90);
    expect(position.x).toBeGreaterThanOrEqual(45);
    expect(position.x).toBeLessThanOrEqual(755);
    expect(position.y).toBeGreaterThanOrEqual(145);
    expect(position.y).toBeLessThanOrEqual(355);
    for (const bird of [{ x: 170, y: 230 }, { x: 400, y: 300 }]) {
      expect(Math.hypot(position.x - bird.x, position.y - bird.y)).toBeGreaterThan(130);
    }
    expect(position.x + 45 <= 500 || position.y - 45 >= 220).toBe(true);
  });

  it('keeps a landscape perch reachable by the raised touch flashlight', () => {
    const birds = Array.from({ length: 9 }, (_, index) => ({ x: 90 + index * 80, y: 100 }));
    const position = cameo.chooseCameoPosition(844, 390, birds, []);
    expect(position.y).toBeLessThanOrEqual(195);
  });

  it('still finds room for the larger cameo on a narrow phone', () => {
    const position = cameo.chooseCameoPosition(320, 640, [], []);
    expect(position).not.toBeNull();
    expect(position.x).toBeGreaterThanOrEqual(90);
    expect(position.x).toBeLessThanOrEqual(230);
  });

  it('plays all twelve supplied poses and restores the perched frame on reset', () => {
    const container = document.createElement('div');
    const animation = cameo.createBatmanCameo(container, 'sprite.jpg');
    const actor = container.querySelector('.batman-cameo');
    animation.reset({ x: 200, y: 220 });
    const perchedPosition = actor.style.backgroundPosition;
    const frames = new Set([perchedPosition]);
    expect(perchedPosition).toBe('0% 0%');
    for (let index = 0; index < 11; index++) {
      animation.update(0.15, 200, 220, 40);
      frames.add(actor.style.backgroundPosition);
    }
    expect(frames.size).toBe(12);
    expect(actor.hidden).toBe(false);
    animation.update(1, 500, 400, 40);
    expect(actor.hidden).toBe(true);
    animation.reset({ x: 300, y: 200 });
    expect(actor.style.backgroundPosition).toBe(perchedPosition);
  });

  it('waits for the beam, fires, swings away once, and resets for a new round', () => {
    const container = document.createElement('div');
    const batman = cameo.createBatmanCameo(container, 'sprite.png');
    const actor = container.querySelector('.batman-cameo');
    batman.reset({ x: 200, y: 220 });
    batman.update(0.1, 500, 400, 40);
    expect(actor.dataset.phase).toBe('perched');
    batman.update(0.1, 200, 220, 40);
    expect(actor.dataset.phase).toBe('firing');
    expect(container.querySelector('.batman-rope').hidden).toBe(true);
    batman.update(0.6, 500, 400, 40);
    expect(actor.dataset.phase).toBe('swinging');
    expect(actor.style.transform).not.toBe('');
    batman.update(2, 200, 220, 40);
    expect(actor.hidden).toBe(true);
    batman.update(1, 200, 220, 40);
    expect(actor.hidden).toBe(true);
    batman.reset({ x: 300, y: 250 });
    expect(actor.hidden).toBe(false);
    expect(actor.dataset.phase).toBe('perched');
    batman.hide();
    expect(actor.hidden).toBe(true);
    expect(container.querySelector('.batman-perch').hidden).toBe(true);
  });

  it('plays the Batman tune only while Batman is visible in the beam and swinging', () => {
    const container = document.createElement('div');
    const audio = createFakeAudioElement('batman.mp3');
    const batman = cameo.createBatmanCameo(container, 'sprite.png', {
      audioUrl: 'batman.mp3',
      createAudioElement: () => audio,
    });
    expect(audio.loop).toBe(false);
    expect(audio.preload).toBe('auto');
    expect(audio.volume).toBe(cameo.BATMAN_AUDIO_VOLUME);

    batman.reset({ x: 200, y: 220 });
    batman.update(0.1, 500, 400, 40);
    expect(audio.play).not.toHaveBeenCalled();

    audio.currentTime = 1.4;
    batman.update(0.1, 200, 220, 40);
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(0);
    expect(audio.paused).toBe(false);
    expect(audio.muted).toBe(false);

    batman.update(0.6, 500, 400, 40);
    expect(audio.paused).toBe(false);
    expect(audio.play).toHaveBeenCalledTimes(1);

    audio.currentTime = 2.1;
    batman.update(2, 200, 220, 40);
    expect(audio.pause).toHaveBeenCalled();
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);
  });

  it('stops and rewinds audio on hide and reset, and replays in a new round', () => {
    const container = document.createElement('div');
    const audio = createFakeAudioElement('batman.mp3');
    const batman = cameo.createBatmanCameo(container, 'sprite.png', {
      audioUrl: 'batman.mp3',
      createAudioElement: () => audio,
    });

    batman.reset({ x: 200, y: 220 });
    batman.update(0.2, 200, 220, 40);
    audio.currentTime = 0.8;
    expect(audio.paused).toBe(false);

    batman.hide();
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);

    batman.reset({ x: 250, y: 240 });
    batman.update(0.2, 250, 240, 40);
    audio.currentTime = 0.5;
    batman.reset({ x: 300, y: 240 });
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);

    batman.update(0.2, 300, 240, 40);
    expect(audio.paused).toBe(false);
    expect(audio.play).toHaveBeenCalledTimes(3);
  });

  it('pauses and resumes audio without rewinding while visible, and ignores resume when hidden or perched', () => {
    const container = document.createElement('div');
    const audio = createFakeAudioElement('batman.mp3');
    const batman = cameo.createBatmanCameo(container, 'sprite.png', {
      audioUrl: 'batman.mp3',
      createAudioElement: () => audio,
    });

    batman.reset({ x: 200, y: 220 });
    batman.pause();
    batman.resume();
    expect(audio.play).not.toHaveBeenCalled();

    batman.update(0.2, 200, 220, 40);
    audio.currentTime = 0.9;
    batman.pause();
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0.9);

    batman.update(0.5, 200, 220, 40);
    expect(audio.paused).toBe(true);

    batman.resume();
    expect(audio.paused).toBe(false);
    expect(audio.currentTime).toBe(0.9);

    batman.hide();
    batman.pause();
    batman.resume();
    expect(audio.paused).toBe(true);
  });

  it('unlocks muted playback cleanly and does not interrupt active visibility', async () => {
    const container = document.createElement('div');
    let resolveUnlock;
    const audio = createFakeAudioElement('batman.mp3');
    audio.play = vi.fn(() => {
      audio.paused = false;
      return new Promise(resolve => {
        resolveUnlock = resolve;
      });
    });

    const batman = cameo.createBatmanCameo(container, 'sprite.png', {
      audioUrl: 'batman.mp3',
      createAudioElement: () => audio,
    });

    batman.unlock();
    expect(audio.play).toHaveBeenCalledTimes(1);
    expect(audio.muted).toBe(true);
    resolveUnlock();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(audio.paused).toBe(true);
    expect(audio.currentTime).toBe(0);
    expect(audio.muted).toBe(false);

    const container2 = document.createElement('div');
    let resolveUnlock2;
    const audio2 = createFakeAudioElement('batman.mp3');
    audio2.play = vi.fn(() => {
      audio2.paused = false;
      return new Promise(resolve => {
        resolveUnlock2 = resolve;
      });
    });
    const batman2 = cameo.createBatmanCameo(container2, 'sprite.png', {
      audioUrl: 'batman.mp3',
      createAudioElement: () => audio2,
    });

    batman2.reset({ x: 200, y: 220 });
    batman2.unlock();
    batman2.update(0.2, 200, 220, 40);
    expect(audio2.muted).toBe(false);
    resolveUnlock2();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(audio2.paused).toBe(false);
  });

  it('does not start audio if a single large delta skips directly to gone', () => {
    const container = document.createElement('div');
    const audio = createFakeAudioElement('batman.mp3');
    const batman = cameo.createBatmanCameo(container, 'sprite.png', {
      audioUrl: 'batman.mp3',
      createAudioElement: () => audio,
    });

    batman.reset({ x: 200, y: 220 });
    batman.update(3, 200, 220, 40);
    expect(audio.play).not.toHaveBeenCalled();
    expect(audio.paused).toBe(true);
  });
});
