import { describe, expect, it } from 'vitest';
import { selectPreferredDelegate, shouldPreferCpuForRenderer } from './delegateSelector';

describe('delegateSelector', () => {
  it('prefers CPU for Intel Mesa/ANGLE iGPUs and software renderers', () => {
    expect(
      shouldPreferCpuForRenderer(
        'ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL 4.6)',
      ),
    ).toBe(true);
    expect(
      shouldPreferCpuForRenderer('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))'),
    ).toBe(true);
    expect(shouldPreferCpuForRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(shouldPreferCpuForRenderer('Intel(R) UHD Graphics 630')).toBe(true);
  });

  it('keeps GPU for discrete GPUs, Apple Silicon, mobile GPUs, and unknown renderers', () => {
    expect(shouldPreferCpuForRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)')).toBe(false);
    expect(shouldPreferCpuForRenderer('Apple M2 Pro')).toBe(false);
    expect(shouldPreferCpuForRenderer('Adreno (TM) 740')).toBe(false);
    expect(shouldPreferCpuForRenderer(null)).toBe(false);
  });

  it('respects explicit URL override over renderer heuristics', () => {
    expect(selectPreferredDelegate('Apple M2 Pro', 'CPU')).toBe('CPU');
    expect(
      selectPreferredDelegate(
        'ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL 4.6)',
        'GPU',
      ),
    ).toBe('GPU');
  });

  it('selects CPU automatically when renderer matches slow WebGL2 list and no override is set', () => {
    expect(
      selectPreferredDelegate(
        'ANGLE (Intel, Mesa Intel(R) Iris(R) Xe Graphics (ADL GT2), OpenGL 4.6)',
        null,
      ),
    ).toBe('CPU');
    expect(selectPreferredDelegate('NVIDIA GeForce RTX 4070', null)).toBe('GPU');
  });
});
