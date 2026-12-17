import { describe, it, expect } from 'vitest';
import { getConfig } from '../../src/api/config.js';

describe('config', () => {
  it('lee URL y clave y quita la barra final', () => {
    expect(getConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co/', VITE_SUPABASE_ANON_KEY: 'k' })).toEqual({
      url: 'https://x.supabase.co',
      anonKey: 'k',
    });
  });

  it('falla con un mensaje claro si falta alguna variable', () => {
    expect(() => getConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toThrow(/\.env/);
    expect(() => getConfig({ VITE_SUPABASE_ANON_KEY: 'k' })).toThrow(/\.env/);
  });
});
