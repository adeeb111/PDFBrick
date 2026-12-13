// For measuring the trial in the running app only: in a build made with VITE_MINDBOT_TRIAL_HOOKS=1, the measuring
// script reaches Ask and MindBot through window.__mindbotTrial. Other builds leave this file out (main.ts).
const hooks = {
  /** Ask unmuted and "Compare with MindBot" set, in this test build only */
  async ready(compare: boolean) {
    const [W, S] = await Promise.all([import('../ai/switch'), import('../agent/ask-settings')]);
    W.muteAsk(false); await W.setAiSwitch('ask'); S.setAskSettings({ compare });
  },
  async index() { const F = await import('../search/folders'); await F.refreshIndex(); return (await F.indexed()).length; },
  async openAsk() { (await import('../agent/chat-ui')).openChat(); },
  async log() { return (await import('./client')).shadowLog(); },
  async measure() { return (await import('./client')).measure(); },
  async memory() { (await import('../agent/memory-ui')).openMemory(() => undefined); },
};
(window as unknown as { __mindbotTrial: typeof hooks }).__mindbotTrial = hooks;
export {};
