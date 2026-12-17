import { beforeEach, describe, expect, it } from 'vitest';
import { loadAppSettings } from '../talmud/utils/appPreferences';
describe('saved study preferences', () => {
  beforeEach(() => localStorage.clear());
  it('retains currency and nikud when the app reloads', () => {
    localStorage.setItem('talmud_app_settings_v2', JSON.stringify({ uiLang: 'he', defaultCurrency: 'ILS', showNikudByDefault: false, showChavrutaOnDaf: false }));
    expect(loadAppSettings()).toMatchObject({ uiLang: 'he', defaultCurrency: 'ILS', showNikudByDefault: false, showChavrutaOnDaf: false });
  });
  it('migrates legacy language and currency without overwriting saved settings', () => {
    localStorage.setItem('talmud_ui_lang_v1', 'en');
    localStorage.setItem('talmud_default_currency_v1', 'USD');
    expect(loadAppSettings()).toMatchObject({ uiLang: 'en', defaultCurrency: 'USD' });
  });
  it('defaults enableKacunaAutoSpeak to false and retains explicit true', () => {
    expect(loadAppSettings().enableKacunaAutoSpeak).toBe(false);
    localStorage.setItem('talmud_app_settings_v2', JSON.stringify({ enableKacunaAutoSpeak: true }));
    expect(loadAppSettings().enableKacunaAutoSpeak).toBe(true);
  });
  it('defaults enableCommentaryJumpSpotlight to false and retains explicit true', () => {
    expect(loadAppSettings().enableCommentaryJumpSpotlight).toBe(false);
    localStorage.setItem('talmud_app_settings_v2', JSON.stringify({ enableCommentaryJumpSpotlight: true }));
    expect(loadAppSettings().enableCommentaryJumpSpotlight).toBe(true);
  });
  it('defaults enableDhInteractionDimming to false and retains explicit true', () => {
    expect(loadAppSettings().enableDhInteractionDimming).toBe(false);
    localStorage.setItem('talmud_app_settings_v2', JSON.stringify({ enableDhInteractionDimming: true }));
    expect(loadAppSettings().enableDhInteractionDimming).toBe(true);
  });
  it('defaults enableHoverTooltips to true and retains explicit false', () => {
    expect(loadAppSettings().enableHoverTooltips).toBe(true);
    localStorage.setItem('talmud_app_settings_v2', JSON.stringify({ enableHoverTooltips: false }));
    expect(loadAppSettings().enableHoverTooltips).toBe(false);
  });
});